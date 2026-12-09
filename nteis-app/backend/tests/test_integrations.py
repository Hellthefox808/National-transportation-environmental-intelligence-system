"""Integration contracts & security tests for Vercel, Supabase, and MongoDB Atlas."""

import json
from pathlib import Path
import re

from fastapi.testclient import TestClient
import pytest

from app.core.config import Settings
from app.core.security import redact_sensitive_text
from app.db.mongo import ALLOWED_COLLECTIONS, MongoMetadataClient
from app.db.supabase_client import SupabaseIntegration
from app.main import app

REPO_ROOT = Path(__file__).resolve().parents[3]
client = TestClient(app)


def test_health_exposes_sanitized_integration_states():
    resp = client.get("/api/v1/health")
    assert resp.status_code == 200
    body = resp.json()
    assert "integrations" in body
    assert body["integrations"]["database"] == "configured"
    assert body["integrations"]["supabase"] in {"configured", "partial", "unconfigured"}
    assert body["integrations"]["mongodb"] in {"disabled", "driver_missing", "configured"}
    serialized = json.dumps(body)
    assert "mongodb+srv://" not in serialized
    assert "postgresql://" not in serialized


def test_config_enforces_tls_for_supabase_and_mongodb_in_production():
    valid_secret = "a" * 32
    with pytest.raises(ValueError):
        Settings(
            ENVIRONMENT="production",
            DATABASE_URL="postgresql://localhost/nteis",
            SECRET_KEY=valid_secret,
            SUPABASE_URL="http://insecure.supabase.co",
        )

    with pytest.raises(ValueError):
        Settings(
            ENVIRONMENT="production",
            DATABASE_URL="postgresql://localhost/nteis",
            SECRET_KEY=valid_secret,
            MONGODB_URI="mongodb://user:pass@host:27017/nteis",
        )

    prod_ok = Settings(
        ENVIRONMENT="production",
        DATABASE_URL="postgresql://nteis:secret@db.example.supabase.co:5432/nteis?sslmode=require",
        SECRET_KEY=valid_secret,
        SUPABASE_URL="https://example.supabase.co",
        MONGODB_URI="mongodb+srv://cluster0.example.mongodb.net/nteis_metadata",
    )
    assert prod_ok.normalized_env == "production"

    with pytest.raises(ValueError):
        Settings(
            ENVIRONMENT="production",
            DATABASE_URL="postgresql://nteis:secret@db.example.supabase.co:5432/nteis",
            SECRET_KEY=valid_secret,
        )


def test_sensitive_log_redaction():
    raw = (
        "postgres://nteis:supersecret@db.host:5432/nteis "
        "Authorization: Bearer tok_12345.abcde key=sbp_abcdefgh123456"
    )
    cleaned = redact_sensitive_text(raw)
    assert "supersecret" not in cleaned
    assert "tok_12345.abcde" not in cleaned
    assert "abcdefgh123456" not in cleaned
    assert "[REDACTED]" in cleaned


def test_mongo_collection_boundary_and_disabled_behavior():
    for forbidden in ("emission_records", "emission_factors", "audit_logs", "users"):
        with pytest.raises(ValueError):
            MongoMetadataClient.validate_collection(forbidden)

    for allowed in ALLOWED_COLLECTIONS:
        assert MongoMetadataClient.validate_collection(allowed) == allowed

    assert MongoMetadataClient.ping() in {"disabled", "driver_missing"}
    assert MongoMetadataClient.list_documents("ingestion_manifests") == []


def test_mongo_idempotent_upsert_indexes_and_validators():
    calls = []

    class _FakeUpdateResult:
        upserted_id = "65f0c1a2b3d4e5f600000001"

    class _FakeCollection:
        def create_index(self, keys, **kwargs):
            calls.append(("index", keys, kwargs.get("name"), kwargs.get("unique", False)))

        def update_one(self, flt, update, upsert=False):
            calls.append(("upsert", flt, "$setOnInsert" in update, upsert))
            return _FakeUpdateResult()

        def find(self, *args, **kwargs):
            class _Cursor(list):
                def sort(self, *a, **kw):
                    return self

                def limit(self, *a, **kw):
                    return self

            return _Cursor([{"filename": "sample.dta", "sha256_checksum": "abc123"}])

    fake_db = {
        "ingestion_manifests": _FakeCollection(),
        "methodology_documents": _FakeCollection(),
    }

    MongoMetadataClient.reset_client()
    doc_id = MongoMetadataClient.record_ingestion_manifest(
        filename="sample.dta",
        variables=["state", "co2_kg"],
        record_count=42,
        sha256_checksum="abc123def456",
        actor_id="admin",
        db=fake_db,
    )
    assert doc_id == "65f0c1a2b3d4e5f600000001"
    assert any(c[0] == "index" and c[2] == "uq_ingestion_sha256" and c[3] is True for c in calls)
    assert any(c[0] == "upsert" and c[2] is True and c[3] is True for c in calls)

    docs = MongoMetadataClient.list_documents("ingestion_manifests", db=fake_db)
    assert len(docs) == 1
    assert docs[0]["filename"] == "sample.dta"
    MongoMetadataClient.reset_client()


