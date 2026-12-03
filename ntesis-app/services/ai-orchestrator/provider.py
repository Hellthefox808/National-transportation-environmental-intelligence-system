"""Abstract AI provider interface with replaceable implementations.

Defines the contract that every AI provider (mock, OpenAI, Anthropic, etc.) must satisfy so the
orchestrator can swap providers without changing caller code.
"""

from __future__ import annotations

import logging
from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from typing import Dict, List, Optional

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class ProviderConfig:
    """Configuration for a single provider."""

    name: str
    provider_type: str
    enabled: bool = True
    default_model: Optional[str] = None
    api_key_env: Optional[str] = None
    base_url: Optional[str] = None
    timeout_seconds: float = 30.0
    max_retries: int = 3


@dataclass(frozen=True)
class ModelInfo:
    """Metadata describing a model offered by a provider."""

    id: str
    name: Optional[str] = None
    context_window: Optional[int] = None
    max_output_tokens: Optional[int] = None
    supports_embedding: bool = False
    embedding_dimension: Optional[int] = None
    temperature_default: float = 0.2


@dataclass(frozen=True)
class CompletionRequest:
    """Request sent to a provider for text completion."""

    model: str
    prompt: str
    temperature: float = 0.2
    max_tokens: Optional[int] = None
    system_prompt: Optional[str] = None
    metadata: Dict[str, str] = field(default_factory=dict)


@dataclass(frozen=True)
class CompletionResponse:
    """Response returned by a provider."""

    text: str
    model: str
    finish_reason: Optional[str] = None
    usage: Dict[str, int] = field(default_factory=dict)
    raw: Optional[dict] = None


@dataclass(frozen=True)
class EmbeddingRequest:
    """Request sent to a provider for embeddings."""

    model: str
    texts: List[str]


@dataclass(frozen=True)
class EmbeddingResponse:
    """Response returned by a provider for embeddings."""

    embeddings: List[List[float]]
    model: str
    usage: Dict[str, int] = field(default_factory=dict)


class AIProvider(ABC):
    """Abstract base class for AI providers."""

    def __init__(self, config: ProviderConfig) -> None:
        self.config = config
        self._models: Dict[str, ModelInfo] = {}

    @property
    def name(self) -> str:
        return self.config.name

    @property
    def enabled(self) -> bool:
        return self.config.enabled

    @abstractmethod
    def complete(self, request: CompletionRequest) -> CompletionResponse:
        """Generate a completion for the given request."""

    @abstractmethod
    def embed(self, request: EmbeddingRequest) -> EmbeddingResponse:
        """Generate embeddings for the given texts."""

    @abstractmethod
    def count_tokens(self, text: str) -> int:
        """Estimate the number of tokens in ``text``."""

    @abstractmethod
    def health_check(self) -> bool:
        """Return True if the provider is reachable and healthy."""

    def register_model(self, model: ModelInfo) -> None:
        """Register a model offered by this provider."""
        self._models[model.id] = model

    def get_model(self, model_id: str) -> Optional[ModelInfo]:
        """Return metadata for a model, or None if unknown."""
        return self._models.get(model_id)

    def list_models(self) -> List[ModelInfo]:
        """Return all registered models."""
        return list(self._models.values())
