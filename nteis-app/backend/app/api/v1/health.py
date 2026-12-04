"""Health check API route."""

from fastapi import APIRouter, Response, status

from app.core.config import settings
from app.db.mongo import MongoMetadataClient
from app.db.session import check_database_health
from app.db.supabase_client import SupabaseIntegration
from app.schemas.emission import HealthResponse

router = APIRouter()


@router.get("/health", response_model=HealthResponse, tags=["health"])
async def health():
    return HealthResponse(
        status="ok",
        service="NTEIS API",
        version="0.1.0",
        prototype_mode=settings.PROTOTYPE_MODE,
        synthetic_data_only=settings.SYNTHETIC_DATA_ONLY,
        live_gov_db_access=settings.LIVE_GOV_DB_ACCESS,
        integrations={
            "database": "configured" if settings.DATABASE_URL else "unconfigured",
            "supabase": SupabaseIntegration.status(),
            "mongodb": MongoMetadataClient.status_summary(),
        },
    )


@router.get("/health/ready", response_model=HealthResponse, tags=["health"])
def readiness(response: Response):
    """Verify relational database connectivity without leaking connection strings."""
    db_state = check_database_health()
    if db_state != "connected":
        response.status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    return HealthResponse(
        status="ready" if db_state == "connected" else "degraded",
        service="NTEIS API",
        version="0.1.0",
        prototype_mode=settings.PROTOTYPE_MODE,
        synthetic_data_only=settings.SYNTHETIC_DATA_ONLY,
        live_gov_db_access=settings.LIVE_GOV_DB_ACCESS,
        integrations={
            "database": db_state,
            "supabase": SupabaseIntegration.status(),
            "mongodb": MongoMetadataClient.status_summary(),
        },
    )
