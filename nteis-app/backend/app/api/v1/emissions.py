"""Emission calculation and records API routes."""

from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query

from app.api.v1.auth import get_current_user, require_role
from app.schemas.emission import (
    EmissionCalculationRequest,
    EmissionFactorRead,
)
from app.services.emission_engine import EmissionEngine
from app.services.synthetic_data import generate_synthetic_dataset

router = APIRouter()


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
            result = EmissionEngine.calculate_road(
                vehicle_category=request.vehicle_category or "passenger car",
                fuel_category=request.fuel_category or "petrol",
                distance_km=request.distance_km,
                pollutant=request.pollutant,
            )
        elif request.transport_mode == "aviation":
            result = EmissionEngine.calculate_aviation(
                flight_distance_km=request.distance_km,
                is_international=request.is_international,
                pollutant=request.pollutant,
            )
        elif request.transport_mode == "maritime":
            result = EmissionEngine.calculate_maritime(
                voyage_distance_km=request.distance_km,
                is_international=request.is_international,
                pollutant=request.pollutant,
            )
        else:
            raise HTTPException(
                status_code=400,
                detail=f"Unknown transport_mode: {request.transport_mode}",
            )

        return {
            "calculation": {
                "emission_value": result.emission_value,
                "emission_unit": result.emission_unit,
                "provenance_class": result.provenance_class,
                "methodology_version": result.methodology_version,
                "notes": result.notes,
                "calculation_inputs": result.calculation_inputs,
            },
            "boundary_notice": (
                "Result is ESTIMATED, not MEASURED. "
                "Not conclusive evidence of legal violations. "
                "Synthetic prototype data only."
            ),
        }
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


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
