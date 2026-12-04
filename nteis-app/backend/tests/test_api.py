"""FastAPI integration and security tests using TestClient (no external server required)."""

from datetime import timedelta

from fastapi.testclient import TestClient
import jwt
import pytest

from app.core.config import Settings, settings
from app.core.security import create_access_token, decode_token
from app.main import app
from app.services.emission_engine import EmissionEngine
from app.services.stata_reader import StataReader

client = TestClient(app)


def _auth_headers(username: str = "admin", password: str = "admin_dev_change_me") -> dict:
    resp = client.post(
        "/api/v1/auth/token",
        data={"username": username, "password": password},
    )
    assert resp.status_code == 200
    token = resp.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


def test_health_and_observability_headers():
    resp = client.get("/api/v1/health")
    assert resp.status_code == 200
    data = resp.json()
    assert data["status"] == "ok"
    assert data["prototype_mode"] is True
    assert data["synthetic_data_only"] is True
    assert data["live_gov_db_access"] is False
    assert "X-Correlation-ID" in resp.headers
    assert resp.headers["X-Content-Type-Options"] == "nosniff"
    assert resp.headers["X-Frame-Options"] == "DENY"


def test_root_and_prometheus_metrics():
    root = client.get("/")
    assert root.status_code == 200
    assert "Synthetic data only" in root.json()["boundary"]

    metrics = client.get("/metrics")
    assert metrics.status_code == 200
    assert "nteis_http_requests_total" in metrics.text


def test_auth_login_and_me_excludes_password_hash():
    bad = client.post(
        "/api/v1/auth/token",
        data={"username": "admin", "password": "wrong-password"},
    )
    assert bad.status_code == 401
    assert bad.headers.get("cache-control") == "no-store"

    headers = _auth_headers("analyst", "analyst_dev_change_me")
    me = client.get("/api/v1/auth/me", headers=headers)
    assert me.status_code == 200
    body = me.json()
    assert body["username"] == "analyst"
    assert body["role"] == "analyst"
    assert "hashed_password" not in body


def test_jwt_requires_exp_iat_and_valid_claims():
    valid = create_access_token("admin", expires_delta=timedelta(minutes=5), role="administrator")
    decoded = decode_token(valid)
    assert decoded is not None
    assert decoded["sub"] == "admin"

    expired = create_access_token("admin", expires_delta=timedelta(seconds=-1))
    assert decode_token(expired) is None

    zero_ttl = create_access_token("admin", expires_delta=timedelta(0))
    assert zero_ttl != valid

    # Token missing exp must be rejected (no perpetual tokens)
    no_exp = jwt.encode(
        {"sub": "admin", "iss": "nteis", "aud": "nteis-api", "type": "access"},
        settings.SECRET_KEY,
        algorithm="HS256",
    )
    assert decode_token(no_exp) is None


def test_emissions_calculation_pagination_and_boundaries():
    headers = _auth_headers()

    factors = client.get("/api/v1/emissions/factors?mode=aviation&limit=2", headers=headers)
    assert factors.status_code == 200
    fdata = factors.json()
    assert len(fdata) == 2
    assert fdata[0]["transport_mode"] == "aviation"
    assert fdata[0]["fuel_category"] == "jet_fuel"

    road = client.post(
        "/api/v1/emissions/calculate",
        headers=headers,
        json={
            "transport_mode": "road",
            "vehicle_category": "passenger car",
            "fuel_category": "petrol",
            "distance_km": 100.0,
            "pollutant": "CO2",
            "reporting_period": "2026-Q1",
            "source_dataset": "synthetic",
        },
    )
    assert road.status_code == 200
    assert road.json()["calculation"]["emission_value"] == 12000.0
    assert road.json()["calculation"]["provenance_class"] == "ESTIMATED"

    intl = client.post(
        "/api/v1/emissions/calculate",
        headers=headers,
        json={
            "transport_mode": "aviation",
            "distance_km": 100.0,
            "is_international": True,
            "pollutant": "CO2",
            "reporting_period": "2026-Q1",
            "source_dataset": "synthetic",
        },
    )
    assert intl.status_code == 200
    assert intl.json()["calculation"]["emission_value"] == 9500.0

    ev = client.post(
        "/api/v1/emissions/calculate",
        headers=headers,
        json={
            "transport_mode": "road",
            "vehicle_category": "passenger car",
            "fuel_category": "Electric",
            "distance_km": 100.0,
            "pollutant": "CO2",
            "reporting_period": "2026-Q1",
            "source_dataset": "synthetic",
        },
    )
    assert ev.status_code == 200
    assert ev.json()["calculation"]["emission_value"] == 0.0

    non_synthetic = client.post(
        "/api/v1/emissions/calculate",
        headers=headers,
        json={
            "transport_mode": "road",
            "vehicle_category": "passenger car",
            "fuel_category": "petrol",
            "distance_km": 100.0,
            "pollutant": "CO2",
            "reporting_period": "2026-Q1",
            "source_dataset": "vahan_live",
        },
    )
    assert non_synthetic.status_code == 400


