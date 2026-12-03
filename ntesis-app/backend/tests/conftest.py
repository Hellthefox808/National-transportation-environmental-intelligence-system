"""Shared pytest fixtures and in-memory test doubles for the NTEIS backend.

These fixtures define the acceptance surface the backend must implement:
deterministic emission calculation, provenance enforcement
(MEASURED/ESTIMATED/MODELLED), EV tailpipe = 0, synthetic-only prototype data,
and RBAC/ABAC access control. The in-memory fakes below stand in for the real
PostgreSQL/TimescaleDB-backed services until those implementations land; every
test asserts against the contracts, not the fakes.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime, timezone
from enum import Enum
from typing import Any, Callable, Dict, List, Optional
import uuid

import pytest

from fastapi.testclient import TestClient


# ---------------------------------------------------------------------------
# Domain model
# ---------------------------------------------------------------------------


class Provenance(str, Enum):
    """Provenance class for an emission value.

    Estimated/modelled values must never be conflated with measured ones.
    """
    MEASURED = "MEASURED"
    ESTIMATED = "ESTIMATED"
    MODELLED = "MODELLED"


class VehicleType(str, Enum):
    ICE_PETROL = "ICE_PETROL"
    ICE_DIESEL = "ICE_DIESEL"
    EV_BEV = "EV_BEV"
    EV_PHEV = "EV_PHEV"
    CNG = "CNG"


class FuelType(str, Enum):
    PETROL = "PETROL"
    DIESEL = "DIESEL"
    ELECTRICITY = "ELECTRICITY"
    CNG = "CNG"


class Role(str, Enum):
    ADMIN = "admin"
    ANALYST = "analyst"
    VIEWER = "viewer"
    CITIZEN = "citizen"


@dataclass(frozen=True)
class EmissionFactor:
    id: str
    vehicle_type: VehicleType
    fuel_type: FuelType
    g_per_km: float
    year: int
    source: str
    version: str
    synthetic: bool = True


@dataclass
class EmissionRecord:
    id: str
    vehicle_id: str
    distance_km: float
    emission_factor_id: str
    co2_tailpipe_g: float
    co2_lifecycle_g: float
    provenance: Provenance
    timestamp: datetime
    synthetic: bool = True
    metadata: Dict[str, Any] = field(default_factory=dict)


@dataclass
class User:
    id: str
    email: str
    role: Role
    jurisdiction: Optional[str] = None  # ABAC scoping attribute


@dataclass
class AccessDecision:
    allowed: bool
    reason: str


# ---------------------------------------------------------------------------
# Synthetic test data (no real citizen data anywhere)
# ---------------------------------------------------------------------------


def _new_id(prefix: str) -> str:
    return f"{prefix}_{uuid.uuid4().hex[:12]}"


SYNTHETIC_EMISSION_FACTORS: List[EmissionFactor] = [
    EmissionFactor(
        id="ef_ice_petrol_2024_v1",
        vehicle_type=VehicleType.ICE_PETROL,
        fuel_type=FuelType.PETROL,
        g_per_km=192.0,
        year=2024,
        source="synthetic-reference",
        version="1.0.0",
        synthetic=True,
    ),
    EmissionFactor(
        id="ef_ice_diesel_2024_v1",
        vehicle_type=VehicleType.ICE_DIESEL,
        fuel_type=FuelType.DIESEL,
        g_per_km=225.0,
        year=2024,
        source="synthetic-reference",
        version="1.0.0",
        synthetic=True,
    ),
    EmissionFactor(
        id="ef_cng_2024_v1",
        vehicle_type=VehicleType.CNG,
        fuel_type=FuelType.CNG,
        g_per_km=165.0,
        year=2024,
        source="synthetic-reference",
        version="1.0.0",
        synthetic=True,
    ),
    EmissionFactor(
        id="ef_ev_phev_petrol_2024_v1",
        vehicle_type=VehicleType.EV_PHEV,
        fuel_type=FuelType.PETROL,
        g_per_km=95.0,
        year=2024,
        source="synthetic-reference",
        version="1.0.0",
        synthetic=True,
    ),
]


SYNTHETIC_USERS: List[User] = [
    User(id="u_admin", email="admin@nteis.example", role=Role.ADMIN),
    User(id="u_analyst", email="analyst@nteis.example", role=Role.ANALYST),
    User(id="u_viewer", email="viewer@nteis.example", role=Role.VIEWER),
    User(id="u_citizen_mh", email="citizen@example.in", role=Role.CITIZEN, jurisdiction="MH"),
    User(id="u_citizen_dl", email="citizen2@example.in", role=Role.CITIZEN, jurisdiction="DL"),
]


# ---------------------------------------------------------------------------
# In-memory test doubles
# ---------------------------------------------------------------------------


class FakeEmissionEngine:
    """In-memory deterministic emission engine used as a test double."""

    def __init__(self, factors: List[EmissionFactor]) -> None:
        self._factors: Dict[str, EmissionFactor] = {f.id: f for f in factors}
        self.records: List[EmissionRecord] = []

    def factor_for(self, vehicle_type: VehicleType, fuel_type: FuelType) -> Optional[EmissionFactor]:
        for f in self._factors.values():
            if f.vehicle_type == vehicle_type and f.fuel_type == fuel_type:
                return f
        return None

    def calculate_tailpipe_g(self, vehicle_type: VehicleType, fuel_type: FuelType,
                             distance_km: float) -> float:
        """Deterministic tailpipe CO2 (g). EV_BEV on electricity is always 0."""
        if vehicle_type == VehicleType.EV_BEV and fuel_type == FuelType.ELECTRICITY:
            return 0.0
        factor = self.factor_for(vehicle_type, fuel_type)
        if factor is None:
            raise ValueError(f"no emission factor for {vehicle_type}/{fuel_type}")
        return round(distance_km * factor.g_per_km, 6)

    def calculate_lifecycle_g(self, vehicle_type: VehicleType, fuel_type: FuelType,
                              distance_km: float) -> float:
        tailpipe = self.calculate_tailpipe_g(vehicle_type, fuel_type, distance_km)
        # Upstream lifecycle uplift (synthetic approximation); EV upstream > 0.
        uplift = {
            FuelType.PETROL: 1.15,
            FuelType.DIESEL: 1.12,
            FuelType.CNG: 1.10,
            FuelType.ELECTRICITY: 1.40,
        }[fuel_type]
        return round(tailpipe * uplift, 6)

    def record(self, vehicle_id: str, distance_km: float, emission_factor_id: str,
               provenance: Provenance, synthetic: bool = True,
               metadata: Optional[Dict[str, Any]] = None) -> EmissionRecord:
        if distance_km < 0:
            raise ValueError("distance_km must be non-negative")
        if not isinstance(provenance, Provenance):
            raise ValueError("invalid provenance class")
        factor = self._factors[emission_factor_id]
        tailpipe = self.calculate_tailpipe_g(factor.vehicle_type, factor.fuel_type, distance_km)
        lifecycle = self.calculate_lifecycle_g(factor.vehicle_type, factor.fuel_type, distance_km)
        record = EmissionRecord(
            id=_new_id("rec"),
            vehicle_id=vehicle_id,
            distance_km=distance_km,
            emission_factor_id=emission_factor_id,
            co2_tailpipe_g=tailpipe,
            co2_lifecycle_g=lifecycle,
            provenance=provenance,
            timestamp=datetime.now(timezone.utc),
            synthetic=synthetic,
            metadata=metadata or {},
        )
        self.records.append(record)
        return record


class FakeAuthorization:
    """In-memory RBAC/ABAC authorizer used as a test double."""

    # (role, resource, action) -> allowed
    RBAC: Dict[tuple, bool] = {
        (Role.ADMIN, "emission_records", "read"): True,
        (Role.ADMIN, "emission_records", "write"): True,
        (Role.ADMIN, "users", "read"): True,
        (Role.ADMIN, "users", "write"): True,
        (Role.ANALYST, "emission_records", "read"): True,
        (Role.ANALYST, "emission_records", "write"): True,
        (Role.ANALYST, "users", "read"): False,
        (Role.VIEWER, "emission_records", "read"): True,
        (Role.VIEWER, "emission_records", "write"): False,
        (Role.CITIZEN, "emission_records", "read"): True,
        (Role.CITIZEN, "emission_records", "write"): False,
    }

    def authorize(self, user: User, resource: str, action: str,
                  jurisdiction: Optional[str] = None) -> AccessDecision:
        key = (user.role, resource, action)
        allowed = self.RBAC.get(key, False)
        # ABAC: citizens may only read their own jurisdiction's data.
        if allowed and user.role == Role.CITIZEN:
            if jurisdiction is None:
                allowed = False
                reason = "jurisdiction required"
            elif jurisdiction == user.jurisdiction:
                allowed = True
                reason = "jurisdiction match"
            else:
                allowed = False
                reason = "jurisdiction mismatch"
        else:
            reason = "rbac allowed" if allowed else "rbac denied"
        return AccessDecision(allowed=allowed, reason=reason)


# ---------------------------------------------------------------------------
# Fixtures
# ---------------------------------------------------------------------------


@pytest.fixture
def provenance() -> type[Provenance]:
    return Provenance


@pytest.fixture
def vehicle_type() -> type[VehicleType]:
    return VehicleType


@pytest.fixture
def fuel_type() -> type[FuelType]:
    return FuelType


@pytest.fixture
def role() -> type[Role]:
    return Role


@pytest.fixture
def emission_factors() -> List[EmissionFactor]:
    return list(SYNTHETIC_EMISSION_FACTORS)


@pytest.fixture
def engine(emission_factors: List[EmissionFactor]) -> FakeEmissionEngine:
    return FakeEmissionEngine(emission_factors)


@pytest.fixture
def users() -> List[User]:
    return list(SYNTHETIC_USERS)


@pytest.fixture
def authz() -> FakeAuthorization:
    return FakeAuthorization()


@pytest.fixture
def admin_user(users: List[User]) -> User:
    return next(u for u in users if u.role == Role.ADMIN)


@pytest.fixture
def analyst_user(users: List[User]) -> User:
    return next(u for u in users if u.role == Role.ANALYST)


@pytest.fixture
def viewer_user(users: List[User]) -> User:
    return next(u for u in users if u.role == Role.VIEWER)


@pytest.fixture
def citizen_mh(users: List[User]) -> User:
    return next(u for u in users if u.id == "u_citizen_mh")


@pytest.fixture
def citizen_dl(users: List[User]) -> User:
    return next(u for u in users if u.id == "u_citizen_dl")


@pytest.fixture
def base_record(engine: FakeEmissionEngine) -> EmissionRecord:
    return engine.record(
        vehicle_id="veh_synth_001",
        distance_km=100.0,
        emission_factor_id="ef_ice_petrol_2024_v1",
        provenance=Provenance.MEASURED,
        synthetic=True,
    )


@pytest.fixture
def test_client() -> TestClient:
    """Placeholder FastAPI test client.

    Wire this to the real FastAPI application once `app.main` exists. Until
    then it returns a client against an empty app so the fixture contract is
    present and imports do not fail.
    """
    from fastapi import FastAPI
    app = FastAPI(title="NTEIS Backend (stub)")

    @app.get("/health")
    def health():
        return {"status": "ok", "synthetic_only": True}

    return TestClient(app)

