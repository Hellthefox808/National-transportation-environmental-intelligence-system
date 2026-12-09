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

    files_resp = client.get("/api/v1/stata/files", headers=headers)
    assert files_resp.status_code == 200
    assert "nteis_synthetic_transport_2026.dta" in files_resp.json()

    demo_info = client.get(
        "/api/v1/stata/files/nteis_synthetic_transport_2026.dta/info",
        headers=headers,
    )
    assert demo_info.status_code == 200
    assert demo_info.json()["observation_count"] >= 6

    demo_prev = client.get(
        "/api/v1/stata/files/nteis_synthetic_transport_2026.dta/preview?limit=3",
        headers=headers,
    )
    assert demo_prev.status_code == 200
    assert len(demo_prev.json()["preview"]) == 3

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


def test_unified_factors_e20_aviation_maritime_and_ev_grid():
    headers = _auth_headers()

    e20 = client.post(
        "/api/v1/emissions/calculate",
        headers=headers,
        json={
            "transport_mode": "road",
            "vehicle_category": "passenger car",
            "fuel_category": "E20",
            "distance_km": 100.0,
            "pollutant": "CO2",
            "reporting_period": "2026-12",
            "source_dataset": "synthetic_prototype_v0.1",
        },
    )
    assert e20.status_code == 200
    assert e20.json()["calculation"]["emission_value"] == 10800.0

    avi_hc = client.post(
        "/api/v1/emissions/calculate",
        headers=headers,
        json={
            "transport_mode": "aviation",
            "distance_km": 200.0,
            "is_international": False,
            "pollutant": "HC",
            "reporting_period": "2026-12",
            "source_dataset": "synthetic",
        },
    )
    assert avi_hc.status_code == 200
    assert avi_hc.json()["calculation"]["emission_value"] == 2.0

    mar_pm = client.post(
        "/api/v1/emissions/calculate",
        headers=headers,
        json={
            "transport_mode": "maritime",
            "distance_km": 100.0,
            "is_international": True,
            "pollutant": "PM",
            "reporting_period": "2026-12",
            "source_dataset": "synthetic",
        },
    )
    assert mar_pm.status_code == 200
    assert mar_pm.json()["calculation"]["emission_value"] == 1.2

    ev_grid = client.post(
        "/api/v1/emissions/calculate/ev-grid",
        headers=headers,
        json={
            "electricity_kwh": 25.0,
            "grid_emission_factor_g_per_kwh": 710.0,
            "reporting_period": "2026-12",
            "source_dataset": "synthetic",
        },
    )
    assert ev_grid.status_code == 200
    assert ev_grid.json()["calculation"]["emission_value"] == 17750.0
    assert "NOT tailpipe" in ev_grid.json()["calculation"]["notes"]


