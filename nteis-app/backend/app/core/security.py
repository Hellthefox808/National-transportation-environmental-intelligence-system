"""Security utilities — authentication, tokens, password hashing."""

from datetime import datetime, timedelta, timezone
from functools import lru_cache
import re
from typing import Any, Dict, Optional, Union
import uuid

import httpx
from jose import JWTError, jwt
from passlib.context import CryptContext

from app.core.config import settings

pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")

JWT_ISSUER = "nteis"
JWT_AUDIENCE = "nteis-api"
ALLOWED_APP_ROLES = frozenset({"administrator", "analyst", "auditor", "viewer"})


def verify_password(plain_password: str, hashed_password: str) -> bool:
    return pwd_context.verify(plain_password, hashed_password)


def get_password_hash(password: str) -> str:
    return pwd_context.hash(password)


def create_access_token(
    subject: Union[str, Any],
    expires_delta: Optional[timedelta] = None,
    role: Optional[str] = None,
) -> str:
    now = datetime.now(timezone.utc)
    if expires_delta is not None:
        expire = now + expires_delta
    else:
        expire = now + timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)

    to_encode: Dict[str, Any] = {
        "exp": expire,
        "iat": now,
        "jti": str(uuid.uuid4()),
        "iss": JWT_ISSUER,
        "aud": JWT_AUDIENCE,
        "type": "access",
        "sub": str(subject),
    }
    if role:
        to_encode["role"] = role
    return jwt.encode(to_encode, settings.SECRET_KEY, algorithm="HS256")


def decode_token(token: str) -> Optional[Dict[str, Any]]:
    try:
        payload = jwt.decode(
            token,
            settings.SECRET_KEY,
            algorithms=["HS256"],
            issuer=JWT_ISSUER,
            audience=JWT_AUDIENCE,
            options={
                "require_exp": True,
                "require_sub": True,
                "require_iat": True,
            },
        )
        if payload.get("type") != "access":
            return None
        return payload
    except JWTError:
        return None


@lru_cache(maxsize=4)
def _fetch_jwks(jwks_url: str) -> Dict[str, Any]:
    resp = httpx.get(jwks_url, timeout=3.0)
    resp.raise_for_status()
    return resp.json()


def resolve_external_role(claims: Dict[str, Any]) -> str:
    """Resolve role exclusively from server-managed app_metadata (never user_metadata)."""
    app_meta = claims.get("app_metadata")
    if isinstance(app_meta, dict):
        candidate = str(app_meta.get("role", "")).strip().lower()
        if candidate in ALLOWED_APP_ROLES:
            return candidate
    return "viewer"


def decode_external_token(token: str) -> Optional[Dict[str, Any]]:
    """Verify external Supabase / OIDC JWT when SUPABASE_JWT_SECRET or AUTH_JWKS_URL is set."""
    if settings.SUPABASE_JWT_SECRET:
        try:
            payload = jwt.decode(
                token,
                settings.SUPABASE_JWT_SECRET,
                algorithms=["HS256"],
                audience="authenticated",
                options={"require_exp": True, "require_sub": True},
            )
            return {
                "username": str(payload.get("email") or payload.get("sub")),
                "sub": str(payload.get("sub")),
                "role": resolve_external_role(payload),
                "provider": "external_jwt",
            }
        except JWTError:
            return None

    jwks_url = settings.AUTH_JWKS_URL
    if not jwks_url and settings.SUPABASE_URL:
        jwks_url = f"{settings.SUPABASE_URL.rstrip('/')}/auth/v1/.well-known/jwks.json"
    if not jwks_url:
        return None
    try:
        jwks = _fetch_jwks(jwks_url)
        payload = jwt.decode(
            token,
            jwks,
            algorithms=["RS256", "ES256"],
            audience="authenticated",
            options={"require_exp": True, "require_sub": True},
        )
        return {
            "username": str(payload.get("email") or payload.get("sub")),
            "sub": str(payload.get("sub")),
            "role": resolve_external_role(payload),
            "provider": "jwks",
        }
    except Exception:
        return None


_URI_CREDENTIAL_RE = re.compile(r"([a-zA-Z][a-zA-Z0-9+.-]*://[^:\s/@]+:)([^@\s/]+)(@)")
_BEARER_TOKEN_RE = re.compile(r"(Bearer\s+)[A-Za-z0-9._-]+", re.IGNORECASE)
_SECRET_PREFIX_RE = re.compile(r"\b(sbp_|sb_secret_|ghp_|AKIA)[A-Za-z0-9_-]{8,}\b")


def redact_sensitive_text(value: str) -> str:
    """Redact URI passwords, Bearer tokens, and API key prefixes before logging."""
    if not value:
        return value
    masked = _URI_CREDENTIAL_RE.sub(r"\1[REDACTED]\3", value)
    masked = _BEARER_TOKEN_RE.sub(r"\1[REDACTED]", masked)
    return _SECRET_PREFIX_RE.sub(r"\1[REDACTED]", masked)
