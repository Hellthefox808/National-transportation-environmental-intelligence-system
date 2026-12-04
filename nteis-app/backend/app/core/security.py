"""Security utilities — authentication, tokens, password hashing."""

import base64
from datetime import datetime, timedelta, timezone
from functools import lru_cache
import hashlib
import re
from typing import Any, Dict, Optional, Union
import uuid

import bcrypt
import httpx
import jwt
from jwt import PyJWK
from jwt.exceptions import InvalidTokenError as JWTError

from app.core.config import settings

JWT_ISSUER = "nteis"
JWT_AUDIENCE = "nteis-api"
ALLOWED_APP_ROLES = frozenset({"administrator", "analyst", "auditor", "viewer"})


def _prehash_password(password: str) -> bytes:
    """SHA-256 + base64 pre-hash (44 bytes, no NUL) to avoid bcrypt 72-byte truncation."""
    digest = hashlib.sha256(password.encode("utf-8")).digest()
    return base64.b64encode(digest)


def verify_password(plain_password: str, hashed_password: str) -> bool:
    return bcrypt.checkpw(_prehash_password(plain_password), hashed_password.encode("utf-8"))


def get_password_hash(password: str) -> str:
    return bcrypt.hashpw(_prehash_password(password), bcrypt.gensalt()).decode("utf-8")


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
            options={"require": ["exp", "sub", "iat"]},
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
                options={"require": ["exp", "sub"]},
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
        header = jwt.get_unverified_header(token)
        kid = header.get("kid")
        keys = jwks.get("keys", []) if isinstance(jwks, dict) else []
        key_dict = (
            next((k for k in keys if k.get("kid") == kid), None)
            if kid
            else (keys[0] if len(keys) == 1 else None)
        )
        if key_dict is None:
            return None
        signing_jwk = PyJWK.from_dict(key_dict)
        payload = jwt.decode(
            token,
            signing_jwk,
            algorithms=["RS256", "ES256"],
            audience="authenticated",
            options={"require": ["exp", "sub"]},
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
