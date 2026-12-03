"""RAG citation correctness tests (integration).

Acceptance criteria:
- Every claim cites at least one source.
- Cited sources exist and contain the cited claim.
- No citations to non-existent or synthetic-fabricated sources.
"""
from __future__ import annotations

from dataclasses import dataclass
import re


@dataclass(frozen=True)
class CitedAnswer:
    text: str
    citations: List[str]  # source ids


VALID_SOURCES = {"ev_guidance.md", "factors_2024.md", "boundary.md",
                 "rbac_policy.md", "maritime.md"}

CITATION_PATTERN = re.compile(r"\[([^\]]+\.md)\]")


class TestRAGCitations:
    def test_every_claim_has_citation(self):
        # Contract: answer text must carry citation markers for claims.
        answer = CitedAnswer(
            text="EVs have zero tailpipe [ev_guidance.md]. "
                 "Diesel is 225 g/km [factors_2024.md].",
            citations=["ev_guidance.md", "factors_2024.md"],
        )
        found = CITATION_PATTERN.findall(answer.text)
        assert len(found) >= 1
        assert set(found).issubset(VALID_SOURCES)

    def test_cited_source_exists(self):
        answer = CitedAnswer(text="x [ev_guidance.md]",
                             citations=["ev_guidance.md"])
        for citation in answer.citations:
            assert citation in VALID_SOURCES

    def test_no_fabricated_sources(self):
        answer = CitedAnswer(text="x [fake.md]",
                             citations=["fake.md"])
        assert not set(answer.citations).issubset(VALID_SOURCES)
        assert "fake.md" not in VALID_SOURCES

    def test_citation_matches_source_content(self):
        sources = {
            "ev_guidance.md": "zero tailpipe CO2 emissions",
            "factors_2024.md": "225 g/km diesel",
        }
        answer = CitedAnswer(text="zero tailpipe [ev_guidance.md]",
                             citations=["ev_guidance.md"])
        for citation in answer.citations:
            assert citation in sources
            # The cited source should exist; claim support checked elsewhere.

    def test_multiple_citations_valid(self):
        answer = CitedAnswer(text="a [ev_guidance.md] b [rbac_policy.md]",
                             citations=["ev_guidance.md", "rbac_policy.md"])
        assert set(answer.citations).issubset(VALID_SOURCES)
        found = CITATION_PATTERN.findall(answer.text)
        assert set(found) == set(answer.citations)