def test_emission_engine_rejects_negative_and_nan():
    with pytest.raises(ValueError):
        EmissionEngine.calculate_road("passenger car", "petrol", -5.0, "CO2")
    with pytest.raises(ValueError):
        EmissionEngine.calculate_aviation(float("nan"), False, "CO2")
    with pytest.raises(ValueError):
        EmissionEngine.calculate_maritime(float("inf"), False, "CO2")


def test_stata_path_traversal_and_extension_blocked():
    headers = _auth_headers()

    for bad_name in ("..%2F..%2Fsecret.dta", "nested/file.dta", "not_stata.csv"):
        with pytest.raises(ValueError):
            StataReader.resolve_safe_path(bad_name)

    info_resp = client.get("/api/v1/stata/files/missing.dta/info", headers=headers)
    assert info_resp.status_code == 404

    bad_upload = client.post(
        "/api/v1/stata/upload",
        headers=headers,
        files={"file": ("../../evil.dta", b"invalid", "application/octet-stream")},
    )
    assert bad_upload.status_code == 400

    bad_ext = client.post(
        "/api/v1/stata/upload",
        headers=headers,
        files={"file": ("evil.txt", b"invalid", "text/plain")},
    )
    assert bad_ext.status_code == 400

    for unsafe_dta in (".dta", "bad name.dta", "-leadingdash.dta"):
        bad_name = client.post(
            "/api/v1/stata/upload",
            headers=headers,
            files={"file": (unsafe_dta, b"invalid", "application/octet-stream")},
        )
        assert bad_name.status_code == 400


def test_production_and_staging_config_reject_weak_secrets():
    for env_name in ("prod", "production", "staging"):
        with pytest.raises(ValueError):
            Settings(
                ENVIRONMENT=env_name,
                DATABASE_URL="postgresql+psycopg://u:p@localhost:5432/nteis",
                SECRET_KEY="dev-only-change-in-production",
            )
        with pytest.raises(ValueError):
            Settings(
                ENVIRONMENT=env_name,
                DATABASE_URL="postgresql+psycopg://u:p@localhost:5432/nteis",
                SECRET_KEY="too-short",
            )


def test_india_geospatial_states_network_and_detail():
    headers = _auth_headers()

    states = client.get("/api/v1/geospatial/india/states?mode=all", headers=headers)
    assert states.status_code == 200
    sdata = states.json()
    assert sdata["type"] == "FeatureCollection"
    assert sdata["summary"]["state_count"] == 36
    assert sdata["summary"]["synthetic"] is True
    assert sdata["summary"]["provenance_class"] == "ESTIMATED"
    assert sdata["features"][0]["properties"]["extrusion_height_m"] > 0

    south = client.get(
        "/api/v1/geospatial/india/states?mode=maritime&region=South",
        headers=headers,
    )
    assert south.status_code == 200
    assert south.json()["summary"]["state_count"] == 6

    bad_region = client.get(
        "/api/v1/geospatial/india/states?region=Mars",
        headers=headers,
    )
    assert bad_region.status_code == 400

    bad_mode = client.get(
        "/api/v1/geospatial/india/states?mode=hyperloop",
        headers=headers,
    )
    assert bad_mode.status_code == 400

    network = client.get("/api/v1/geospatial/india/network?mode=aviation", headers=headers)
    assert network.status_code == 200
    ndata = network.json()
    assert len(ndata["hubs"]["features"]) > 0
    assert len(ndata["corridors"]["features"]) > 0
    assert all(f["properties"]["mode"] == "aviation" for f in ndata["hubs"]["features"])

    detail = client.get("/api/v1/geospatial/india/states/Maharashtra", headers=headers)
    assert detail.status_code == 200
    assert detail.json()["state_name"] == "Maharashtra"
    assert len(detail.json()["hubs"]) >= 3

    missing = client.get("/api/v1/geospatial/india/states/Atlantis", headers=headers)
    assert missing.status_code == 404


