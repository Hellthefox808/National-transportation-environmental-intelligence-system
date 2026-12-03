"""Document ingestion for the NTEIS knowledge index (RAG).

Reads source documents (markdown, text, PDF) from a documents directory,
deterministically chunks them, and emits JSONL records ready for a vector
index. Each document record carries full provenance: source dataset, source
document, methodology version, provenance class, and content hash for
idempotent re-ingestion (re-running never duplicates indexed chunks).

No embedding model is invoked here; output documents carry a text payload and
metadata so a separate embedding/indexing step can consume them.
"""

from __future__ import annotations

import hashlib
import json
import logging
import os
import sys
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Dict, Iterable, List, Optional

_REPO_ROOT = Path(__file__).resolve().parents[2]  # ntesis-app/
if str(_REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(_REPO_ROOT))

from pipelines._base import get_logger, METHODOLOGY_VERSION, SOURCE_DATASET

logger = get_logger("nteis.knowledge_indexing.document_ingestor")

SUPPORTED_EXTENSIONS = {".md", ".markdown", ".txt", ".pdf"}
DEFAULT_CHUNK_SIZE = 1000
DEFAULT_CHUNK_OVERLAP = 200


@dataclass
class IngestedDocument:
    """A single chunk-ready document record."""

    document_id: str
    source_document: str
    chunk_index: int
    content: str
    metadata: Dict[str, Any]

    def to_dict(self) -> Dict[str, Any]:
        return {
            "document_id": self.document_id,
            "source_document": self.source_document,
            "chunk_index": self.chunk_index,
            "content": self.content,
            "metadata": self.metadata,
        }


@dataclass
class IngestResult:
    """Result of ingesting a document directory."""

    documents_indexed: int
    chunks_produced: int
    skipped: int
    output_path: Optional[str]
    errors: List[str] = field(default_factory=list)


