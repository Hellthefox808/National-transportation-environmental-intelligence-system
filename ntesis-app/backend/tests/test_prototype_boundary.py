"""Prototype boundary tests.

Acceptance criteria:
- Only synthetic data is used in the prototype; no live government/citizen DB
  access.
- Every test fixture and record is flagged synthetic=True.
- Tests must not reach out to real databases, external APIs, or citizen data.
"""
from __future__ import annotations

from conftest import EmissionFactor, EmissionRecord, Provenance


class TestPrototypeBoundary:
    def test_all_emission_factors_synthetic(self, emission_factors):
        assert all(f.synthetic is True for f in emission_factors)

    def test_all_records_synthetic(self, engine):
        engine.record("veh_001", 10.0, "ef_ice_petrol_2024_v1",
                      Provenance.MEASURED, synthetic=True)
        assert all(r.synthetic is True for r in engine.records)

    def test_no_real_citizen_identifiers(self, engine, users):
        for user in users:
            assert "example.in" in user.email or "nteis.example" in user.email
        for record in engine.records:
            assert "citizen" not in record.vehicle_id.lower()

    def test_fixture_sources_are_synthetic_reference(self, emission_factors):
        for factor in emission_factors:
            assert factor.source == "synthetic-reference"

    def test_test_client_reports_synthetic_only(self, test_client):
        response = test_client.get("/health")
        assert response.status_code == 200
        body = response.json()
        assert body.get("synthetic_only") is True

