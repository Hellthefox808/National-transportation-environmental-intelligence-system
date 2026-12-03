"""Shared pytest fixtures for the top-level NTEIS test suites
(data-quality, scientific-validation, integration, security).

These are independent of the backend service fakes and provide synthetic,
self-contained domain doubles so every suite runs without a live database or
external service. All data is synthetic; no real citizen data is used.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime, timezone
from enum import Enum
from typing import Any, Dict, List, Optional
import uuid

import pytest


class Provenance(str, Enum):
    MEASURED = "MEASURED"
    ESTIMATED = "ESTIMATED"
    MODELLED = "MODELLED"


class VehicleType(str, Enum):
    ICE_PETROL = "ICE_PETROL"
    ICE_DIESEL = "ICE_DIESEL"
    EV_BEV = "EV_BEV"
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
    co2_g: float
    provenance: Provenance
    synthetic: bool = True
    timestamp: datetime = field(default_factory=lambda: datetime.now(timezone.utc))
    lineage: List[str] = field(default_factory=list)


@dataclass
class User:
    id: str
    email: str
    role: Role
    jurisdiction: Optional[str] = None


def _new_id(prefix: str) -> str:
    return f"{prefix}_{uuid.uuid4().hex[:12]}"


SYNTHETIC_FACTORS: List[EmissionFactor] = [
    EmissionFactor("ef_petrol_2024_v1", VehicleType.ICE_PETROL, FuelType.PETROL,
                   192.0, 2024, "synthetic-reference", "1.0.0"),
    EmissionFactor("ef_diesel_2024_v1", VehicleType.ICE_DIESEL, FuelType.DIESEL,
                   225.0, 2024, "synthetic-reference", "1.0.0"),
    EmissionFactor("ef_cng_2024_v1", VehicleType.CNG, FuelType.CNG,
                   165.0, 2024, "synthetic-reference", "1.0.0"),
    EmissionFactor("ef_ev_2024_v1", VehicleType.EV_BEV, FuelType.ELECTRICITY,
                   0.0, 2024, "synthetic-reference", "1.0.0"),
]


SYNTHETIC_USERS: List[User] = [
    User("u_admin", "admin@nteis.example", Role.ADMIN),
    User("u_analyst", "analyst@nteis.example", Role.ANALYST),
    User("u_viewer", "viewer@nteis.example", Role.VIEWER),
    User("u_citizen_mh", "citizen@example.in", Role.CITIZEN, "MH"),
    User("u_citizen_dl", "citizen2@example.in", Role.CITIZEN, "DL"),
]


@pytest.fixture
def factors() -> List[EmissionFactor]:
    return list(SYNTHETIC_FACTORS)


@pytest.fixture
def users() -> List[User]:
    return list(SYNTHETIC_USERS)


@pytest.fixture
def petrol_factor(factors) -> EmissionFactor:
    return next(f for f in factors if f.fuel_type == FuelType.PETROL)


@pytest.fixture
def ev_factor(factors) -> EmissionFactor:
    return next(f for f in factors if f.vehicle_type == VehicleType.EV_BEV)


@pytest.fixture
def now() -> datetime:
    return datetime.now(timezone.utc)
