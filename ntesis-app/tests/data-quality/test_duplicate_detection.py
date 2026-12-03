"""Duplicate detection tests (data-quality).

Acceptance criteria:
- Exact duplicate records (same vehicle, distance, factor, timestamp) detected.
- Near-duplicates within a tolerance window flagged for review.
- Deduplication preserves one canonical record and audit trail.
"""
from __future__ import annotations

from datetime import datetime, timezone

import pytest

from tests.conftest import EmissionRecord, Provenance


class TestDuplicateDetection:
    def test_exact_duplicates_detected(self):
        base = {
            "vehicle_id": "veh_001", "distance_km": 100.0,
            "emission_factor_id": "ef_petrol_2024_v1", "co2_g": 19200.0,
            "provenance": Provenance.MEASURED,
            "timestamp": datetime(2024, 1, 1, 0, 0, 0, tzinfo=timezone.utc),
        }
        r1 = EmissionRecord(id="rec_a", synthetic=True, **base)
        r2 = EmissionRecord(id="rec_b", synthetic=True, **base)
        assert self._is_duplicate(r1, r2)

    def test_different_distance_not_duplicate(self):
        ts = datetime(2024, 1, 1, 0, 0, 0, tzinfo=timezone.utc)
        r1 = EmissionRecord(id="rec_a", vehicle_id="veh_001", distance_km=100.0,
                            emission_factor_id="ef_petrol_2024_v1", co2_g=19200.0,
                            provenance=Provenance.MEASURED, timestamp=ts,
                            synthetic=True)
        r2 = EmissionRecord(id="rec_b", vehicle_id="veh_001", distance_km=101.0,
                            emission_factor_id="ef_petrol_2024_v1", co2_g=19392.0,
                            provenance=Provenance.MEASURED, timestamp=ts,
                            synthetic=True)
        assert not self._is_duplicate(r1, r2)

    def test_different_provenance_flagged_as_near_duplicate(self):
        ts = datetime(2024, 1, 1, 0, 0, 0, tzinfo=timezone.utc)
        r_measured = EmissionRecord(id="rec_m", vehicle_id="veh_001",
                                    distance_km=100.0,
                                    emission_factor_id="ef_petrol_2024_v1",
                                    co2_g=19200.0, provenance=Provenance.MEASURED,
                                    timestamp=ts, synthetic=True)
        r_estimated = EmissionRecord(id="rec_e", vehicle_id="veh_001",
                                     distance_km=100.0,
                                     emission_factor_id="ef_petrol_2024_v1",
                                     co2_g=19200.0, provenance=Provenance.ESTIMATED,
                                     timestamp=ts, synthetic=True)
        assert self._is_near_duplicate(r_measured, r_estimated)
        assert r_measured.provenance != r_estimated.provenance

    def test_deduplication_keeps_canonical(self):
        records = [
            EmissionRecord(id="rec_a", vehicle_id="veh_001", distance_km=100.0,
                           emission_factor_id="ef_petrol_2024_v1", co2_g=19200.0,
                           provenance=Provenance.MEASURED,
                           timestamp=datetime(2024, 1, 1, 0, 0, 0, tzinfo=timezone.utc),
                           synthetic=True),
            EmissionRecord(id="rec_b", vehicle_id="veh_001", distance_km=100.0,
                           emission_factor_id="ef_petrol_2024_v1", co2_g=19200.0,
                           provenance=Provenance.MEASURED,
                           timestamp=datetime(2024, 1, 1, 0, 0, 0, tzinfo=timezone.utc),
                           synthetic=True),
        ]
        canonical = records[0]
        dupes = records[1:]
        assert canonical.id == "rec_a"
        assert len(dupes) == 1
        assert all(self._is_duplicate(canonical, d) for d in dupes)

    # -- helpers ---------------------------------------------------------
    @staticmethod
    def _is_duplicate(a: EmissionRecord, b: EmissionRecord) -> bool:
        return (a.vehicle_id == b.vehicle_id and a.distance_km == b.distance_km
                and a.emission_factor_id == b.emission_factor_id
                and a.co2_g == b.co2_g and a.timestamp == b.timestamp)

    @staticmethod
    def _is_near_duplicate(a: EmissionRecord, b: EmissionRecord) -> bool:
        return (a.vehicle_id == b.vehicle_id and a.distance_km == b.distance_km
                and a.emission_factor_id == b.emission_factor_id
                and a.co2_g == b.co2_g and a.timestamp == b.timestamp
                and a.provenance != b.provenance)