def test_owner_isolation_indicators_alerts_reports_and_audit_rbac(monkeypatch):
    from datetime import datetime, timezone
    import uuid
    from sqlalchemy import create_engine
    from sqlalchemy.orm import sessionmaker
    from sqlalchemy.pool import StaticPool

    from app.db.base import Base
    from app.db.session import get_db
    from app.models.emission import EmissionFactor, SpatialCorridorAnchor

    mem_engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=mem_engine)
    Base.metadata.create_all(bind=mem_engine)

    with TestingSessionLocal() as db:
        db.add(
            EmissionFactor(
                id=uuid.uuid4(),
                transport_mode="road",
                vehicle_category="passenger car",
                fuel_category="petrol",
                pollutant="CO2",
                value=120.0,
                unit="g/km",
                methodology_version="v1.0-2026",
                emission_factor_version="v1.0-2026",
                source="PROTOTYPE SYNTHETIC",
                effective_from=datetime(2026, 1, 1, tzinfo=timezone.utc),
                is_active=True,
            )
        )
        db.add(
            SpatialCorridorAnchor(
                anchor_code="TEST-DEL-01",
                state_name="Delhi (NCT)",
                region="North",
                transport_mode="road",
                latitude=28.6139,
                longitude=77.2090,
                intensity_kt=18600.0,
                provenance_class="ESTIMATED",
                synthetic=True,
            )
        )
        db.commit()

    def _override_db():
        db = TestingSessionLocal()
        try:
            yield db
        finally:
            db.close()

    ext_secret = "external-owner-isolation-test-secret-32c"
    monkeypatch.setattr(settings, "SUPABASE_JWT_SECRET", ext_secret)

    def _ext_headers(sub: str, role: str) -> dict:
        tok = jwt.encode(
            {
                "sub": sub,
                "email": f"{sub[:8]}@example.org",
                "aud": "authenticated",
                "exp": int(datetime.now(timezone.utc).timestamp()) + 300,
                "app_metadata": {"role": role},
            },
            ext_secret,
            algorithm="HS256",
        )
        return {"Authorization": f"Bearer {tok}"}

    user_a = "11111111-1111-4111-8111-111111111111"
    user_b = "22222222-2222-4222-8222-222222222222"
    auditor_id = "33333333-3333-4333-8333-333333333333"

    app.dependency_overrides[get_db] = _override_db
    try:
        # DB-backed factors & anchors
        fac = client.get("/api/v1/emissions/factors", headers=_ext_headers(user_a, "viewer"))
        assert fac.status_code == 200
        assert len(fac.json()) == 1

        anc = client.get(
            "/api/v1/geospatial/india/anchors?mode=road",
            headers=_ext_headers(user_a, "viewer"),
        )
        assert anc.status_code == 200
        assert anc.json()["source"] == "database"
        assert anc.json()["anchors"][0]["anchor_code"] == "TEST-DEL-01"

        # User A creates a high-CO2 road record -> linked to DB factor & owned by user_a
        rec_a = client.post(
            "/api/v1/emissions/records",
            headers=_ext_headers(user_a, "analyst"),
            json={
                "transport_mode": "road",
                "vehicle_category": "passenger car",
                "fuel_category": "petrol",
                "distance_km": 2500.0,
                "pollutant": "CO2",
                "reporting_period": "2026-12",
                "source_dataset": "synthetic",
            },
        )
        assert rec_a.status_code == 201
        assert rec_a.json()["record"]["owner_user_id"] == user_a
        assert rec_a.json()["record"]["emission_factor_id"] is not None

        # User B sees 0 records; User A sees 1; Auditor sees 1
        list_b = client.get("/api/v1/emissions/records", headers=_ext_headers(user_b, "analyst"))
        assert list_b.status_code == 200
        assert len(list_b.json()) == 0

        list_a = client.get("/api/v1/emissions/records", headers=_ext_headers(user_a, "analyst"))
        assert list_a.status_code == 200
        assert len(list_a.json()) == 1

        list_aud = client.get(
            "/api/v1/emissions/records", headers=_ext_headers(auditor_id, "auditor")
        )
        assert list_aud.status_code == 200
        assert len(list_aud.json()) == 1

        # Indicators, Alerts & Reports
        ind = client.get("/api/v1/indicators?domain=road", headers=_ext_headers(user_a, "viewer"))
        assert ind.status_code == 200
        assert len(ind.json()) >= 2

        rules = client.get("/api/v1/alerts/rules", headers=_ext_headers(user_a, "viewer"))
        assert rules.status_code == 200
        assert len(rules.json()) >= 2

        ev = client.post(
            "/api/v1/alerts/evaluate",
            headers=_ext_headers(user_a, "analyst"),
            json={
                "transport_mode": "road",
                "pollutant": "CO2",
                "observed_value": 300000.0,
                "unit": "g",
                "source_dataset": "synthetic",
            },
        )
        assert ev.status_code == 200
        assert ev.json()["triggered_count"] == 1

        rep_json = client.get(
            "/api/v1/reports/summary", headers=_ext_headers(user_a, "analyst")
        )
        assert rep_json.status_code == 200
        assert rep_json.json()["summary"]["total_records"] == 1

        rep_csv = client.get(
            "/api/v1/reports/export?format=csv", headers=_ext_headers(user_a, "analyst")
        )
        assert rep_csv.status_code == 200
        assert "text/csv" in rep_csv.headers["content-type"]
        assert "300000.0" in rep_csv.text

        # Audit logs forbidden for analyst/viewer, allowed for auditor
        assert (
            client.get("/api/v1/audit/logs", headers=_ext_headers(user_a, "analyst")).status_code
            == 403
        )
        aud_logs = client.get(
            "/api/v1/audit/logs", headers=_ext_headers(auditor_id, "auditor")
        )
        assert aud_logs.status_code == 200
        assert len(aud_logs.json()) >= 1
    finally:
        app.dependency_overrides.pop(get_db, None)


