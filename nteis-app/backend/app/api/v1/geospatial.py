"""India 3D Geospatial API routes for NTEIS."""

from typing import Any, Dict, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.api.v1.auth import get_current_user
from app.db.session import get_db
from app.models.emission import SpatialCorridorAnchor
from app.services.india_geospatial import (
    BOUNDARY_NOTICE,
    IndiaGeospatialService,
    STATE_REGIONS,
    TRANSPORT_HUBS,
)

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
    "/geospatial/india/anchors",
    response_model=Dict[str, Any],
    tags=["geospatial"],
    summary="List PostGIS corridor anchors with prototype hub fallback",
)
def get_india_corridor_anchors(
    mode: str = Query("all", description="all | road | aviation | maritime"),
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    mode_norm = mode.strip().lower()
    if mode_norm not in IndiaGeospatialService.VALID_MODES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported mode '{mode}'.",
        )
    try:
        query = db.query(SpatialCorridorAnchor)
        if mode_norm != "all":
            query = query.filter(SpatialCorridorAnchor.transport_mode == mode_norm)
        rows = query.order_by(SpatialCorridorAnchor.anchor_code.asc()).limit(200).all()
        if rows:
            return {
                "source": "database",
                "anchors": [
                    {
                        "anchor_code": r.anchor_code,
                        "state_name": r.state_name,
                        "region": r.region,
                        "transport_mode": r.transport_mode,
                        "latitude": r.latitude,
                        "longitude": r.longitude,
                        "intensity_kt": r.intensity_kt,
                        "provenance_class": r.provenance_class,
                        "synthetic": r.synthetic,
                    }
                    for r in rows
                ],
                "boundary_notice": BOUNDARY_NOTICE,
            }
    except Exception:
        pass

    fallback = [
        {
            "anchor_code": h["id"],
            "state_name": h["state"],
            "region": STATE_REGIONS.get(h["state"], "India"),
            "transport_mode": h["mode"],
            "latitude": h["lat"],
            "longitude": h["lon"],
            "intensity_kt": h["intensity_kt"],
            "provenance_class": "ESTIMATED",
            "synthetic": True,
        }
        for h in TRANSPORT_HUBS
        if mode_norm == "all" or h["mode"] == mode_norm
    ]
    return {
        "source": "prototype_registry_fallback",
        "anchors": fallback,
        "boundary_notice": BOUNDARY_NOTICE,
    }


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