def test_supabase_storage_key_scoping_blocks_traversal():
    key = SupabaseIntegration.validate_storage_object_key(
        "550e8400-e29b-41d4-a716-446655440000",
        "vehicle_sample_2026.dta",
    )
    assert key == "550e8400-e29b-41d4-a716-446655440000/vehicle_sample_2026.dta"

    for bad_owner, bad_file in [
        ("../admin", "sample.dta"),
        ("550e8400-e29b-41d4-a716-446655440000", "../secret.dta"),
        ("550e8400-e29b-41d4-a716-446655440000", "nested/file.dta"),
        ("550e8400-e29b-41d4-a716-446655440000", "payload.csv"),
    ]:
        with pytest.raises(ValueError):
            SupabaseIntegration.validate_storage_object_key(bad_owner, bad_file)


def test_vercel_config_and_frontend_secret_hygiene():
    vercel_path = REPO_ROOT / "nteis-app" / "frontend" / "vercel.json"
    assert vercel_path.exists()
    vercel_cfg = json.loads(vercel_path.read_text(encoding="utf-8"))
    assert vercel_cfg["framework"] == "nextjs"
    header_keys = {
        h["key"]
        for rule in vercel_cfg["headers"]
        for h in rule["headers"]
    }
    assert "X-Frame-Options" in header_keys
    assert "X-Content-Type-Options" in header_keys
    assert "Strict-Transport-Security" in header_keys

    frontend_src = REPO_ROOT / "nteis-app" / "frontend" / "src"
    forbidden_tokens = ("MONGODB_URI", "SUPABASE_SECRET_KEY", "SUPABASE_SERVICE_ROLE")
    for ts_file in frontend_src.rglob("*"):
        if ts_file.suffix in {".ts", ".tsx", ".js", ".jsx"}:
            text = ts_file.read_text(encoding="utf-8")
            for tok in forbidden_tokens:
                assert tok not in text, f"Forbidden server secret '{tok}' in {ts_file}"


def test_supabase_migration_enforces_postgis_and_strict_rls():
    migration = (
        REPO_ROOT
        / "supabase"
        / "migrations"
        / "20261204000001_nteis_core_postgis_rls.sql"
    )
    assert migration.exists()
    sql = migration.read_text(encoding="utf-8")
    assert 'CREATE EXTENSION IF NOT EXISTS "postgis";' in sql
    for tbl in (
        "emission_factors",
        "emission_records",
        "spatial_corridor_anchors",
        "audit_logs",
    ):
        assert f"ALTER TABLE public.{tbl} ENABLE ROW LEVEL SECURITY;" in sql
        assert f"ALTER TABLE public.{tbl} FORCE ROW LEVEL SECURITY;" in sql
    assert "bucket_id = 'nteis-stata-uploads'" in sql
    assert not re.search(r"['\"]anon['\"]|\bto\s+anon\b", sql, re.IGNORECASE)

    rls_test = REPO_ROOT / "supabase" / "tests" / "rls_policy_test.sql"
    assert rls_test.exists()
    rls_sql = rls_test.read_text(encoding="utf-8")
    assert "relforcerowsecurity" in rls_sql
    assert "audit_logs_service_only" in rls_sql
    assert (REPO_ROOT / "supabase" / "README.md").exists()

    runbook = (REPO_ROOT / "nteis-app" / "INTEGRATION_RUNBOOK.md").read_text(encoding="utf-8")
    for playbook in (
        "Vercel Deployment Rollback",
        "Supabase Migration Failure",
        "MongoDB Atlas Network / Connection Failure",
        "Credential & Secret Rotation",
        "Backup & Restore Validation",
        "Preview Environment Cleanup",
    ):
        assert playbook in runbook

    gov_migration = (
        REPO_ROOT
        / "supabase"
        / "migrations"
        / "20261208000002_nteis_governance_indicators_alerts.sql"
    )
    assert gov_migration.exists()
    gov_sql = gov_migration.read_text(encoding="utf-8")
    for tbl in ("pipeline_runs", "alert_rules", "alert_events"):
        assert f"ALTER TABLE public.{tbl} ENABLE ROW LEVEL SECURITY;" in gov_sql
        assert f"ALTER TABLE public.{tbl} FORCE ROW LEVEL SECURITY;" in gov_sql

    seed_sql = (REPO_ROOT / "supabase" / "seed.sql").read_text(encoding="utf-8")
    assert "g/pkm" not in seed_sql
    assert "g/tkm" not in seed_sql
    assert "'g/km'" in seed_sql

    auth_migration = (
        REPO_ROOT
        / "supabase"
        / "migrations"
        / "20261208000003_nteis_user_profiles_auth_sync.sql"
    )
    assert auth_migration.exists()
    auth_sql = auth_migration.read_text(encoding="utf-8")
    for tbl in ("user_profiles", "local_auth_users"):
        assert f"ALTER TABLE public.{tbl} ENABLE ROW LEVEL SECURITY;" in auth_sql
        assert f"ALTER TABLE public.{tbl} FORCE ROW LEVEL SECURITY;" in auth_sql
    assert "REVOKE ALL ON FUNCTION public.handle_new_auth_user()" in auth_sql

    audit_migration = (
        REPO_ROOT
        / "supabase"
        / "migrations"
        / "20261209000004_nteis_audit_logging_rls.sql"
    )
    assert audit_migration.exists()
    audit_sql = audit_migration.read_text(encoding="utf-8")
    assert "audit_logs_authenticated_read" in audit_sql
    assert "audit_logs_authenticated_insert" in audit_sql
    assert "alert_events_analyst_insert" in audit_sql
    assert "REVOKE ALL ON FUNCTION public.rls_auto_enable()" in audit_sql