def test_jwks_key_rotation_refreshes_cache(monkeypatch):
    from datetime import datetime, timezone
    from cryptography.hazmat.primitives.asymmetric import rsa
    import app.core.security as sec

    sec._jwks_cache.clear()
    monkeypatch.setattr(settings, "SUPABASE_JWT_SECRET", None)
    monkeypatch.setattr(settings, "AUTH_JWKS_URL", "https://auth.example.test/jwks.json")

    priv1 = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    priv2 = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    jwk1 = jwt.algorithms.RSAAlgorithm.to_jwk(priv1.public_key(), as_dict=True)
    jwk1["kid"] = "kid-1"
    jwk2 = jwt.algorithms.RSAAlgorithm.to_jwk(priv2.public_key(), as_dict=True)
    jwk2["kid"] = "kid-2"

    fetches = {"count": 0}

    class _FakeResp:
        def __init__(self, payload):
            self._payload = payload

        def raise_for_status(self):
            return None

        def json(self):
            return self._payload

    def _fake_get(url, timeout=3.0):
        fetches["count"] += 1
        return _FakeResp({"keys": [jwk1]} if fetches["count"] == 1 else {"keys": [jwk1, jwk2]})

    monkeypatch.setattr(sec.httpx, "get", _fake_get)

    tok1 = jwt.encode(
        {
            "sub": "u1",
            "aud": "authenticated",
            "exp": int(datetime.now(timezone.utc).timestamp()) + 300,
        },
        priv1,
        algorithm="RS256",
        headers={"kid": "kid-1"},
    )
    tok2 = jwt.encode(
        {
            "sub": "u2",
            "aud": "authenticated",
            "exp": int(datetime.now(timezone.utc).timestamp()) + 300,
        },
        priv2,
        algorithm="RS256",
        headers={"kid": "kid-2"},
    )

    assert sec.decode_external_token(tok1)["sub"] == "u1"
    assert sec.decode_external_token(tok1)["sub"] == "u1"
    assert fetches["count"] == 1  # cached

    # Unknown kid triggers automatic rotation refresh
    assert sec.decode_external_token(tok2)["sub"] == "u2"
    assert fetches["count"] == 2
    sec._jwks_cache.clear()


