"""Supabase integration helper for Auth/Storage/PostgREST status and path hygiene."""

from pathlib import Path
import re
from typing import Optional

import httpx

from app.core.config import settings

OWNER_ID_RE = re.compile(r"^[0-9a-fA-F-]{8,64}$")
SAFE_FILENAME_RE = re.compile(r"^[A-Za-z0-9._-]{1,128}\.dta$")


class SupabaseIntegration:
    """Server-side helper validating Supabase configuration without exposing service secrets."""

    @staticmethod
    def status() -> str:
        has_url = bool(settings.SUPABASE_URL and settings.SUPABASE_URL.strip())
        has_pub = bool(
            settings.SUPABASE_PUBLISHABLE_KEY and settings.SUPABASE_PUBLISHABLE_KEY.strip()
        )
        has_sec = bool(settings.SUPABASE_SECRET_KEY and settings.SUPABASE_SECRET_KEY.strip())
        if has_url and (has_pub or has_sec):
            return "configured"
        if has_url or has_pub or has_sec:
            return "partial"
        return "unconfigured"

    @staticmethod
    def validate_storage_object_key(owner_id: str, filename: str) -> str:
        """Build an RLS-compatible object key scoped to `{owner_id}/{filename}.dta`."""
        clean_owner = (owner_id or "").strip()
        if not OWNER_ID_RE.match(clean_owner):
            raise ValueError("Invalid owner_id for Supabase storage scoping.")
        clean_name = Path((filename or "").strip()).name
        if (
            not clean_name
            or "/" in (filename or "")
            or "\\" in (filename or "")
            or ".." in clean_name
            or not SAFE_FILENAME_RE.match(clean_name)
        ):
            raise ValueError("Storage object filename must be a safe single-segment .dta name.")
        return f"{clean_owner}/{clean_name}"

    @staticmethod
    def probe_auth_health(timeout_seconds: float = 2.0) -> str:
        """Safely probe `/auth/v1/health` if Supabase URL is configured."""
        if not settings.SUPABASE_URL or not settings.SUPABASE_URL.strip():
            return "unconfigured"
        api_key: Optional[str] = settings.SUPABASE_PUBLISHABLE_KEY or settings.SUPABASE_SECRET_KEY
        headers = {"apikey": api_key} if api_key else {}
        url = f"{settings.SUPABASE_URL.rstrip('/')}/auth/v1/health"
        try:
            resp = httpx.get(url, headers=headers, timeout=timeout_seconds)
            return "healthy" if resp.status_code == 200 else "degraded"
        except Exception:
            return "unreachable"
