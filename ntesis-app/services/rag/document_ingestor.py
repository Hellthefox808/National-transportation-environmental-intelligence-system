"""Controlled document ingestion pipeline for the NTEIS knowledge base.

Performs source verification, metadata extraction, quality validation, and classification
before documents are indexed into the vector store. Verified emissions results are never
altered by this pipeline.
"""

from __future__ import annotations

import hashlib
import logging
import mimetypes
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Dict, List, Optional

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class IngestDocument:
    """A document submitted for ingestion."""

    document_id: str
    title: str
    content: str
    source_uri: str
    source_type: str  # regulation, methodology, reference, report
    metadata: Dict[str, str] = field(default_factory=dict)
    classification: str = "internal"


@dataclass(frozen=True)
class IngestionResult:
    """Outcome of ingesting a single document."""

    document_id: str
    accepted: bool
    reason: str
    chunks_created: int = 0
    metadata: Dict[str, str] = field(default_factory=dict)
    quality_score: float = 0.0


class DocumentIngestor:
    """Verifies, classifies, and prepares documents for indexing."""

    def __init__(
        self,
        min_quality_score: float = 0.5,
        max_content_length: int = 200000,
    ) -> None:
        self.min_quality_score = min_quality_score
        self.max_content_length = max_content_length
        self._ingested: Dict[str, IngestionResult] = {}

    def compute_document_id(self, source_uri: str, content: str) -> str:
        """Derive a stable document ID from source URI and content hash."""
        digest = hashlib.sha256(
            (source_uri + "|" + content).encode("utf-8")
        ).hexdigest()
        return "doc-" + digest[:32]

    def verify_source(self, document: IngestDocument) -> List[str]:
        """Return verification flags for the document source."""
        flags: List[str] = []
        if not document.source_uri:
            flags.append("missing_source_uri")
        if document.source_type not in {
            "regulation",
            "methodology",
            "reference",
            "report",
        }:
            flags.append("unknown_source_type")
        if not document.title.strip():
            flags.append("missing_title")
        return flags

    def extract_metadata(self, document: IngestDocument) -> Dict[str, str]:
        """Extract and normalize metadata from a document."""
        mime_type, _ = mimetypes.guess_type(document.source_uri)
        metadata: Dict[str, str] = {
            "ingested_at": datetime.now(timezone.utc).isoformat(),
            "title": document.title,
            "source_uri": document.source_uri,
            "source_type": document.source_type,
            "classification": document.classification,
            "content_length": str(len(document.content)),
        }
        if mime_type:
            metadata["mime_type"] = mime_type
        metadata.update(document.metadata)
        return metadata

    def validate_quality(self, document: IngestDocument) -> float:
        """Return a quality score in [0, 1] for the document content."""
        content = document.content
        if not content or not content.strip():
            return 0.0
        score = 1.0
        if len(content) < 50:
            score *= 0.5
        if len(content) > self.max_content_length:
            score *= 0.7
        if document.title and len(document.title) < 3:
            score *= 0.8
        return max(0.0, min(1.0, score))

    def classify(self, document: IngestDocument) -> str:
        """Return the classification marking for a document."""
        return document.classification or "internal"

    def chunk_content(self, content: str, chunk_size: int = 1000, overlap: int = 100) -> List[str]:
        """Split content into overlapping chunks of approximately ``chunk_size`` characters."""
        if chunk_size <= 0:
            raise ValueError("chunk_size must be positive")
        if overlap < 0 or overlap >= chunk_size:
            raise ValueError("overlap must be non-negative and less than chunk_size")
        chunks: List[str] = []
        start = 0
        while start < len(content):
            end = min(start + chunk_size, len(content))
            chunks.append(content[start:end])
            if end >= len(content):
                break
            start = end - overlap
        return chunks

    def ingest(self, document: IngestDocument) -> IngestionResult:
        """Run the full ingestion pipeline for a document.

        Returns an IngestionResult. The caller is responsible for indexing the returned chunks
        into the vector store only when ``accepted`` is True.
        """
        verification_flags = self.verify_source(document)
        if verification_flags:
            result = IngestionResult(
                document_id=document.document_id,
                accepted=False,
                reason=";".join(verification_flags),
            )
            self._ingested[document.document_id] = result
            logger.warning("Document %s rejected: %s", document.document_id, result.reason)
            return result

        quality_score = self.validate_quality(document)
        if quality_score < self.min_quality_score:
            result = IngestionResult(
                document_id=document.document_id,
                accepted=False,
                reason=f"quality_score {quality_score} below minimum {self.min_quality_score}",
                quality_score=quality_score,
            )
            self._ingested[document.document_id] = result
            logger.warning("Document %s rejected: %s", document.document_id, result.reason)
            return result

        metadata = self.extract_metadata(document)
        classification = self.classify(document)
        chunks = self.chunk_content(document.content)

        result = IngestionResult(
            document_id=document.document_id,
            accepted=True,
            reason="ingested",
            chunks_created=len(chunks),
            metadata=metadata,
            quality_score=quality_score,
        )
        self._ingested[document.document_id] = result
        logger.info(
            "Document %s ingested: %d chunks, quality=%.2f, classification=%s",
            document.document_id,
            len(chunks),
            quality_score,
            classification,
        )
        return result

    def get_result(self, document_id: str) -> Optional[IngestionResult]:
        """Return the recorded result for a previously ingested document."""
        return self._ingested.get(document_id)