def test_local_signup_login_and_supabase_es256_jwks_flow(monkeypatch):
    import base64
    from datetime import datetime, timezone
    from cryptography.hazmat.primitives.asymmetric import ec
    from sqlalchemy import create_engine
    from sqlalchemy.orm import sessionmaker
    from sqlalchemy.pool import StaticPool

    import app.core.security as sec
    import app.api.v1.auth as auth_mod
    from app.db.base import Base
    from app.db.session import get_db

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
    auth_mod._auth_attempts.clear()
    try:
        prov = client.get("/api/v1/auth/providers")
        assert prov.status_code == 200
        assert prov.json()["password_policy"]["min_length"] == 12

        # Weak password rejected
        weak = client.post(
            "/api/v1/auth/signup",
            json={
                "email": "weak@example.org",
                "password": "short",
                "username": "weakuser",
                "provider": "local",
            },
        )
        assert weak.status_code == 422

        # Local DB signup creates viewer account and issues verifiable token
        strong_pw = "NteisSecure2026!"
        created = client.post(
            "/api/v1/auth/signup",
            json={
                "email": "researcher@example.edu",
                "password": strong_pw,
                "username": "sbu_researcher",
                "full_name": "SBU Researcher",
                "provider": "local",
            },
        )
        assert created.status_code == 201
        cjson = created.json()
        assert cjson["auth_provider"] == "local"
        assert cjson["user"]["role"] == "viewer"
        assert cjson["access_token"]

        # Duplicate email rejected cleanly
        dup = client.post(
            "/api/v1/auth/signup",
            json={
                "email": "researcher@example.edu",
                "password": strong_pw,
                "username": "sbu_other",
                "provider": "local",
            },
        )
        assert dup.status_code == 409

        # Sign in via OAuth2 form using either username or email
        tok_resp = client.post(
            "/api/v1/auth/token",
            data={"username": "researcher@example.edu", "password": strong_pw},
        )
        assert tok_resp.status_code == 200
        me_resp = client.get(
            "/api/v1/auth/me",
            headers={"Authorization": f"Bearer {tok_resp.json()['access_token']}"},
        )
        assert me_resp.status_code == 200
        assert me_resp.json()["username"] == "sbu_researcher"
        assert me_resp.json()["role"] == "viewer"

        # Supabase ES256 signup & login verified via JWKS
        priv_ec = ec.generate_private_key(ec.SECP256R1())
        nums = priv_ec.public_key().public_numbers()

        def _b64(n: int) -> str:
            return base64.urlsafe_b64encode(n.to_bytes(32, "big")).rstrip(b"=").decode()

        ec_jwk = {
            "kty": "EC",
            "crv": "P-256",
            "alg": "ES256",
            "kid": "supa-ec-1",
            "x": _b64(nums.x),
            "y": _b64(nums.y),
        }
        sec._jwks_cache.clear()
        monkeypatch.setattr(settings, "SUPABASE_URL", "https://supa.example.test")
        monkeypatch.setattr(settings, "SUPABASE_PUBLISHABLE_KEY", "sb_publishable_test_key")
        monkeypatch.setattr(settings, "AUTH_JWKS_URL", "https://supa.example.test/jwks.json")
        monkeypatch.setattr(settings, "SUPABASE_JWT_SECRET", "unused-hs256-secret-32-chars!!")

        supa_uuid = "44444444-4444-4444-8444-444444444444"
        supa_jwt = jwt.encode(
            {
                "sub": supa_uuid,
                "email": "cloud@example.edu",
                "aud": "authenticated",
                "exp": int(datetime.now(timezone.utc).timestamp()) + 300,
                "app_metadata": {"role": "analyst"},
            },
            priv_ec,
            algorithm="ES256",
            headers={"kid": "supa-ec-1"},
        )

        class _MockResp:
            def __init__(self, code, data):
                self.status_code = code
                self._data = data
                self.headers = {"content-type": "application/json"}

            def raise_for_status(self):
                return None

            def json(self):
                return self._data

        monkeypatch.setattr(
            sec.httpx, "get", lambda url, timeout=3.0: _MockResp(200, {"keys": [ec_jwk]})
        )
        monkeypatch.setattr(
            auth_mod.httpx,
            "post",
            lambda url, headers=None, json=None, timeout=8.0: (
                _MockResp(
                    200,
                    {
                        "id": supa_uuid,
                        "email": "cloud@example.edu",
                        "user": {"id": supa_uuid, "email": "cloud@example.edu"},
                    },
                )
                if "/signup" in url
                else _MockResp(
                    200,
                    {
                        "access_token": supa_jwt,
                        "user": {
                            "id": supa_uuid,
                            "email": "cloud@example.edu",
                            "app_metadata": {"role": "analyst"},
                        },
                    },
                )
            ),
        )

        supa_signup = client.post(
            "/api/v1/auth/signup",
            json={
                "email": "cloud@example.edu",
                "password": strong_pw,
                "provider": "supabase",
            },
        )
        assert supa_signup.status_code == 201
        assert supa_signup.json()["requires_email_confirmation"] is True

        supa_login = client.post(
            "/api/v1/auth/supabase/login",
            json={"email": "cloud@example.edu", "password": strong_pw},
        )
        assert supa_login.status_code == 200
        assert supa_login.json()["user"]["role"] == "analyst"

        sec._jwks_cache.clear()
    finally:
        auth_mod._auth_attempts.clear()
        app.dependency_overrides.pop(get_db, None)


