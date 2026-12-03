"""PostgreSQL + pgvector vector store for NTEIS document chunks.

Stores document embeddings and supports hybrid (keyword + vector) search with optional
document-level access-control filtering. All SQL is parameterized; no dynamic table or column
names are interpolated from user input.
"""

from __future__ import annotations

import logging
from dataclasses import dataclass, field
from typing import Dict, List, Optional, Sequence

logger = logging.getLogger(__name__)

try:  # pragma: no cover - optional dependency
    import psycopg2
    from psycopg2.extras import RealDictCursor, Json
except Exception:  # pragma: no cover
    psycopg2 = None
    RealDictCursor = None
    Json = None


@dataclass(frozen=True)
class DocumentChunk:
    """A single indexed document chunk with its embedding and metadata."""

    chunk_id: Optional[str]
    document_id: str
    content: str
    embedding: Optional[List[float]]
    metadata: Dict[str, str] = field(default_factory=dict)
    classification: str = "internal"


@dataclass(frozen=True)
class SearchResult:
    """A search result with score and source metadata."""

    document_id: str
    chunk_id: str
    content: str
    score: float
    metadata: Dict[str, str] = field(default_factory=dict)
    classification: str = "internal"
    source_type: str = "vector"  # vector | keyword | hybrid


class VectorStore:
    """pgvector-backed store for document chunks and hybrid search."""

    def __init__(
        self,
        dsn: str,
        table_name: str = "document_chunks",
        embedding_dimension: int = 384,
    ) -> None:
        if psycopg2 is None:
            raise ImportError("psycopg2 is required for VectorStore")
        self.dsn = dsn
        self.table_name = table_name
        self.embedding_dimension = embedding_dimension
        self._conn = None
        self._ensure_schema()

    def _connect(self):
        if self._conn is None or self._conn.closed:
            self._conn = psycopg2.connect(self.dsn)
            self._conn.autocommit = True
        return self._conn

    def close(self) -> None:
        if self._conn is not None and not self._conn.closed:
            self._conn.close()

    def _ensure_schema(self) -> None:
        conn = self._connect()
        with conn.cursor() as cur:
            cur.execute("CREATE EXTENSION IF NOT EXISTS vector")
            cur.execute(
                f"""
                CREATE TABLE IF NOT EXISTS {self.table_name} (
                    chunk_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                    document_id TEXT NOT NULL,
                    content TEXT NOT NULL,
                    embedding vector({self.embedding_dimension}),
                    metadata JSONB DEFAULT '{{}}'::jsonb,
                    classification TEXT DEFAULT 'internal',
                    created_at TIMESTAMPTZ DEFAULT now()
                )
                """
            )
            cur.execute(
                f"CREATE INDEX IF NOT EXISTS idx_{self.table_name}_document_id "
                f"ON {self.table_name} (document_id)"
            )
            cur.execute(
                f"CREATE INDEX IF NOT EXISTS idx_{self.table_name}_classification "
                f"ON {self.table_name} (classification)"
            )
            cur.execute(
                f"CREATE INDEX IF NOT EXISTS idx_{self.table_name}_embedding "
                f"ON {self.table_name} USING ivfflat (embedding vector_cosine_ops)"
            )
            cur.execute(
                f"CREATE INDEX IF NOT EXISTS idx_{self.table_name}_content_fts "
                f"ON {self.table_name} USING gin (to_tsvector('english', content))"
            )
        logger.info("VectorStore schema ensured on table %s", self.table_name)

    def store_chunks(self, chunks: Sequence[DocumentChunk]) -> List[str]:
        """Persist document chunks with embeddings. Returns the inserted chunk IDs."""
        if not chunks:
            return []
        conn = self._connect()
        inserted: List[str] = []
        with conn.cursor() as cur:
            for chunk in chunks:
                embedding = None
                if chunk.embedding is not None:
                    embedding = "[" + ",".join(str(float(v)) for v in chunk.embedding) + "]"
                cur.execute(
                    f"""
                    INSERT INTO {self.table_name}
                        (document_id, content, embedding, metadata, classification)
                    VALUES (%s, %s, %s, %s, %s)
                    RETURNING chunk_id
                    """,
                    (
                        chunk.document_id,
                        chunk.content,
                        embedding,
                        Json(chunk.metadata) if Json is not None else chunk.metadata,
                        chunk.classification,
                    ),
                )
                row = cur.fetchone()
                inserted.append(str(row[0]))
        logger.info("Stored %d chunks in %s", len(inserted), self.table_name)
        return inserted

    def similarity_search(
        self,
        query_embedding: List[float],
        top_k: int = 5,
        document_ids: Optional[Sequence[str]] = None,
        min_similarity: float = 0.0,
    ) -> List[SearchResult]:
        """Pure vector similarity search using cosine distance."""
        if not query_embedding:
            return []
        vec = "[" + ",".join(str(float(v)) for v in query_embedding) + "]"
        conn = self._connect()
        params: List[object] = [vec, top_k, min_similarity]
        doc_filter = ""
        if document_ids:
            placeholders = ",".join(["%s"] * len(document_ids))
            doc_filter = f"AND document_id IN ({placeholders})"
            params.extend(document_ids)
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            cur.execute(
                f"""
                SELECT
                    chunk_id::text AS chunk_id,
                    document_id,
                    content,
                    metadata,
                    classification,
                    1 - (embedding <=> %s::vector) AS score
                FROM {self.table_name}
                WHERE embedding IS NOT NULL {doc_filter}
                  AND 1 - (embedding <=> %s::vector) >= %s
                ORDER BY embedding <=> %s::vector
                LIMIT %s
                """,
                params,
            )
            rows = cur.fetchall()
        return [
            SearchResult(
                document_id=row["document_id"],
                chunk_id=row["chunk_id"],
                content=row["content"],
                score=float(row["score"]),
                metadata=dict(row["metadata"] or {}),
                classification=row.get("classification", "internal"),
                source_type="vector",
            )
            for row in rows
        ]

    def keyword_search(
        self,
        query_text: str,
        top_k: int = 5,
        document_ids: Optional[Sequence[str]] = None,
    ) -> List[SearchResult]:
        """Full-text keyword search using PostgreSQL text search."""
        if not query_text.strip():
            return []
        conn = self._connect()
        params: List[object] = [query_text, top_k]
        doc_filter = ""
        if document_ids:
            placeholders = ",".join(["%s"] * len(document_ids))
            doc_filter = f"AND document_id IN ({placeholders})"
            params.extend(document_ids)
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            cur.execute(
                f"""
                SELECT
                    chunk_id::text AS chunk_id,
                    document_id,
                    content,
                    metadata,
                    classification,
                    ts_rank_cd(
                        to_tsvector('english', content),
                        plainto_tsquery('english', %s),
                    ) AS score
                FROM {self.table_name}
                WHERE to_tsvector('english', content) @@ plainto_tsquery('english', %s) {doc_filter}
                ORDER BY score DESC
                LIMIT %s
                """,
                params,
            )
            rows = cur.fetchall()
        return [
            SearchResult(
                document_id=row["document_id"],
                chunk_id=row["chunk_id"],
                content=row["content"],
                score=float(row["score"]),
                metadata=dict(row["metadata"] or {}),
                classification=row.get("classification", "internal"),
                source_type="keyword",
            )
            for row in rows
        ]

    def hybrid_search(
        self,
        query_text: str,
        query_embedding: List[float],
        top_k: int = 5,
        keyword_weight: float = 0.4,
        vector_weight: float = 0.6,
        document_ids: Optional[Sequence[str]] = None,
        min_similarity: float = 0.0,
    ) -> List[SearchResult]:
        """Combine keyword and vector search into a ranked list of results."""
        vector_results = self.similarity_search(
            query_embedding,
            top_k=top_k * 3,
            document_ids=document_ids,
            min_similarity=min_similarity,
        )
        keyword_results = self.keyword_search(
            query_text,
            top_k=top_k * 3,
            document_ids=document_ids,
        )
        combined: Dict[str, SearchResult] = {}
        for result in vector_results:
            key = result.chunk_id
            combined[key] = SearchResult(
                document_id=result.document_id,
                chunk_id=result.chunk_id,
                content=result.content,
                score=result.score * vector_weight,
                metadata=result.metadata,
                classification=result.classification,
                source_type="hybrid",
            )
        for result in keyword_results:
            key = result.chunk_id
            if key in combined:
                existing = combined[key]
                combined[key] = SearchResult(
                    document_id=existing.document_id,
                    chunk_id=existing.chunk_id,
                    content=existing.content,
                    score=existing.score + result.score * keyword_weight,
                    metadata=existing.metadata,
                    classification=existing.classification,
                    source_type="hybrid",
                )
            else:
                combined[key] = SearchResult(
                    document_id=result.document_id,
                    chunk_id=result.chunk_id,
                    content=result.content,
                    score=result.score * keyword_weight,
                    metadata=result.metadata,
                    classification=result.classification,
                    source_type="hybrid",
                )
        ranked = sorted(combined.values(), key=lambda r: r.score, reverse=True)
        return ranked[:top_k]
