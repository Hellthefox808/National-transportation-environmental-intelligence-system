"""Scientific Environmental Indicator Registry API routes."""

from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.api.v1.auth import get_current_user
from app.schemas.emission import IndicatorDefinition
from app.services.indicator_registry import list_indicators

router = APIRouter()
VALID_DOMAINS = frozenset({"all", "road", "aviation", "maritime"})


@router.get(
    "/indicators",
    response_model=List[IndicatorDefinition],
    tags=["indicators"],
    summary="List versioned transportation environmental indicators and methodology rules",
)
def get_indicators(
    domain: Optional[str] = Query(None, description="all | road | aviation | maritime"),
    current_user=Depends(get_current_user),
):
    if domain and domain.strip().lower() not in VALID_DOMAINS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported domain '{domain}'. Choose from: all, road, aviation, maritime.",
        )
    return list_indicators(domain=domain)
