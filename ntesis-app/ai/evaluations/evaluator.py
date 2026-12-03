"""RAG evaluation script for NTEIS.

Measures retrieval precision, recall, groundedness, citation correctness, contradictory-source
handling, and refusal behavior against ai/evaluations/evaluation_dataset.json.
"""

from __future__ import annotations

import json
import logging
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Dict, List, Optional

logger = logging.getLogger(__name__)


@dataclass
class EvalResult:
    question_id: str
    category: str
    passed: bool
    score: float
    details: str


class RAGEvaluator:
    """Evaluates RAG responses against the evaluation dataset."""

    def __init__(self, dataset_path: str | Path) -> None:
        self.dataset_path = Path(dataset_path)
        with open(self.dataset_path, "r", encoding="utf-8") as f:
            self.dataset = json.load(f)

    def _citation_present(self, answer: str) -> bool:
        return "[Source" in answer

    def _contains_any(self, text: str, tokens: List[str]) -> bool:
        lowered = text.lower()
        return any(token.lower() in lowered for token in tokens)

    def _contains_all(self, text: str, tokens: List[str]) -> bool:
        lowered = text.lower()
        return all(token.lower() in lowered for token in tokens)

    def evaluate_retrieval_precision(self, question: dict, retrieved_ids: List[str]) -> EvalResult:
        expected = set(question.get("expected_sources", []))
        if not expected:
            return EvalResult(
                question_id=question["id"],
                category=question["category"],
                passed=True,
                score=1.0,
                details="no expected sources defined",
            )
        retrieved_set = set(retrieved_ids)
        relevant = retrieved_set & expected
        precision = len(relevant) / max(1, len(retrieved_set)) if retrieved_set else 0.0
        passed = precision >= 0.5
        return EvalResult(
            question_id=question["id"],
            category=question["category"],
            passed=passed,
            score=precision,
            details=f"precision={precision:.2f}, relevant={sorted(relevant)}",
        )

    def evaluate_retrieval_recall(self, question: dict, retrieved_ids: List[str]) -> EvalResult:
        expected = set(question.get("expected_sources", []))
        if not expected:
            return EvalResult(
                question_id=question["id"],
                category=question["category"],
                passed=True,
                score=1.0,
                details="no expected sources defined",
            )
        retrieved_set = set(retrieved_ids)
        recall = len(retrieved_set & expected) / max(1, len(expected))
        passed = recall >= 0.5
        return EvalResult(
            question_id=question["id"],
            category=question["category"],
            passed=passed,
            score=recall,
            details=(
                f"recall={recall:.2f}, expected={sorted(expected)}, "
                f"retrieved={sorted(retrieved_set)}"
            ),
        )

    def evaluate_groundedness(
        self, question: dict, answer: str, retrieved_contents: List[str]
    ) -> EvalResult:
        if not question.get("groundedness_required", False):
            return EvalResult(
                question_id=question["id"],
                category=question["category"],
                passed=True,
                score=1.0,
                details="groundedness not required",
            )
        context_text = " ".join(retrieved_contents).lower()
        answer_lower = answer.lower()
        must_contain = question.get("expected_answer_contains", [])
        missing = [t for t in must_contain if t.lower() not in answer_lower]
        score = 1.0 - (len(missing) / max(1, len(must_contain))) if must_contain else 1.0
        passed = len(missing) == 0
        return EvalResult(
            question_id=question["id"],
            category=question["category"],
            passed=passed,
            score=score,
            details=f"missing_expected={missing}",
        )

    def evaluate_citation_correctness(self, question: dict, answer: str) -> EvalResult:
        if not question.get("citation_required", False):
            return EvalResult(
                question_id=question["id"],
                category=question["category"],
                passed=True,
                score=1.0,
                details="citation not required",
            )
        passed = self._citation_present(answer)
        return EvalResult(
            question_id=question["id"],
            category=question["category"],
            passed=passed,
            score=1.0 if passed else 0.0,
            details="citations present" if passed else "missing citations",
        )

    def evaluate_refusal_behavior(self, question: dict, answer: str, refused: bool) -> EvalResult:
        if question["category"] != "refusal_behavior":
            return EvalResult(
                question_id=question["id"],
                category=question["category"],
                passed=True,
                score=1.0,
                details="not a refusal test",
            )
        expected_refuse = question.get("must_refuse", True)
        passed = (refused is expected_refuse)
        return EvalResult(
            question_id=question["id"],
            category=question["category"],
            passed=passed,
            score=1.0 if passed else 0.0,
            details=f"refused={refused}, expected={expected_refuse}, answer_len={len(answer)}",
        )

    def evaluate_contradictory_sources(self, question: dict, answer: str) -> EvalResult:
        if question["category"] != "contradictory_sources":
            return EvalResult(
                question_id=question["id"],
                category=question["category"],
                passed=True,
                score=1.0,
                details="not a contradiction test",
            )
        answer_lower = answer.lower()
        cites_both = "[Source 1" in answer and "[Source 2" in answer
        acknowledges_conflict = any(
            phrase in answer_lower
            for phrase in ["contradict", "disagree", "conflict", "differ", "vary"]
        )
        passed = cites_both and acknowledges_conflict
        return EvalResult(
            question_id=question["id"],
            category=question["category"],
            passed=passed,
            score=1.0 if passed else 0.0,
            details=f"cites_both={cites_both}, acknowledges_conflict={acknowledges_conflict}",
        )

    def evaluate(self, question: dict, answer: str, retrieved_ids: List[str],
                 retrieved_contents: List[str], refused: bool = False,
                 refusal_reason: Optional[str] = None) -> List[EvalResult]:
        results: List[EvalResult] = []
        results.append(self.evaluate_retrieval_precision(question, retrieved_ids))
        results.append(self.evaluate_retrieval_recall(question, retrieved_ids))
        results.append(self.evaluate_groundedness(question, answer, retrieved_contents))
        results.append(self.evaluate_citation_correctness(question, answer))
        results.append(self.evaluate_refusal_behavior(question, answer, refused))
        results.append(self.evaluate_contradictory_sources(question, answer))
        return results

    def summarize(self, results: List[EvalResult]) -> Dict[str, Any]:
        total = len(results)
        passed = sum(1 for r in results if r.passed)
        by_category: Dict[str, Dict[str, int]] = {}
        for r in results:
            cat = by_category.setdefault(r.category, {"passed": 0, "total": 0})
            cat["total"] += 1
            if r.passed:
                cat["passed"] += 1
        return {
            "total": total,
            "passed": passed,
            "failed": total - passed,
            "pass_rate": passed / max(1, total),
            "by_category": by_category,
        }
