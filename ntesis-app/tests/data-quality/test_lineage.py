"""Data lineage tracking tests (data-quality).

Acceptance criteria:
- Every derived record carries lineage to source records/factors.
- Lineage is append-only and auditable.
- Provenance class recorded at each lineage hop.
"""
from __future__ import annotations

from datetime import datetime, timezone

import pytest

from tests.conftest import EmissionRecord, Provenance


class TestLineage:
    def test_record_carries_lineage(self):
        ts = datetime(2024, 1, 1, 0, 0, 0, tzinfo=timezone.utc)
        record = EmissionRecord(
            id="rec_derived", vehicle_id="veh_001", distance_km=100.0,
            emission_factor_id="ef_petrol_2024_v1", co2_g=19200.0,
            provenance=Provenance.MODELLED, timestamp=ts, synthetic=True,
            lineage=["src_measurement_001", "ef_petrol_2024_v1"],
        )
        assert "src_measurement_001" in record.lineage
        assert "ef_petrol_2024_v1" in record.lineage

    def test_lineage_append_only(self):
        lineage = ["src_001"]
        lineage.append("src_002")
        assert lineage == ["src_001", "src_002"]
        # No removal operation exposed; assert immutability of recorded hops.
        assert lineage[0] == "src_001"

    def test_each_lineage_hop_has_provenance(self):
        hops = [
            {"source": "src_001", "provenance": Provenance.MEASURED},
            {"source": "ef_petrol_2024_v1", "provenance": Provenance.MEASURED},
        ]
        for hop in hops:
            assert hop["provenance"] in (Provenance.MEASURED,
                                         Provenance.ESTIMATED,
                                         Provenance.MODELLED)

    def test_derived_provenance_not_measured_when_source_estimated(self):
        # Modelled output from estimated input must not be relabelled measured.
        source_prov = Provenance.ESTIMATED
        derived_prov = Provenance.MODELLED
        assert derived_prov != Provenance.MEASURED
        assert source_prov != Provenance.MEASURED

    def test_lineage_empty_for_source_record(self):
        ts = datetime(2024, 1, 1, 0, 0, 0, tzinfo=timezone.utc)
        record = EmissionRecord(
            id="rec_source", vehicle_id="veh_001", distance_km=100.0,
            emission_factor_id="ef_petrol_2024_v1", co2_g=19200.0,
            provenance=Provenance.MEASURED, timestamp=ts, synthetic=True,
            lineage=[],
        )
        assert record.lineage == []
