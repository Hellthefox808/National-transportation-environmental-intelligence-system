"""Deterministic deduplication for NTEIS emission records.

Implements idempotent processing: re-running a pipeline never duplicates
records. Records are deduplicated by the idempotency key
(source_record_id + transport_mode). When duplicates are found, the record
with the highest quality outcome (passed > failed > pending > quarantined)
and, as tie-breaker, the latest calculation_timestamp is kept.

All decisions are deterministic and recorded in metadata.
"""

from __future__ import annotations

import logging
import sys
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

_REPO_ROOT = Path(__file__).resolve().parents[2]  # ntesis-app/
if str(_REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(_REPO_ROOT))

from pipelines._base import get_logger

logger = get_logger("nteis.transformation.deduplicator")

_QUALITY_RANK = {"passed": 4, "failed": 3, "pending": 2, "quarantined": 1}


@dataclass
class DedupResult:
    """Result of deduplicating a batch of records."""

    kept: List[Dict[str, Any]]
    removed: List[Dict[str, Any]]
    removed_count: int
    groups: int

    def to_dict(self) -> Dict[str, Any]:
        return {
            "kept_count": len(self.kept),
            "removed_count": self.removed_count,
            "groups": self.groups,
        }


class Deduplicator:
    """Deduplicates emission records idempotently."""

    def __init__(self, idempotency_keys: Optional[List[str]] = None):
        self.idempotency_keys = idempotency_keys or ["source_record_id", "transport_mode"]

    def deduplicate(self, records: List[Dict[str, Any]]) -> DedupResult:
        """Deduplicate records, returning kept and removed lists.

        Keeps the highest-quality record per idempotency group; ties broken by
        latest calculation_timestamp. Deterministic ordering.
        """
        groups: Dict[Tuple[Any, ...], List[Dict[str, Any]]] = {}
        order: List[Tuple[Any, ...]] = []

        for rec in records:
            key = tuple(rec.get(k) for k in self.idempotency_keys)
            if key not in groups:
                groups[key] = []
                order.append(key)
            groups[key].append(rec)

        kept: List[Dict[str, Any]] = []
        removed: List[Dict[str, Any]] = []

        for key in order:
            members = groups[key]
            if len(members) == 1:
                kept.append(self._mark_deduped(members[0], duplicates_removed=0))
                continue
            best_original = self._select_best(members)
            best = self._mark_deduped(
                best_original, duplicates_removed=len(members) - 1, group_size=len(members)
            )
            kept.append(best)
            for m in members:
                if m is not best_original:
                    removed.append(self._mark_removed(m, reason="duplicate"))

        logger.info(
            "Deduplication: %d groups, %d kept, %d removed",
            len(order),
            len(kept),
            len(removed),
        )
        return DedupResult(kept=kept, removed=removed, removed_count=len(removed), groups=len(order))

    @staticmethod
    def _rank(record: Dict[str, Any]) -> Tuple[int, str]:
        quality = str(record.get("quality_validation_status", "pending"))
        ts = str(record.get("calculation_timestamp") or "")
        return (_QUALITY_RANK.get(quality, 0), ts)

    def _select_best(self, members: List[Dict[str, Any]]) -> Dict[str, Any]:
        return max(members, key=self._rank)

    @staticmethod
    def _mark_deduped(
        record: Dict[str, Any],
        duplicates_removed: int,
        group_size: Optional[int] = None,
    ) -> Dict[str, Any]:
        rec = dict(record)
        metadata = rec.get("metadata") or {}
        metadata["deduplicated"] = True
        metadata["duplicates_removed"] = duplicates_removed
        if group_size is not None:
            metadata["dedup_group_size"] = group_size
        rec["metadata"] = metadata
        return rec

    @staticmethod
    def _mark_removed(record: Dict[str, Any], reason: str) -> Dict[str, Any]:
        rec = dict(record)
        metadata = rec.get("metadata") or {}
        metadata["deduplicated"] = False
        metadata["removal_reason"] = reason
        rec["metadata"] = metadata
        return rec


def deduplicate_records(
    records: List[Dict[str, Any]],
    idempotency_keys: Optional[List[str]] = None,
) -> DedupResult:
    """Convenience: deduplicate a list of records."""
    return Deduplicator(idempotency_keys).deduplicate(records)


__all__ = [
    "Deduplicator",
    "DedupResult",
    "deduplicate_records",
]
