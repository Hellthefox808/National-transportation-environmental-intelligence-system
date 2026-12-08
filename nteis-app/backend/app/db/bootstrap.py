"""Database initialization and idempotent seed bootstrap for local SQLite development."""

from datetime import datetime, timezone
import logging
import uuid

from app.core.config import settings
from app.core.security import get_password_hash, redact_sensitive_text
from app.db.base import Base
from app.db.session import SessionLocal, get_engine
from app.models.emission import (
    AlertRule,
    EmissionFactor,
    LocalAuthUser,
    SpatialCorridorAnchor,
    UserProfile,
)
from app.services.emission_engine import EmissionEngine
from app.services.india_geospatial import STATE_REGIONS, TRANSPORT_HUBS
from app.services.indicator_registry import DEFAULT_ALERT_RULES

logger = logging.getLogger("nteis.db.bootstrap")

PROTO_ADMIN_ID = uuid.UUID("00000000-0000-4000-8000-000000000001")
PROTO_ANALYST_ID = uuid.UUID("00000000-0000-4000-8000-000000000002")


def _seed_emission_factors(db) -> None:
    if db.query(EmissionFactor).count() > 0:
        return
    eff_from = datetime(2026, 1, 1, tzinfo=timezone.utc)
    for key, pollutants in EmissionEngine.DEFAULT_FACTORS.items():
        parts = key.split("_", 2)
        t_mode = parts[0]
        if t_mode == "road":
            fuel_cat = parts[1] if len(parts) > 1 else "unknown"
            vehicle_cat = parts[2].replace("_", " ") if len(parts) > 2 else None
        else:
            fuel_cat = "jet_fuel" if t_mode == "aviation" else "marine_fuel"
            vehicle_cat = parts[1] if len(parts) > 1 else None
        for pol, val in pollutants.items():
            db.add(
                EmissionFactor(
                    transport_mode=t_mode,
                    vehicle_category=vehicle_cat,
                    fuel_category=fuel_cat,
                    pollutant=pol,
                    value=float(val),
                    unit="g/km",
                    methodology_version=EmissionEngine.METHODOLOGY_VERSION,
                    emission_factor_version=EmissionEngine.METHODOLOGY_VERSION,
                    source="synthetic_prototype_registry",
                    effective_from=eff_from,
                    is_active=True,
                )
            )


def _seed_spatial_anchors(db) -> None:
    if db.query(SpatialCorridorAnchor).count() > 0:
        return
    for hub in TRANSPORT_HUBS:
        db.add(
            SpatialCorridorAnchor(
                anchor_code=hub["id"],
                state_name=hub["state"],
                region=STATE_REGIONS.get(hub["state"], "India"),
                transport_mode=hub["mode"],
                latitude=float(hub["lat"]),
                longitude=float(hub["lon"]),
                intensity_kt=float(hub["intensity_kt"]),
                provenance_class="ESTIMATED",
                synthetic=True,
            )
        )


def _seed_alert_rules(db) -> None:
    if db.query(AlertRule).count() > 0:
        return
    for r in DEFAULT_ALERT_RULES:
        db.add(
            AlertRule(
                id=uuid.UUID(r["id"]),
                rule_code=r["rule_code"],
                indicator_id=r["indicator_id"],
                transport_mode=r["transport_mode"],
                pollutant=r["pollutant"],
                threshold_value=float(r["threshold_value"]),
                unit=r["unit"],
                averaging_period=r["averaging_period"],
                governing_reference=r["governing_reference"],
                geographic_scope=r["geographic_scope"],
                rule_version=r["rule_version"],
                severity=r["severity"],
                explanation=r["explanation"],
                is_active=bool(r["is_active"]),
            )
        )


def _seed_prototype_users(db) -> None:
    if not settings.PROTOTYPE_MODE or settings.is_production:
        return
    seeds = [
        (
            PROTO_ADMIN_ID,
            "admin",
            "admin@nteis.local",
            "NTEIS Prototype Admin",
            "admin_dev_change_me",
            "administrator",
        ),
        (
            PROTO_ANALYST_ID,
            "analyst",
            "analyst@nteis.local",
            "NTEIS Prototype Analyst",
            "analyst_dev_change_me",
            "analyst",
        ),
    ]
    for uid, uname, email, full_name, pwd, role in seeds:
        existing_local = (
            db.query(LocalAuthUser).filter(LocalAuthUser.username == uname).first()
        )
        if existing_local is None:
            db.add(
                LocalAuthUser(
                    id=uid,
                    username=uname,
                    email=email,
                    full_name=full_name,
                    hashed_password=get_password_hash(pwd),
                    role=role,
                    is_active=True,
                )
            )
        existing_profile = db.query(UserProfile).filter(UserProfile.id == uid).first()
        if existing_profile is None:
            db.add(
                UserProfile(
                    id=uid,
                    username=uname,
                    email=email,
                    full_name=full_name,
                    role=role,
                    auth_provider="local",
                    is_active=True,
                )
            )


def ensure_sqlite_tables() -> None:
    """Create SQLAlchemy tables automatically only for local SQLite URLs."""
    if settings.DATABASE_URL.startswith("sqlite"):
        Base.metadata.create_all(bind=get_engine())


def initialize_local_database() -> None:
    """Initialize SQLite dev schema and seed synthetic prototype tables idempotently."""
    if not settings.DATABASE_URL.startswith("sqlite"):
        return
    try:
        ensure_sqlite_tables()
        db = SessionLocal()
        try:
            _seed_emission_factors(db)
            _seed_spatial_anchors(db)
            _seed_alert_rules(db)
            _seed_prototype_users(db)
            db.commit()
        except Exception:
            db.rollback()
            raise
        finally:
            db.close()
        logger.info("Initialized local SQLite database schema and prototype seed data.")
    except Exception as exc:
        logger.warning(
            "Local SQLite initialization skipped: %s",
            redact_sensitive_text(str(exc)),
        )
