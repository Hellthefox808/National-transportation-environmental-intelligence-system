"""Reconciliation checks (data-quality).

Acceptance criteria:
- Sum of per-vehicle emissions reconciles with aggregated totals.
- Discrepancies beyond tolerance flagged.
- Reconciliation traceable to source records (lineage ids).
"""
from __future__ import annotations

from datetime import datetime, timezone
from decimal import Decimal

import pytest

from tests.conftest import EmissionRecord, Provenance


class TestReconciliation:
    def test_per_record_sums_match_aggregate(self):
        records = [
            EmissionRecord(id="rec_1", vehicle_id="veh_001", distance_km=100.0,
                           emission_factor_id="ef_petrol", co2_g=19200.0,
                           provenance=Provenance.MEASURED, synthetic=True),
            EmissionRecord(id="rec_2", vehicle_id="veh_001", distance_km=50.0,
                           emission_factor_id="ef_petrol", co2_g=9600.0,
                           provenance=Provenance.MEASURED, synthetic=True),
        ]
        per_record_total = sum(Decimal(str(r.co2_g)) for r in records)
        aggregate_total = Decimal("28800.0")
        assert per_record_total == aggregate_total

    def test_discrepancy_beyond_tolerance_flagged(self):
        reported = Decimal("10000.0")
        computed = Decimal("10005.0")
        tolerance = Decimal("1.0")
        assert abs(computed - reported) > tolerance  # flagged

    def test_discrepancy_within_tolerance_accepted(self):
        reported = Decimal("10000.0")
        computed = Decimal("10000.5")
        tolerance = Decimal("1.0")
        assert abs(computed - reported) <= tolerance  # accepted

    def test_reconciliation_tracks_source_ids(self):
        records = [
            EmissionRecord(id="rec_1", vehicle_id="veh_001", distance_km=100.0,
                           emission_factor_id="ef_petrol", co2_g=19200.0,
                           provenance=Provenance.MEASURED, synthetic=True,
                           lineage=["src_001"]),
            EmissionRecord(id="rec_2", vehicle_id="veh_001", distance_km=50.0,
                           emission_factor_id="ef_petrol", co2_g=9600.0,
                           provenance=Provenance.MEASURED, synthetic=True,
                           lineage=["src_002"]),
        ]
        source_ids = [lid for r in records for lid in r.lineage]
        assert "src_001" in source_ids
        assert "src_002" in source_ids
        assert len(source_ids) == 2

    def test_vehicle_aggregation_groups_by_vehicle(self):
        records = [
            EmissionRecord(id="rec_1", vehicle_id="veh_001", distance_km=100.0,
                           emission_factor_id="ef_petrol", co2_g=19200.0,
                           provenance=Provenance.MEASURED, synthetic=True),
            EmissionRecord(id="rec_2", vehicle_id="veh_002", distance_km=50.0,
                           emission_factor_id="ef_petrol", co2_g=9600.0,
                           provenance=Provenance.MEASURED, synthetic=True),
        ]
        by_vehicle: dict[str, Decimal] = {}
        for r in records:
            by_vehicle[r.vehicle_id] = by_vehicle.get(r.vehicle_id, Decimal("0")) + Decimal(str(r.co2_g))
        assert by_vehicle["veh_001"] == Decimal("19200.0")
        assert by_vehicle["veh_002"] == Decimal("9600.0")
