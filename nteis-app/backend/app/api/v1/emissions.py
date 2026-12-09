"""Emission calculation and records API routes."""

from collections import defaultdict
from datetime import datetime, timezone
import logging
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.api.v1.auth import get_current_user, require_role
from app.core.security import parse_uuid_or_none, redact_sensitive_text
from app.db.session import get_db
from app.models.emission import AuditLog, EmissionFactor, EmissionRecord
from app.schemas.emission import (
    EmissionCalculationRequest,
    EmissionFactorRead,
    EmissionRecordRead,
    EVGridCalculationRequest,
)
from app.services.emission_engine import CalculationResult, EmissionEngine
from app.services.synthetic_data import generate_synthetic_dataset, seed_user_showcase_data

router = APIRouter()
logger = logging.getLogger("nteis.api.emissions")

ALLOWED_SYNTHETIC_DATASETS = frozenset({"synthetic", "synthetic_prototype_v0.1"})
GHG_POLLUTANTS = frozenset({"CO2", "CH4", "N2O"})

BOUNDARY_NOTICE = (
    "Result is ESTIMATED, not MEASURED. "
    "Not conclusive evidence of legal violations. "
    "Synthetic prototype data only."
)


def _validate_synthetic_source(source_dataset: str) -> None:
    if source_dataset not in ALLOWED_SYNTHETIC_DATASETS:
        raise HTTPException(
            status_code=400,
            detail=(
                "Prototype only accepts source_dataset='synthetic' or "
                "'synthetic_prototype_v0.1'. Live government data access is not authorized."
            ),
        )


