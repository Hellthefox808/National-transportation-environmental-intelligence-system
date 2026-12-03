"""Integration contracts & security tests for Vercel, Supabase, and MongoDB Atlas."""

import json
from pathlib import Path
import re

from fastapi.testclient import TestClient
import pytest

from app.core.config import Settings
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
        DATABASE_URL="postgresql://localhost/nteis",
        SECRET_KEY=valid_secret,
        SUPABASE_URL="https://example.supabase.co",
        MONGODB_URI="mongodb+srv://cluster0.example.mongodb.net/nteis_metadata",
    )
    assert prod_ok.normalized_env == "production"


def test_mongo_collection_boundary_and_disabled_behavior():
    for forbidden in ("emission_records", "emission_factors", "audit_logs", "users"):
        with pytest.raises(ValueError):
            MongoMetadataClient.validate_collection(forbidden)

    for allowed in ALLOWED_COLLECTIONS:
        assert MongoMetadataClient.validate_collection(allowed) == allowed

    assert MongoMetadataClient.ping() in {"disabled", "driver_missing"}
    assert MongoMetadataClient.list_documents("ingestion_manifests") == []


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