def test_emission_records_persistence_and_audit_trail():
    from sqlalchemy import create_engine
    from sqlalchemy.orm import sessionmaker
    from sqlalchemy.pool import StaticPool

    from app.db.base import Base
    from app.db.session import get_db
    from app.models.emission import AuditLog

    mem_engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=mem_engine)
    Base.metadata.create_all(bind=mem_engine)

    def _override_db():
        db = TestingSessionLocal()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = _override_db
    try:
        headers = _auth_headers("analyst", "analyst_dev_change_me")
        created = client.post(
            "/api/v1/emissions/records",
            headers=headers,
            json={
                "transport_mode": "road",
                "vehicle_category": "passenger car",
                "fuel_category": "petrol",
                "distance_km": 150.0,
                "pollutant": "CO2",
                "reporting_period": "2026-Q1",
                "source_dataset": "synthetic",
            },
        )
        assert created.status_code == 201
        rec = created.json()["record"]
        assert rec["emission_value"] == 18000.0
        assert rec["provenance_class"] == "ESTIMATED"
        assert rec["source_dataset"] == "synthetic"

        listed = client.get(
            "/api/v1/emissions/records?mode=ROAD&pollutant=co2&reporting_period=2026-Q1",
            headers=headers,
        )
        assert listed.status_code == 200
        rows = listed.json()
        assert len(rows) == 1
        assert rows[0]["emission_value"] == 18000.0

        with TestingSessionLocal() as db:
            logs = db.query(AuditLog).all()
            assert len(logs) == 1
            assert logs[0].action == "emission_record.create"
            assert logs[0].actor_id == "analyst"
    finally:
        app.dependency_overrides.pop(get_db, None)


def test_external_jwt_resolves_only_app_metadata_role(monkeypatch):
    from datetime import datetime, timezone
    from app.core.security import decode_external_token

    ext_secret = "external-supabase-jwt-test-secret-32chars"
    monkeypatch.setattr(settings, "SUPABASE_JWT_SECRET", ext_secret)
    token = jwt.encode(
        {
            "sub": "user-uuid-123",
            "email": "analyst@example.org",
            "aud": "authenticated",
            "exp": int(datetime.now(timezone.utc).timestamp()) + 300,
            "user_metadata": {"role": "administrator"},
            "app_metadata": {"role": "analyst"},
        },
        ext_secret,
        algorithm="HS256",
    )
    resolved = decode_external_token(token)
    assert resolved is not None
    assert resolved["username"] == "analyst@example.org"
    assert resolved["role"] == "analyst"

    elevated_attempt = jwt.encode(
        {
            "sub": "user-uuid-456",
            "aud": "authenticated",
            "exp": int(datetime.now(timezone.utc).timestamp()) + 300,
            "user_metadata": {"role": "administrator"},
        },
        ext_secret,
        algorithm="HS256",
    )
    safe_resolved = decode_external_token(elevated_attempt)
    assert safe_resolved is not None
    assert safe_resolved["role"] == "viewer"


def test_long_password_bcrypt_prehash_and_rate_limiter_eviction():
    from app.api.v1.auth import _MAX_TRACKED_IPS, _auth_attempts, _check_auth_rate_limit
    from app.core.security import get_password_hash, verify_password

    pw_90_a = "x" * 75 + "alpha-tail-90"
    pw_90_b = "x" * 75 + "bravo-tail-90"
    hashed = get_password_hash(pw_90_a)
    assert verify_password(pw_90_a, hashed) is True
    assert verify_password(pw_90_b, hashed) is False

    _auth_attempts.clear()
    for i in range(_MAX_TRACKED_IPS + 25):
        _auth_attempts[f"198.51.100.{i}"].append(0.0)
    _check_auth_rate_limit("203.0.113.1")
    assert len(_auth_attempts) <= _MAX_TRACKED_IPS
    _auth_attempts.clear()


def test_readiness_endpoint_and_validation_correlation_id(monkeypatch):
    import app.api.v1.health as health_mod

    ok_resp = client.get("/api/v1/health/ready")
    assert ok_resp.status_code == 200
    assert ok_resp.json()["status"] == "ready"
    assert ok_resp.json()["integrations"]["database"] == "connected"

    monkeypatch.setattr(health_mod, "check_database_health", lambda: "degraded")
    degraded = client.get("/api/v1/health/ready")
    assert degraded.status_code == 503
    assert degraded.json()["status"] == "degraded"

    cid = "req-corr-test-123"
    invalid = client.post(
        "/api/v1/emissions/calculate",
        headers={**_auth_headers(), "X-Correlation-ID": cid},
        json={"transport_mode": "road", "distance_km": "invalid-number"},
    )
    assert invalid.status_code == 422
    assert invalid.headers.get("X-Correlation-ID") == cid
    assert invalid.json().get("correlation_id") == cid