def _compute_deterministic(request: EmissionCalculationRequest) -> CalculationResult:
    _validate_synthetic_source(request.source_dataset)

    if request.distance_km is None:
        raise HTTPException(
            status_code=400,
            detail="distance_km is required for deterministic emission calculation.",
        )

    try:
        if request.transport_mode == "road":
            return EmissionEngine.calculate_road(
                vehicle_category=request.vehicle_category or "passenger car",
                fuel_category=request.fuel_category or "petrol",
                distance_km=request.distance_km,
                pollutant=request.pollutant,
            )
        if request.transport_mode == "aviation":
            return EmissionEngine.calculate_aviation(
                flight_distance_km=request.distance_km,
                is_international=request.is_international,
                pollutant=request.pollutant,
            )
        if request.transport_mode == "maritime":
            return EmissionEngine.calculate_maritime(
                voyage_distance_km=request.distance_km,
                is_international=request.is_international,
                pollutant=request.pollutant,
            )
        raise HTTPException(
            status_code=400,
            detail=f"Unknown transport_mode: {request.transport_mode}",
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


def _lookup_factor_id(db: Session, payload: EmissionCalculationRequest):
    try:
        q = db.query(EmissionFactor).filter(
            EmissionFactor.is_active.is_(True),
            func.lower(EmissionFactor.transport_mode) == payload.transport_mode.lower(),
            func.lower(EmissionFactor.pollutant) == payload.pollutant.lower(),
        )
        if payload.transport_mode == "road":
            if payload.vehicle_category:
                q = q.filter(
                    func.lower(EmissionFactor.vehicle_category)
                    == payload.vehicle_category.lower()
                )
            if payload.fuel_category:
                q = q.filter(
                    func.lower(EmissionFactor.fuel_category) == payload.fuel_category.lower()
                )
        factor = q.first()
        return factor.id if factor is not None else None
    except Exception:
        return None


def _apply_owner_scope(query, current_user: Dict[str, Any]):
    caller_uuid = parse_uuid_or_none(current_user.get("sub"))
    role = str(current_user.get("role", "")).lower()
    if caller_uuid is not None and role not in {"administrator", "auditor"}:
        return query.filter(EmissionRecord.owner_user_id == caller_uuid)
    return query


@router.post(
    "/emissions/calculate",
    response_model=Dict[str, Any],
    tags=["emissions"],
    summary="Calculate transportation emissions (deterministic)",
)
async def calculate_emissions(
    request: EmissionCalculationRequest,
    current_user=Depends(get_current_user),
):
    """Calculate emissions for a transportation activity.

    Prototype boundary: source_dataset must be synthetic.
    Results are ESTIMATED, not MEASURED. Not conclusive evidence of legal violations.
    """
    result = _compute_deterministic(request)
    return {
        "calculation": {
            "emission_value": result.emission_value,
            "emission_unit": result.emission_unit,
            "provenance_class": result.provenance_class,
            "methodology_version": result.methodology_version,
            "notes": result.notes,
            "calculation_inputs": result.calculation_inputs,
        },
        "boundary_notice": BOUNDARY_NOTICE,
    }


@router.post(
    "/emissions/calculate/ev-grid",
    response_model=Dict[str, Any],
    tags=["emissions"],
    summary="Calculate upstream grid-adjusted electricity emissions for EVs",
)
async def calculate_ev_grid(
    request: EVGridCalculationRequest,
    current_user=Depends(get_current_user),
):
    """Calculate upstream electricity emissions for EVs (never labelled as tailpipe)."""
    _validate_synthetic_source(request.source_dataset)
    try:
        result = EmissionEngine.calculate_ev_grid_adjusted(
            electricity_kwh=request.electricity_kwh,
            grid_emission_factor_g_per_kwh=request.grid_emission_factor_g_per_kwh,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    return {
        "calculation": {
            "emission_value": result.emission_value,
            "emission_unit": result.emission_unit,
            "provenance_class": result.provenance_class,
            "methodology_version": result.methodology_version,
            "notes": result.notes,
            "calculation_inputs": result.calculation_inputs,
        },
        "reporting_period": request.reporting_period,
        "boundary_notice": BOUNDARY_NOTICE,
    }


@router.post(
    "/emissions/records",
    status_code=status.HTTP_201_CREATED,
    response_model=Dict[str, Any],
    tags=["emissions"],
    summary="Compute deterministically and persist an emission record with audit trail",
)
def create_emission_record(
    payload: EmissionCalculationRequest,
    http_request: Request,
    db: Session = Depends(get_db),
    current_user=Depends(require_role("analyst")),
):
    """Compute emissions server-side and persist record + audit event transactionally."""
    result = _compute_deterministic(payload)
    owner_uuid = parse_uuid_or_none(current_user.get("sub"))
    factor_id = _lookup_factor_id(db, payload)

    record_meta = dict(payload.metadata or {})
    record_meta["synthetic"] = True
    record_meta["inputs"] = result.calculation_inputs
    record_meta["actor"] = current_user.get("username")

    record = EmissionRecord(
        owner_user_id=owner_uuid,
        transport_mode=payload.transport_mode,
        vehicle_category=payload.vehicle_category,
        fuel_category=payload.fuel_category,
        distance_km=payload.distance_km,
        fuel_consumed_l=payload.fuel_consumed_l,
        pollutant=payload.pollutant,
        emission_value=result.emission_value,
        emission_unit=result.emission_unit,
        provenance_class=result.provenance_class,
        methodology_version=result.methodology_version,
        emission_factor_id=factor_id,
        emission_factor_version=EmissionEngine.METHODOLOGY_VERSION,
        reporting_period=payload.reporting_period,
        calculation_timestamp=datetime.now(timezone.utc),
        source_dataset=payload.source_dataset,
        quality_validation_status="validated",
        extra_metadata=record_meta,
        notes=result.notes,
    )
    try:
        db.add(record)
        db.flush()
        audit = AuditLog(
            actor_user_id=owner_uuid,
            actor_id=current_user.get("username"),
            action="emission_record.create",
            resource_type="emission_record",
            resource_id=str(record.id),
            details={
                "transport_mode": record.transport_mode,
                "pollutant": record.pollutant,
                "provenance_class": record.provenance_class,
                "source_dataset": record.source_dataset,
            },
            ip_address=http_request.client.host if http_request.client else None,
            user_agent=http_request.headers.get("user-agent"),
        )
        db.add(audit)
        db.commit()
        db.refresh(record)
    except Exception as exc:
        db.rollback()
        logger.warning(
            "Failed to persist emission record: %s",
            redact_sensitive_text(str(exc)),
        )
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Database unavailable for emission record persistence.",
        )

    return {
        "record": EmissionRecordRead.model_validate(record).model_dump(mode="json"),
        "boundary_notice": BOUNDARY_NOTICE,
    }


@router.get(
    "/emissions/records",
    response_model=List[EmissionRecordRead],
    tags=["emissions"],
    summary="List persisted synthetic emission records with filtering and pagination",
)
def list_emission_records(
    mode: Optional[str] = Query(None, description="road | aviation | maritime"),
    pollutant: Optional[str] = Query(None, description="CO2 | NOx | PM | SOx | HC | CO"),
    reporting_period: Optional[str] = Query(None),
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    """Query persisted emission records safely with owner scoping and bounded pagination."""
    try:
        query = _apply_owner_scope(db.query(EmissionRecord), current_user)
        if mode:
            query = query.filter(
                func.lower(EmissionRecord.transport_mode) == mode.strip().lower()
            )
        if pollutant:
            query = query.filter(
                func.lower(EmissionRecord.pollutant) == pollutant.strip().lower()
            )
        if reporting_period:
            query = query.filter(
                EmissionRecord.reporting_period == reporting_period.strip()
            )
        rows = (
            query.order_by(EmissionRecord.created_at.desc())
            .offset(offset)
            .limit(limit)
            .all()
        )
        return rows
    except Exception as exc:
        logger.warning(
            "Failed to read emission records: %s",
            redact_sensitive_text(str(exc)),
        )
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Database unavailable for reading emission records.",
        )


@router.get(
    "/emissions/records/summary",
    response_model=Dict[str, Any],
    tags=["emissions"],
    summary="Deterministic modal and pollutant summary of persisted records",
)
def summarize_persisted_records(
    mode: Optional[str] = Query(None, description="road | aviation | maritime"),
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    """Aggregate persisted records without mixing GHG, local pollutants, or provenance."""
    try:
        query = _apply_owner_scope(db.query(EmissionRecord), current_user)
        if mode:
            query = query.filter(
                func.lower(EmissionRecord.transport_mode) == mode.strip().lower()
            )
        rows = query.order_by(EmissionRecord.created_at.desc()).limit(2000).all()
    except Exception as exc:
        logger.warning(
            "Failed to summarize emission records: %s",
            redact_sensitive_text(str(exc)),
        )
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Database unavailable for summarizing emission records.",
        )

    by_mode: Dict[str, Dict[str, Any]] = {}
    by_provenance: Dict[str, int] = defaultdict(int)
    pollutant_buckets: Dict[str, Dict[str, float]] = defaultdict(
        lambda: {"ghg_g": 0.0, "local_air_pollutant_g": 0.0}
    )

    for row in rows:
        m = str(row.transport_mode)
        p = str(row.pollutant)
        prov = str(row.provenance_class)
        val = float(row.emission_value or 0.0)
        by_provenance[prov] += 1

        bucket = by_mode.setdefault(
            m,
            {
                "transport_mode": m,
                "record_count": 0,
                "pollutants": {},
                "provenance_classes": set(),
            },
        )
        bucket["record_count"] += 1
        bucket["provenance_classes"].add(prov)
        bucket["pollutants"][p] = round(bucket["pollutants"].get(p, 0.0) + val, 4)

        if p in GHG_POLLUTANTS:
            pollutant_buckets[m]["ghg_g"] = round(
                pollutant_buckets[m]["ghg_g"] + val, 4
            )
        else:
            pollutant_buckets[m]["local_air_pollutant_g"] = round(
                pollutant_buckets[m]["local_air_pollutant_g"] + val, 4
            )

    mode_rows = []
    for m in sorted(by_mode):
        item = by_mode[m]
        mode_rows.append(
            {
                "transport_mode": m,
                "record_count": item["record_count"],
                "pollutants_g": item["pollutants"],
                "ghg_total_g": pollutant_buckets[m]["ghg_g"],
                "local_air_pollutant_total_g": pollutant_buckets[m][
                    "local_air_pollutant_g"
                ],
                "provenance_classes": sorted(item["provenance_classes"]),
            }
        )

    return {
        "total_records": len(rows),
        "by_mode": mode_rows,
        "by_provenance_class": dict(by_provenance),
        "boundary_notice": BOUNDARY_NOTICE,
    }


@router.post(
    "/emissions/synthetic/generate",
    response_model=Dict[str, Any],
    tags=["emissions"],
    summary="Generate synthetic prototype dataset",
)
def generate_synthetic(
    db: Session = Depends(get_db),
    current_user=Depends(require_role("analyst")),
):
    """Generate a synthetic prototype dataset and persist showcase records for the caller."""
    dataset = generate_synthetic_dataset()
    total = sum(len(v) for v in dataset.values())
    persisted_count = 0
    owner_uuid = parse_uuid_or_none(current_user.get("sub"))
    if owner_uuid is not None:
        try:
            persisted_count = seed_user_showcase_data(
                db,
                owner_uuid,
                str(current_user.get("username") or owner_uuid),
                only_if_empty=False,
            )
        except Exception as exc:
            db.rollback()
            logger.warning(
                "Synthetic showcase persistence skipped: %s",
                redact_sensitive_text(str(exc)),
            )
    return {
        "generated": True,
        "record_count": total,
        "persisted_count": persisted_count,
        "breakdown": {k: len(v) for k, v in dataset.items()},
        "data": dataset,
        "boundary_notice": (
            "All data is SYNTHETIC — simulated for prototype demonstration. "
            "No live government database access. No real citizen location histories."
        ),
    }


def _registry_fallback_factors(
    mode: Optional[str], pollutant: Optional[str]
) -> List[Dict[str, Any]]:
    factors: List[Dict[str, Any]] = []
    for key, pollutants in EmissionEngine.DEFAULT_FACTORS.items():
        parts = key.split("_", 2)
        t_mode = parts[0]
        if t_mode == "road":
            fuel_cat = parts[1] if len(parts) > 1 else "unknown"
            vehicle_cat = parts[2].replace("_", " ") if len(parts) > 2 else None
        else:
            fuel_cat = "jet_fuel" if t_mode == "aviation" else "marine_fuel"
            vehicle_cat = parts[1] if len(parts) > 1 else None

        if mode and t_mode != mode.lower():
            continue

        for pol, value in pollutants.items():
            if pollutant and pol.lower() != pollutant.lower():
                continue
            factors.append(
                {
                    "id": key,
                    "transport_mode": t_mode,
                    "vehicle_category": vehicle_cat,
                    "fuel_category": fuel_cat,
                    "pollutant": pol,
                    "value": value,
                    "unit": "g/km",
                    "methodology_version": EmissionEngine.METHODOLOGY_VERSION,
                    "emission_factor_version": EmissionEngine.METHODOLOGY_VERSION,
                    "source": "synthetic_prototype_registry",
                    "effective_from": "2026-01-01T00:00:00",
                    "effective_to": None,
                }
            )
    return factors


@router.get(
    "/emissions/factors",
    response_model=List[EmissionFactorRead],
    tags=["emissions"],
    summary="List emission factors (versioned registry)",
)
def list_emission_factors(
    mode: Optional[str] = Query(None, description="road | aviation | maritime"),
    pollutant: Optional[str] = Query(None, description="CO2 | NOx | PM | SOx | HC | CO"),
    limit: int = Query(100, ge=1, le=500),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    """List active DB-registered emission factors, falling back to prototype registry."""
    try:
        query = db.query(EmissionFactor).filter(EmissionFactor.is_active.is_(True))
        if mode:
            query = query.filter(
                func.lower(EmissionFactor.transport_mode) == mode.strip().lower()
            )
        if pollutant:
            query = query.filter(
                func.lower(EmissionFactor.pollutant) == pollutant.strip().lower()
            )
        db_rows = (
            query.order_by(
                EmissionFactor.transport_mode.asc(),
                EmissionFactor.pollutant.asc(),
            )
            .offset(offset)
            .limit(limit)
            .all()
        )
        if db_rows:
            return db_rows
    except Exception:
        # Clean fallback when DB is uninitialized in isolated unit checks
        pass

    fallback = _registry_fallback_factors(mode=mode, pollutant=pollutant)
    return fallback[offset : offset + limit]