def test_auth_resend_recover_verify_and_update_password_flows(monkeypatch):
    import base64
    from datetime import datetime, timezone
    from cryptography.hazmat.primitives.asymmetric import ec
    from sqlalchemy import create_engine
    from sqlalchemy.orm import sessionmaker
    from sqlalchemy.pool import StaticPool

    import app.core.security as sec
    import app.api.v1.auth as auth_mod
    from app.db.base import Base
    from app.db.session import get_db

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

    priv_ec = ec.generate_private_key(ec.SECP256R1())
    nums = priv_ec.public_key().public_numbers()

    def _b64(n: int) -> str:
        return base64.urlsafe_b64encode(n.to_bytes(32, "big")).rstrip(b"=").decode()

    ec_jwk = {
        "kty": "EC",
        "crv": "P-256",
        "alg": "ES256",
        "kid": "supa-verify-1",
        "x": _b64(nums.x),
        "y": _b64(nums.y),
    }

    supa_uuid = "55555555-5555-4555-8555-555555555555"
    supa_jwt = jwt.encode(
        {
            "sub": supa_uuid,
            "email": "verified@example.edu",
            "aud": "authenticated",
            "exp": int(datetime.now(timezone.utc).timestamp()) + 300,
            "app_metadata": {"role": "analyst"},
        },
        priv_ec,
        algorithm="ES256",
        headers={"kid": "supa-verify-1"},
    )

    class _MockResp:
        def __init__(self, code, data):
            self.status_code = code
            self._data = data
            self.headers = {"content-type": "application/json"}

        def raise_for_status(self):
            return None

        def json(self):
            return self._data

    captured_urls = []

    def _mock_post(url, headers=None, json=None, timeout=8.0):
        captured_urls.append(url)
        if "/verify" in url:
            return _MockResp(
                200,
                {
                    "access_token": supa_jwt,
                    "user": {"id": supa_uuid, "email": "verified@example.edu"},
                },
            )
        return _MockResp(200, {})

    app.dependency_overrides[get_db] = _override_db
    auth_mod._auth_attempts.clear()
    sec._jwks_cache.clear()
    try:
        monkeypatch.setattr(settings, "SUPABASE_URL", "https://supa.example.test")
        monkeypatch.setattr(settings, "SUPABASE_PUBLISHABLE_KEY", "sb_publishable_test_key")
        monkeypatch.setattr(settings, "AUTH_JWKS_URL", "https://supa.example.test/jwks.json")
        monkeypatch.setattr(
            sec.httpx, "get", lambda url, timeout=3.0: _MockResp(200, {"keys": [ec_jwk]})
        )
        monkeypatch.setattr(auth_mod.httpx, "post", _mock_post)

        # Open redirect protection rejects evil external domain
        resend = client.post(
            "/api/v1/auth/resend",
            json={
                "email": "verified@example.edu",
                "redirect_to": "https://evil.example.com/steal",
            },
        )
        assert resend.status_code == 200
        assert resend.json()["sent"] is True
        assert "evil.example.com" not in captured_urls[-1]

        rec = client.post(
            "/api/v1/auth/recover",
            json={
                "email": "verified@example.edu",
                "redirect_to": "https://nteis-frontend.vercel.app/auth/callback",
            },
        )
        assert rec.status_code == 200
        assert "redirect_to=" in captured_urls[-1]

        ver = client.post(
            "/api/v1/auth/verify",
            json={"token_hash": "hash-value-123456", "type": "signup"},
        )
        assert ver.status_code == 200
        assert ver.json()["access_token"] == supa_jwt
        assert ver.json()["user"]["role"] == "analyst"

        # Update password for local DB user
        p1 = "InitialStrong2026!"
        p2 = "UpdatedStrong2026!"
        signup = client.post(
            "/api/v1/auth/signup",
            json={
                "email": "localpw@example.edu",
                "password": p1,
                "username": "localpw",
                "provider": "local",
            },
        )
        assert signup.status_code == 201
        tok = signup.json()["access_token"]
        upd = client.post(
            "/api/v1/auth/update-password",
            headers={"Authorization": f"Bearer {tok}"},
            json={"password": p2},
        )
        assert upd.status_code == 200
        login_new = client.post(
            "/api/v1/auth/token",
            data={"username": "localpw", "password": p2},
        )
        assert login_new.status_code == 200

        # Refresh session via HttpOnly cookie & inspect personal audit logs
        def _mock_post_refresh(url, headers=None, json=None, timeout=8.0):
            if "grant_type=refresh_token" in url:
                return _MockResp(
                    200,
                    {
                        "access_token": supa_jwt,
                        "refresh_token": "rot-refresh-tok-2",
                        "expires_in": 3600,
                    },
                )
            if "/token?grant_type=password" in url:
                return _MockResp(
                    429,
                    {
                        "error_code": "over_email_send_rate_limit",
                        "msg": "email rate limit exceeded",
                    },
                )
            return _MockResp(
                400,
                {
                    "error_code": "email_not_confirmed",
                    "error_description": "Email not confirmed",
                },
            )

        monkeypatch.setattr(auth_mod.httpx, "post", _mock_post_refresh)
        client.cookies.set("nteis_refresh", "seed-refresh-tok-1")
        ref_resp = client.post("/api/v1/auth/refresh")
        assert ref_resp.status_code == 200
        assert ref_resp.json()["access_token"] == supa_jwt

        my_logs = client.get(
            "/api/v1/audit/my-logs",
            headers={"Authorization": f"Bearer {supa_jwt}"},
        )
        assert my_logs.status_code == 200
        assert any(row["action"] == "auth.token_refreshed" for row in my_logs.json())

        rl_login = client.post(
            "/api/v1/auth/supabase/login",
            json={"email": "verified@example.edu", "password": p1},
        )
        assert rl_login.status_code == 429

        out_resp = client.post(
            "/api/v1/auth/logout",
            headers={"Authorization": f"Bearer {supa_jwt}"},
        )
        assert out_resp.status_code == 200
        assert out_resp.json()["logged_out"] is True
        client.cookies.clear()

        # Re-signup with empty identities sets already_registered=True cleanly
        def _mock_existing_signup(url, headers=None, json=None, timeout=8.0):
            if "/signup" in url:
                return _MockResp(
                    200,
                    {
                        "id": supa_uuid,
                        "email": "existing@example.edu",
                        "user": {
                            "id": supa_uuid,
                            "email": "existing@example.edu",
                            "identities": [],
                        },
                    },
                )
            return _MockResp(503, {"msg": "upstream unavailable"})

        monkeypatch.setattr(auth_mod.httpx, "post", _mock_existing_signup)
        dup_supa = client.post(
            "/api/v1/auth/signup",
            json={
                "email": "existing@example.edu",
                "password": "NteisSecure2026!",
                "provider": "supabase",
            },
        )
        assert dup_supa.status_code == 201
        assert dup_supa.json()["already_registered"] is True

        # Supabase 5xx returns 503 instead of masquerading as 401 invalid password
        up_err = client.post(
            "/api/v1/auth/supabase/login",
            json={"email": "existing@example.edu", "password": "NteisSecure2026!"},
        )
        assert up_err.status_code == 503
    finally:
        sec._jwks_cache.clear()
        auth_mod._auth_attempts.clear()
        app.dependency_overrides.pop(get_db, None)