class DocumentIngestor:
    """Ingests documents into a deterministic, provenance-tracked JSONL index."""

    def __init__(
        self,
        documents_dir: str | Path,
        output_path: str | Path,
        chunk_size: int = DEFAULT_CHUNK_SIZE,
        chunk_overlap: int = DEFAULT_CHUNK_OVERLAP,
        provenance_class: str = "MODELLED",
        source_dataset: str = SOURCE_DATASET,
        methodology_version: str = METHODOLOGY_VERSION,
    ):
        self.documents_dir = Path(documents_dir)
        self.output_path = Path(output_path)
        self.chunk_size = chunk_size
        self.chunk_overlap = chunk_overlap
        self.provenance_class = provenance_class
        self.source_dataset = source_dataset
        self.methodology_version = methodology_version
        self._indexed_hashes: set[str] = set()

    # ------------------------------------------------------------------ #
    # Public API
    # ------------------------------------------------------------------ #
    def ingest(self, force: bool = False) -> IngestResult:
        """Ingest all supported documents into the JSONL index.

        If the output file already exists and force is False, previously
        indexed document hashes are loaded so re-ingestion is idempotent
        (unchanged documents are skipped).
        """
        errors: List[str] = []
        chunks_produced = 0
        documents_indexed = 0
        skipped = 0

        if not self.documents_dir.exists():
            errors.append(f"Documents directory not found: {self.documents_dir}")
            return IngestResult(
                documents_indexed=0,
                chunks_produced=0,
                skipped=0,
                output_path=str(self.output_path),
                errors=errors,
            )

        if not force and self.output_path.exists():
            self._load_existing_hashes()

        self.output_path.parent.mkdir(parents=True, exist_ok=True)

        files = sorted(
            p for p in self.documents_dir.rglob("*")
            if p.is_file() and p.suffix.lower() in SUPPORTED_EXTENSIONS
        )

        with self.output_path.open("a", encoding="utf-8") as out:
            for file_path in files:
                try:
                    doc_chunks = self._ingest_file(file_path)
                except Exception as exc:  # pragma: no cover - defensive
                    logger.exception("Failed to ingest %s", file_path)
                    errors.append(f"{file_path}: {exc}")
                    continue

                if not doc_chunks:
                    skipped += 1
                    continue

                documents_indexed += 1
                for chunk in doc_chunks:
                    out.write(json.dumps(chunk.to_dict(), ensure_ascii=False) + "\n")
                    chunks_produced += 1

        logger.info(
            "Knowledge indexing complete: %d documents, %d chunks, %d skipped",
            documents_indexed,
            chunks_produced,
            skipped,
        )
        return IngestResult(
            documents_indexed=documents_indexed,
            chunks_produced=chunks_produced,
            skipped=skipped,
            output_path=str(self.output_path),
            errors=errors,
        )

    # ------------------------------------------------------------------ #
    # Per-file ingestion
    # ------------------------------------------------------------------ #
    def _ingest_file(self, file_path: Path) -> List[IngestedDocument]:
        content = self._read_file(file_path)
        if not content or not content.strip():
            return []

        doc_hash = self._document_hash(file_path, content)
        if doc_hash in self._indexed_hashes:
            logger.debug("Skipping already-indexed document: %s", file_path)
            return []

        self._indexed_hashes.add(doc_hash)

        chunks = self._chunk_text(content)
        documents: List[IngestedDocument] = []
        rel_path = file_path.relative_to(self.documents_dir) if file_path.is_relative_to(self.documents_dir) else file_path

        for idx, chunk_text in enumerate(chunks):
            if not chunk_text.strip():
                continue
            chunk_hash = hashlib.sha256(
                f"{doc_hash}:{idx}:{chunk_text}".encode("utf-8")
            ).hexdigest()
            documents.append(
                IngestedDocument(
                    document_id=f"doc:{chunk_hash}",
                    source_document=str(rel_path),
                    chunk_index=idx,
                    content=chunk_text,
                    metadata={
                        "source_document": str(rel_path),
                        "document_hash": doc_hash,
                        "chunk_index": idx,
                        "chunk_count": len(chunks),
                        "source_dataset": self.source_dataset,
                        "methodology_version": self.methodology_version,
                        "provenance_class": self.provenance_class,
                        "file_type": file_path.suffix.lower(),
                        "file_size_bytes": file_path.stat().st_size,
                    },
                )
            )
        return documents

    # ------------------------------------------------------------------ #
    # Reading / chunking / hashing
    # ------------------------------------------------------------------ #
    def _read_file(self, file_path: Path) -> str:
        suffix = file_path.suffix.lower()
        if suffix == ".pdf":
            return self._read_pdf(file_path)
        return file_path.read_text(encoding="utf-8", errors="replace")

    @staticmethod
    def _read_pdf(file_path: Path) -> str:
        try:
            import PyPDF2  # type: ignore
        except Exception:
            logger.warning(
                "PyPDF2 not installed; cannot read PDF %s", file_path
            )
            return ""
        texts: List[str] = []
        try:
            with file_path.open("rb") as fh:
                reader = PyPDF2.PdfReader(fh)
                for page in reader.pages:
                    try:
                        texts.append(page.extract_text() or "")
                    except Exception:
                        continue
        except Exception as exc:  # pragma: no cover - defensive
            logger.warning("Failed to read PDF %s: %s", file_path, exc)
            return ""
        return "\n".join(texts)

    def _chunk_text(self, text: str) -> List[str]:
        """Deterministic overlapping character-based chunking."""
        if self.chunk_size <= 0:
            return [text]
        text = text.strip()
        if not text:
            return []
        if len(text) <= self.chunk_size:
            return [text]
        chunks: List[str] = []
        start = 0
        while start < len(text):
            end = min(start + self.chunk_size, len(text))
            chunks.append(text[start:end])
            if end >= len(text):
                break
            start = end - self.chunk_overlap
            if start < 0:
                start = 0
        return chunks

    @staticmethod
    def _document_hash(file_path: Path, content: str) -> str:
        h = hashlib.sha256()
        h.update(str(file_path).encode("utf-8"))
        h.update(b"\0")
        h.update(content.encode("utf-8"))
        return h.hexdigest()

    def _load_existing_hashes(self) -> None:
        """Load previously indexed document hashes from the output JSONL."""
        try:
            with self.output_path.open("r", encoding="utf-8") as fh:
                for line in fh:
                    line = line.strip()
                    if not line:
                        continue
                    try:
                        rec = json.loads(line)
                        meta = rec.get("metadata") or {}
                        dh = meta.get("document_hash")
                        if dh:
                            self._indexed_hashes.add(dh)
                    except json.JSONDecodeError:
                        continue
        except FileNotFoundError:
            pass


def ingest_documents(
    documents_dir: str | Path,
    output_path: str | Path,
    **kwargs: Any,
) -> IngestResult:
    """Convenience: ingest documents into a JSONL index."""
    return DocumentIngestor(
        documents_dir=documents_dir,
        output_path=output_path,
        **kwargs,
    ).ingest()


__all__ = [
    "DocumentIngestor",
    "IngestedDocument",
    "IngestResult",
    "ingest_documents",
]
