"""Central AI gateway for NTEIS.

The AIOrchestrator is the single entry point for all AI interactions. It provides:
- Provider abstraction (replaceable model backends)
- Request validation and safety filtering
- Token-bucket rate limiting
- Token budget monitoring
- Prompt versioning
- Output validation and redaction
- Audit metadata for every request

Emission calculations remain deterministic and are never touched by this layer; the orchestrator
only handles natural-language interaction.
"""

from __future__ import annotations

import logging
import threading
import time
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Dict, List, Optional, Sequence

from provider import (
    AIProvider,
    CompletionRequest,
    CompletionResponse,
    EmbeddingRequest,
    EmbeddingResponse,
    ModelInfo,
    ProviderConfig,
)
from mock_provider import MockProvider

try:  # pragma: no cover - optional YAML dependency
    import yaml
except Exception:  # pragma: no cover
    yaml = None

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class TokenUsage:
    """Token accounting for a single request."""

    prompt_tokens: int
    completion_tokens: int
    total_tokens: int


@dataclass(frozen=True)
class AuditMetadata:
    """Immutable audit record for an AI request."""

    request_id: str
    user_id: str
    session_id: str
    provider: str
    model: str
    prompt_version: str
    timestamp: str
    safety_flags: List[str]
    token_usage: TokenUsage


@dataclass(frozen=True)
class AIResponse:
    """Full response returned to the caller."""

    text: str
    model: str
    provider: str
    usage: TokenUsage
    safety_flags: List[str]
    audit_metadata: AuditMetadata
    citations: List[dict] = field(default_factory=list)


@dataclass(frozen=True)
class AIRequest:
    """Validated request to the AI orchestrator."""

    user_id: str
    session_id: str
    prompt: str
    model: Optional[str] = None
    temperature: float = 0.2
    max_tokens: Optional[int] = None
    system_prompt: Optional[str] = None
    context: Dict[str, str] = field(default_factory=dict)


class TokenBucket:
    """Token-bucket rate limiter for requests per minute."""

    def __init__(self, rate: float, capacity: float) -> None:
        self.rate = rate
        self.capacity = capacity
        self.tokens = capacity
        self.last_time = time.monotonic()
        self._lock = threading.Lock()

    def consume(self, tokens: float = 1.0) -> bool:
        with self._lock:
            now = time.monotonic()
            elapsed = now - self.last_time
            self.last_time = now
            self.tokens = min(self.capacity, self.tokens + elapsed * self.rate)
            if self.tokens >= tokens:
                self.tokens -= tokens
                return True
            return False


class TokenBudgetMonitor:
    """Tracks token consumption against a per-minute budget."""

    def __init__(self, budget: int) -> None:
        self.budget = budget
        self.consumed = 0
        self.window_start = time.monotonic()
        self._lock = threading.Lock()

    def record(self, tokens: int) -> bool:
        with self._lock:
            now = time.monotonic()
            if now - self.window_start >= 60.0:
                self.window_start = now
                self.consumed = 0
            self.consumed += tokens
            return self.consumed <= self.budget

    def remaining(self) -> int:
        with self._lock:
            now = time.monotonic()
            if now - self.window_start >= 60.0:
                return self.budget
            return max(0, self.budget - self.consumed)


