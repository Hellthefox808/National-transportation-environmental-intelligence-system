"""India 3D Geospatial API routes for NTEIS."""

from typing import Any, Dict, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.api.v1.auth import get_current_user
from app.services.india_geospatial import IndiaGeospatialService, STATE_REGIONS

router = APIRouter()

VALID_REGIONS = {r.lower() for r in STATE_REGIONS.values()} | {"all"}


@router.get(
    "/geospatial/india/states",
    response_model=Dict[str, Any],
    tags=["geospatial"],
    summary="India 36 States/UTs 3D GeoJSON with synthetic emission estimates",
)
async def get_india_states_geojson(
    mode: str = Query("all", description="all | road | aviation | maritime"),
    region: Optional[str] = Query(None, description="Optional macro-region filter"),
    current_user=Depends(get_current_user),
):
    if region and region.strip().lower() not in VALID_REGIONS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unknown region '{region}'.",
        )
    try:
        return IndiaGeospatialService.get_states_geojson(mode=mode, region=region)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))


@router.get(
    "/geospatial/india/network",
    response_model=Dict[str, Any],
    tags=["geospatial"],
    summary="India multimodal hubs and 3D corridors GeoJSON",
)
async def get_india_network_geojson(
    mode: str = Query("all", description="all | road | aviation | maritime"),
    current_user=Depends(get_current_user),
):
    try:
        return IndiaGeospatialService.get_network_geojson(mode=mode)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))


@router.get(
    "/geospatial/india/states/{state_name}",
    response_model=Dict[str, Any],
    tags=["geospatial"],
    summary="Drilldown synthetic telemetry for a specific Indian State/UT",
)
async def get_india_state_detail(
    state_name: str,
    current_user=Depends(get_current_user),
):
    try:
        return IndiaGeospatialService.get_state_detail(state_name)
    except KeyError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc))
