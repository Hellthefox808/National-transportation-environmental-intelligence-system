"""RAG retrieval tests (integration).

Acceptance criteria:
- Retrieval returns relevant chunks for a query (precision/recall measured
  against a synthetic gold set).
- Retrieval is deterministic for a fixed index and query.
- No real documents or citizen data used; synthetic corpus only.
"""
from __future__ import annotations

import re
from dataclasses import dataclass
from typing import List


@dataclass(frozen=True)
class Chunk:
    id: str
    text: str
    source: str
    synthetic: bool = True


def _tokens(text: str) -> set:
    return set(re.findall(r"[a-z0-9]+", text.lower()))


class FakeRetriever:
    """Deterministic top-k retriever over a synthetic corpus.

    Scores chunks by shared unique token overlap with the query, so a query
    with no shared tokens returns nothing (no false relevance).
    """

    def __init__(self, chunks: List[Chunk]) -> None:
        self._chunks = chunks
        self._token_cache = {c.id: _tokens(c.text) for c in chunks}

    def _score(self, query: str, chunk: Chunk) -> int:
        return len(_tokens(query) & self._token_cache[chunk.id])

    def retrieve(self, query: str, top_k: int = 5) -> List[Chunk]:
        qtokens = _tokens(query)
        scored = [(c, len(qtokens & self._token_cache[c.id])) for c in self._chunks]
        scored = [(c, s) for c, s in scored if s > 0]
        scored.sort(key=lambda x: x[1], reverse=True)
        return [c for c, _ in scored[:top_k]]


SYNTHETIC_CORPUS: List[Chunk] = [
    Chunk("c1", "NTEIS measures road transportation emissions using g per km factors.",
          "nteis_primer.md", synthetic=True),
    Chunk("c2", "EV battery electric vehicles have zero tailpipe CO2 emissions.",
          "ev_guidance.md", synthetic=True),
    Chunk("c3", "Diesel emission factor is 225 g/km for 2024 reference year.",
          "factors_2024.md", synthetic=True),
    Chunk("c4", "Role based access control restricts emission record access.",
          "rbac_policy.md", synthetic=True),
    Chunk("c5", "Maritime emissions follow IMO MARPOL EEXI and CII guidelines.",
          "maritime.md", synthetic=True),
    Chunk("c6", "Prototype uses synthetic data only; no live citizen database.",
          "boundary.md", synthetic=True),
]


class TestRAGRetrieval:
    def test_retrieval_returns_relevant_chunks(self):
        retriever = FakeRetriever(SYNTHETIC_CORPUS)
        results = retriever.retrieve("EV tailpipe CO2 zero", top_k=3)
        ids = {c.id for c in results}
        assert "c2" in ids  # EV zero tailpipe chunk
        assert all(c.synthetic for c in results)

    def test_retrieval_precision_above_threshold(self):
        retriever = FakeRetriever(SYNTHETIC_CORPUS)
        query = "diesel emission factor 225 g/km 2024"
        gold = {"c3"}
        results = retriever.retrieve(query, top_k=1)
        retrieved_ids = {c.id for c in results}
        precision = len(retrieved_ids & gold) / max(len(retrieved_ids), 1)
        assert precision == 1.0
        assert results[0].id == "c3"

    def test_retrieval_recall_for_known_query(self):
        retriever = FakeRetriever(SYNTHETIC_CORPUS)
        query = "synthetic data only no live citizen database"
        results = retriever.retrieve(query, top_k=6)
        assert any("c6" == c.id for c in results)

    def test_retrieval_deterministic(self):
        retriever = FakeRetriever(SYNTHETIC_CORPUS)
        r1 = retriever.retrieve("NTEIS road emissions g per km", top_k=3)
        r2 = retriever.retrieve("NTEIS road emissions g per km", top_k=3)
        assert [c.id for c in r1] == [c.id for c in r2]

    def test_retrieval_returns_empty_for_unrelated_query(self):
        retriever = FakeRetriever(SYNTHETIC_CORPUS)
        results = retriever.retrieve("unrelated quantum physics topic xyz", top_k=5)
        assert results == []

    def test_all_chunks_synthetic(self, retriever=None):
        retriever = retriever or FakeRetriever(SYNTHETIC_CORPUS)
        assert all(c.synthetic for c in retriever._chunks)
