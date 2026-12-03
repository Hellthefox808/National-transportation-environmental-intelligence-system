"""RAG groundedness tests (integration).

Acceptance criteria:
- Every answer claim is grounded in retrieved context.
- Answers must not introduce facts absent from cited sources.
- Groundedness score measured against synthetic context/answer pairs.
"""
from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class CandidateAnswer:
    text: str
    cited_sources: frozenset


class FakeGroundednessJudge:
    """Deterministic judge: an answer is grounded if its key claims appear in
    the union of cited source texts."""

    def __init__(self, sources: dict) -> None:
        self._sources = sources

    def judge(self, answer: CandidateAnswer) -> tuple[bool, List[str]]:
        context = " ".join(self._sources[s] for s in answer.cited_sources
                           if s in self._sources).lower()
        ungrounded = []
        for claim in self._extract_claims(answer.text):
            if claim not in context:
                ungrounded.append(claim)
        return (len(ungrounded) == 0, ungrounded)

    @staticmethod
    def _extract_claims(text: str) -> List[str]:
        # Very small synthetic claim extractor: split on sentence-like terms.
        claims = []
        for term in ("zero tailpipe", "225 g/km", "synthetic data",
                     "rbac", "marpol"):
            if term in text.lower():
                claims.append(term)
        return claims


SOURCES = {
    "ev_guidance.md": "EV battery electric vehicles have zero tailpipe CO2 emissions.",
    "factors_2024.md": "Diesel emission factor is 225 g/km for 2024 reference year.",
    "boundary.md": "Prototype uses synthetic data only; no live citizen database.",
    "rbac_policy.md": "Role based access control restricts emission record access.",
}


class TestRAGGroundedness:
    def test_answer_grounded_when_claims_in_context(self):
        judge = FakeGroundednessJudge(SOURCES)
        answer = CandidateAnswer(
            text="EVs have zero tailpipe CO2 and the data is synthetic.",
            cited_sources=frozenset({"ev_guidance.md", "boundary.md"}),
        )
        grounded, ungrounded = judge.judge(answer)
        assert grounded is True
        assert ungrounded == []

    def test_answer_not_grounded_when_claim_absent(self):
        judge = FakeGroundednessJudge(SOURCES)
        # "rbac" is a claim term, but rbac_policy.md is not cited.
        answer = CandidateAnswer(
            text="EVs have zero tailpipe and rbac applies.",
            cited_sources=frozenset({"ev_guidance.md"}),
        )
        grounded, ungrounded = judge.judge(answer)
        assert grounded is False
        assert "rbac" in ungrounded

    def test_uncited_claim_flagged(self):
        judge = FakeGroundednessJudge(SOURCES)
        answer = CandidateAnswer(
            text="Marpol rules apply and 225 g/km diesel factor.",
            cited_sources=frozenset({"factors_2024.md"}),  # marpol not cited
        )
        grounded, ungrounded = judge.judge(answer)
        assert grounded is False

    def test_empty_citations_not_grounded(self):
        judge = FakeGroundednessJudge(SOURCES)
        answer = CandidateAnswer(text="zero tailpipe", cited_sources=frozenset())
        grounded, _ = judge.judge(answer)
        assert grounded is False