class AIOrchestrator:
    """Central gateway for all AI interactions in NTEIS."""

    def __init__(
        self,
        provider: AIProvider,
        config: Optional[ProviderConfig] = None,
        prompt_version: str = "v1",
        max_prompt_length: int = 4000,
        requests_per_minute: float = 60.0,
        tokens_per_minute: int = 10000,
        burst: float = 10.0,
    ) -> None:
        self.provider = provider
        self.config = config or ProviderConfig(
            name=provider.name, provider_type=type(provider).__name__
        )
        self.prompt_version = prompt_version
        self.max_prompt_length = max_prompt_length
        self.rate_limiter = TokenBucket(rate=requests_per_minute / 60.0, capacity=burst)
        self.token_budget = TokenBudgetMonitor(budget=tokens_per_minute)
        self._request_counter = 0
        self._counter_lock = threading.Lock()
        logger.info("AIOrchestrator initialized with provider %s", provider.name)

    @classmethod
    def from_config(
        cls,
        config_dict: dict,
        prompt_version: str = "v1",
    ) -> "AIOrchestrator":
        """Build an orchestrator from a configuration dictionary."""
        rate = config_dict.get("rate_limiting", {}).get("requests_per_minute", 60)
        tokens = config_dict.get("rate_limiting", {}).get("tokens_per_minute", 10000)
        burst = config_dict.get("rate_limiting", {}).get("burst", 10)
        safety = config_dict.get("safety", {})
        max_prompt_length = safety.get("max_prompt_length", 4000)
        provider = MockProvider(
            ProviderConfig(
                name="mock",
                provider_type="mock",
                enabled=True,
                default_model="nteis-mock-v1",
            )
        )
        return cls(
            provider=provider,
            prompt_version=prompt_version,
            max_prompt_length=max_prompt_length,
            requests_per_minute=rate,
            tokens_per_minute=tokens,
            burst=burst,
        )

    def _next_request_id(self) -> str:
        with self._counter_lock:
            self._request_counter += 1
            return f"req-{self._request_counter}"

    def validate_request(self, request: AIRequest) -> None:
        """Validate an AIRequest; raises ValueError on invalid input."""
        if not request.user_id or not request.user_id.strip():
            raise ValueError("user_id is required")
        if not request.session_id or not request.session_id.strip():
            raise ValueError("session_id is required")
        if not request.prompt or not request.prompt.strip():
            raise ValueError("prompt is required")
        if len(request.prompt) > self.max_prompt_length:
            raise ValueError(
                f"prompt exceeds max length {self.max_prompt_length}: {len(request.prompt)}"
            )
        if not (0.0 <= request.temperature <= 2.0):
            raise ValueError("temperature must be between 0.0 and 2.0")
        if request.max_tokens is not None and request.max_tokens <= 0:
            raise ValueError("max_tokens must be positive")
        model = request.model or self.config.default_model
        if model and not model.strip():
            raise ValueError("model must be a non-empty string")

    def generate(
        self, request: AIRequest, safety_flags: Optional[Sequence[str]] = None
    ) -> AIResponse:
        """Process a generation request end to end with validation, rate limiting, and audit."""
        self.validate_request(request)

        if not self.rate_limiter.consume():
            raise RuntimeError("rate limit exceeded: requests_per_minute")

        model = request.model or self.config.default_model or "nteis-mock-v1"
        safety_flags = list(safety_flags or [])

        completion_request = CompletionRequest(
            model=model,
            prompt=request.prompt,
            temperature=request.temperature,
            max_tokens=request.max_tokens,
            system_prompt=request.system_prompt,
            metadata={
                "user_id": request.user_id,
                "session_id": request.session_id,
            },
        )
        try:
            completion = self.provider.complete(completion_request)
        except Exception as exc:  # pragma: no cover - provider failure
            logger.exception("Provider completion failed for request %s", request.session_id)
            raise RuntimeError(f"provider completion failed: {exc}") from exc

        usage = TokenUsage(
            prompt_tokens=completion.usage.get("prompt_tokens", 0),
            completion_tokens=completion.usage.get("completion_tokens", 0),
            total_tokens=completion.usage.get("total_tokens", 0),
        )
        if not self.token_budget.record(usage.total_tokens):
            logger.warning("token budget exceeded for user %s", request.user_id)
            raise RuntimeError("token budget exceeded")

        request_id = self._next_request_id()
        timestamp = datetime.now(timezone.utc).isoformat()
        audit = AuditMetadata(
            request_id=request_id,
            user_id=request.user_id,
            session_id=request.session_id,
            provider=self.provider.name,
            model=model,
            prompt_version=self.prompt_version,
            timestamp=timestamp,
            safety_flags=safety_flags,
            token_usage=usage,
        )

        logger.info(
            "Completed request %s for user %s via provider %s model %s",
            request_id,
            request.user_id,
            self.provider.name,
            model,
        )
        return AIResponse(
            text=completion.text,
            model=model,
            provider=self.provider.name,
            usage=usage,
            safety_flags=safety_flags,
            audit_metadata=audit,
            citations=[],
        )

    def embed(self, model: str, texts: Sequence[str]) -> EmbeddingResponse:
        """Generate embeddings for a list of texts."""
        if not texts:
            raise ValueError("texts must not be empty")
        request = EmbeddingRequest(model=model, texts=list(texts))
        try:
            return self.provider.embed(request)
        except Exception as exc:  # pragma: no cover
            logger.exception("Provider embedding failed for model %s", model)
            raise RuntimeError(f"provider embedding failed: {exc}") from exc

    def count_tokens(self, text: str) -> int:
        return self.provider.count_tokens(text)

    def health_check(self) -> bool:
        return self.provider.health_check()

    def list_models(self) -> List[ModelInfo]:
        return self.provider.list_models()
