"""Health check API route."""

from fastapi import APIRouter

from app.core.config import settings
from app.db.mongo import MongoMetadataClient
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
