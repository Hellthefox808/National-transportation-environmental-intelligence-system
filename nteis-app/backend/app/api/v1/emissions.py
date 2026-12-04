"""Emission calculation and records API routes."""

from datetime import datetime, timezone
import logging
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.api.v1.auth import get_current_user, require_role
from app.core.security import redact_sensitive_text
from app.db.session import get_db
from app.models.emission import AuditLog, EmissionRecord
from app.schemas.emission import (
    EmissionCalculationRequest,
    EmissionFactorRead,
    EmissionRecordRead,
)
from app.services.emission_engine import CalculationResult, EmissionEngine
from app.services.synthetic_data import generate_synthetic_dataset

router = APIRouter()
logger = logging.getLogger("nteis.api.emissions")

BOUNDARY_NOTICE = (
    "Result is ESTIMATED, not MEASURED. "
    "Not conclusive evidence of legal violations. "
    "Synthetic prototype data only."
)


def _compute_deterministic(request: EmissionCalculationRequest) -> CalculationResult:
    if request.source_dataset != "synthetic":
        raise HTTPException(
            status_code=400,
            detail=(
                "Prototype only accepts source_dataset='synthetic'. "
                "Live government data access is not authorized."
            ),
        )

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

    Prototype boundary: source_dataset must be 'synthetic'.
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
    record_meta = dict(payload.metadata or {})
    record_meta["synthetic"] = True
    record_meta["inputs"] = result.calculation_inputs

    record = EmissionRecord(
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
        reporting_period=payload.reporting_period,
        calculation_timestamp=datetime.now(timezone.utc),
        source_dataset=payload.source_dataset,
        quality_validation_status="validated",
        extra_metadata=record_meta,
    )
    try:
        db.add(record)
        db.flush()
        audit = AuditLog(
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
    pollutant: Optional[str] = Query(None, description="CO2 | NOx | PM | SOx"),
    reporting_period: Optional[str] = Query(None),
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    """Query persisted emission records safely with bounded pagination."""
    try:
        query = db.query(EmissionRecord)
        if mode:
            query = query.filter(func.lower(EmissionRecord.transport_mode) == mode.strip().lower())
        if pollutant:
            query = query.filter(func.lower(EmissionRecord.pollutant) == pollutant.strip().lower())
        if reporting_period:
            query = query.filter(EmissionRecord.reporting_period == reporting_period.strip())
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


@router.post(
    "/emissions/synthetic/generate",
    response_model=Dict[str, Any],
    tags=["emissions"],
    summary="Generate synthetic prototype dataset",
)
async def generate_synthetic(
    current_user=Depends(require_role("analyst")),
):
    """Generate a complete synthetic prototype dataset."""
    dataset = generate_synthetic_dataset()
    total = sum(len(v) for v in dataset.values())
    return {
        "generated": True,
        "record_count": total,
        "breakdown": {k: len(v) for k, v in dataset.items()},
        "data": dataset,
        "boundary_notice": (
            "All data is SYNTHETIC — simulated for prototype demonstration. "
            "No live government database access. No real citizen location histories."
        ),
    }


@router.get(
    "/emissions/factors",
    response_model=List[EmissionFactorRead],
    tags=["emissions"],
    summary="List emission factors (versioned registry)",
)
async def list_emission_factors(
    mode: Optional[str] = Query(None, description="road | aviation | maritime"),
    pollutant: Optional[str] = Query(None, description="CO2 | NOx | PM | SOx"),
    limit: int = Query(100, ge=1, le=500),
    offset: int = Query(0, ge=0),
    current_user=Depends(get_current_user),
):
    """List registered emission factors with optional filtering and pagination."""
    factors = []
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
                    "source": "synthetic_prototype_registry",
                    "effective_from": "2026-01-01T00:00:00",
                    "effective_to": None,
                }
            )
    return factors[offset : offset + limit]
