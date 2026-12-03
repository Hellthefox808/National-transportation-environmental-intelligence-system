"""Mock AI provider for development, testing, and offline operation.

Returns deterministic, safe responses without calling any external model endpoint.
"""

from __future__ import annotations

import hashlib
import logging
from typing import Any, Dict, List

from provider import (
    AIProvider,
    CompletionRequest,
    CompletionResponse,
    EmbeddingRequest,
    EmbeddingResponse,
    ModelInfo,
    ProviderConfig,
)

logger = logging.getLogger(__name__)


class MockProvider(AIProvider):
    """Deterministic mock provider used when no live model endpoint is configured."""

    def __init__(self, config: ProviderConfig) -> None:
        super().__init__(config)
        self.register_model(
            ModelInfo(
                id="nteis-mock-v1",
                name="NTEIS Mock Model",
                context_window=8192,
                max_output_tokens=2048,
                supports_embedding=True,
                embedding_dimension=384,
                temperature_default=0.2,
            )
        )

    def complete(self, request: CompletionRequest) -> CompletionResponse:
        seed = hashlib.sha256(
            (request.model + request.prompt).encode("utf-8")
        ).hexdigest()
        safe_prefix = "[Mock response] "
        text = (
            safe_prefix
            + "I am a mock AI provider. No live model endpoint is configured. "
            "This response is deterministic and intended for development and testing only. "
            "Prompt hash: " + seed[:16]
        )
        if request.max_tokens and len(text) > request.max_tokens:
            text = text[: request.max_tokens]
        usage = {
            "prompt_tokens": self.count_tokens(request.prompt),
            "completion_tokens": self.count_tokens(text),
            "total_tokens": 0,
        }
        usage["total_tokens"] = usage["prompt_tokens"] + usage["completion_tokens"]
        return CompletionResponse(
            text=text,
            model=request.model,
            finish_reason="stop",
            usage=usage,
        )

    def embed(self, request: EmbeddingRequest) -> EmbeddingResponse:
        embeddings: List[List[float]] = []
        for text in request.texts:
            digest = hashlib.sha256(text.encode("utf-8")).digest()
            vector: List[float] = [float(b) / 255.0 for b in digest[:384]]
            embeddings.append(vector)
        usage = {
            "prompt_tokens": sum(self.count_tokens(t) for t in request.texts),
            "total_tokens": 0,
        }
        usage["total_tokens"] = usage["prompt_tokens"]
        return EmbeddingResponse(
            embeddings=embeddings,
            model=request.model,
            usage=usage,
        )

    def count_tokens(self, text: str) -> int:
        return max(1, len(text.split()))

    def health_check(self) -> bool:
        return True