def test_quick_email_login_flow_and_toggle(monkeypatch):
    from sqlalchemy import create_engine
    from sqlalchemy.orm import sessionmaker
    from sqlalchemy.pool import StaticPool

    import app.api.v1.auth as auth_mod
    from app.db.base import Base
    from app.db.session import get_db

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
    auth_mod._auth_attempts.clear()
    try:
        prov = client.get("/api/v1/auth/providers")
        assert prov.status_code == 200
        assert prov.json()["quick_email_login"] is True

        bad_email = client.post(
            "/api/v1/auth/quick-email",
            json={"email": "not-an-email"},
        )
        assert bad_email.status_code == 400

        login_resp = client.post(
            "/api/v1/auth/quick-email",
            json={"email": "Quick.Tester@Example.COM"},
        )
        assert login_resp.status_code == 200
        ldata = login_resp.json()
        assert ldata["auth_provider"] == "quick_email"
        assert ldata["user"]["email"] == "quick.tester@example.com"
        assert ldata["user"]["role"] == "analyst"

        tok = ldata["access_token"]
        me_resp = client.get(
            "/api/v1/auth/me",
            headers={"Authorization": f"Bearer {tok}"},
        )
        assert me_resp.status_code == 200
        assert me_resp.json()["username"] == "quick.tester@example.com"
        assert me_resp.json()["role"] == "analyst"
        assert me_resp.json()["provider"] == "quick_email"

        # Baseline synthetic showcase records, alerts, and audit logs are populated
        seeded_rows = client.get(
            "/api/v1/emissions/records",
            headers={"Authorization": f"Bearer {tok}"},
        )
        assert seeded_rows.status_code == 200
        assert len(seeded_rows.json()) >= 12

        seeded_alerts = client.get(
            "/api/v1/alerts/events",
            headers={"Authorization": f"Bearer {tok}"},
        )
        assert seeded_alerts.status_code == 200
        assert len(seeded_alerts.json()) >= 2

        seeded_logs = client.get(
            "/api/v1/audit/my-logs",
            headers={"Authorization": f"Bearer {tok}"},
        )
        assert seeded_logs.status_code == 200
        assert len(seeded_logs.json()) >= 2

        # Can calculate & persist synthetic records in quick-email session
        rec = client.post(
            "/api/v1/emissions/records",
            headers={"Authorization": f"Bearer {tok}"},
            json={
                "transport_mode": "road",
                "vehicle_category": "passenger car",
                "fuel_category": "petrol",
                "distance_km": 100.0,
                "pollutant": "CO2",
                "reporting_period": "2026-12",
                "source_dataset": "synthetic",
            },
        )
        assert rec.status_code == 201

        # Refresh works via HttpOnly cookie
        ref_resp = client.post("/api/v1/auth/refresh")
        assert ref_resp.status_code == 200
        assert ref_resp.json()["auth_provider"] == "quick_email"
        assert ref_resp.json()["user"]["username"] == "quick.tester@example.com"

        # Disabling QUICK_EMAIL_LOGIN blocks endpoint and revokes quick tokens
        monkeypatch.setattr(settings, "QUICK_EMAIL_LOGIN", False)
        prov_off = client.get("/api/v1/auth/providers")
        assert prov_off.status_code == 200
        assert prov_off.json()["quick_email_login"] is False

        blocked_login = client.post(
            "/api/v1/auth/quick-email",
            json={"email": "another@example.com"},
        )
        assert blocked_login.status_code == 403

        revoked_me = client.get(
            "/api/v1/auth/me",
            headers={"Authorization": f"Bearer {tok}"},
        )
        assert revoked_me.status_code == 401
        client.cookies.clear()
    finally:
        auth_mod._auth_attempts.clear()
        app.dependency_overrides.pop(get_db, None)
