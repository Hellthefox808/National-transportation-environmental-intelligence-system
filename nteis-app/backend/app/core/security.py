"""Security utilities — authentication, tokens, password hashing."""

import base64
from datetime import datetime, timedelta, timezone
import hashlib
import re
from threading import Lock
import time
from typing import Any, Dict, Optional, Tuple, Union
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

_JWKS_TTL_SECONDS = 300.0
_jwks_lock = Lock()
_jwks_cache: Dict[str, Tuple[float, Dict[str, Any]]] = {}


def _prehash_password(password: str) -> bytes:
    """SHA-256 + base64 pre-hash (44 bytes, no NUL) to avoid bcrypt 72-byte truncation."""
    digest = hashlib.sha256(password.encode("utf-8")).digest()
    return base64.b64encode(digest)


def verify_password(plain_password: str, hashed_password: str) -> bool:
    return bcrypt.checkpw(
        _prehash_password(plain_password), hashed_password.encode("utf-8")
    )


def get_password_hash(password: str) -> str:
    return bcrypt.hashpw(_prehash_password(password), bcrypt.gensalt()).decode("utf-8")


def parse_uuid_or_none(value: Any) -> Optional[uuid.UUID]:
    """Parse a valid UUID string/object safely; return None for non-UUID subjects."""
    if value is None:
        return None
    if isinstance(value, uuid.UUID):
        return value
    try:
        return uuid.UUID(str(value).strip())
    except (ValueError, TypeError, AttributeError):
        return None


def create_access_token(
    subject: Union[str, Any],
    expires_delta: Optional[timedelta] = None,
    role: Optional[str] = None,
    username: Optional[str] = None,
    provider: Optional[str] = None,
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
    if username:
        to_encode["username"] = username
    if provider:
        to_encode["provider"] = provider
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


def create_quick_refresh_token(
    subject: Union[str, Any],
    role: str,
    username: str,
    expires_delta: timedelta = timedelta(days=7),
) -> str:
    now = datetime.now(timezone.utc)
    to_encode: Dict[str, Any] = {
        "exp": now + expires_delta,
        "iat": now,
        "jti": str(uuid.uuid4()),
        "iss": JWT_ISSUER,
        "aud": JWT_AUDIENCE,
        "type": "quick_refresh",
        "provider": "quick_email",
        "sub": str(subject),
        "role": role,
        "username": username,
    }
    return jwt.encode(to_encode, settings.SECRET_KEY, algorithm="HS256")


def decode_quick_refresh_token(token: str) -> Optional[Dict[str, Any]]:
    try:
        payload = jwt.decode(
            token,
            settings.SECRET_KEY,
            algorithms=["HS256"],
            issuer=JWT_ISSUER,
            audience=JWT_AUDIENCE,
            options={"require": ["exp", "sub", "iat"]},
        )
        if payload.get("type") != "quick_refresh":
            return None
        return payload
    except JWTError:
        return None


def _fetch_jwks(jwks_url: str, force_refresh: bool = False) -> Dict[str, Any]:
    """Fetch JWKS with bounded TTL caching and key-rotation refresh support."""
    now = time.monotonic()
    with _jwks_lock:
        if not force_refresh and jwks_url in _jwks_cache:
            cached_at, cached_data = _jwks_cache[jwks_url]
            if (now - cached_at) < _JWKS_TTL_SECONDS:
                return cached_data

    resp = httpx.get(jwks_url, timeout=3.0)
    resp.raise_for_status()
    data = resp.json()

    with _jwks_lock:
        if len(_jwks_cache) >= 8 and jwks_url not in _jwks_cache:
            _jwks_cache.clear()
        _jwks_cache[jwks_url] = (now, data)
    return data


def resolve_external_role(claims: Dict[str, Any]) -> str:
    """Resolve role exclusively from server-managed app_metadata (never user_metadata)."""
    app_meta = claims.get("app_metadata")
    if isinstance(app_meta, dict):
        candidate = str(app_meta.get("role", "")).strip().lower()
        if candidate in ALLOWED_APP_ROLES:
            return candidate
    return "viewer"


def _select_jwk(keys: Any, kid: Optional[str]) -> Optional[Dict[str, Any]]:
    if not isinstance(keys, list) or not keys:
        return None
    if kid:
        return next((k for k in keys if isinstance(k, dict) and k.get("kid") == kid), None)
    return keys[0] if len(keys) == 1 and isinstance(keys[0], dict) else None


def decode_external_token(token: str) -> Optional[Dict[str, Any]]:
    """Verify external Supabase / OIDC JWT when SUPABASE_JWT_SECRET or AUTH_JWKS_URL is set."""
    try:
        header = jwt.get_unverified_header(token)
    except Exception:
        return None

    alg = str(header.get("alg") or "").upper()
    jwks_url = settings.AUTH_JWKS_URL
    if not jwks_url and settings.SUPABASE_URL:
        jwks_url = f"{settings.SUPABASE_URL.rstrip('/')}/auth/v1/.well-known/jwks.json"

    if alg == "HS256" and settings.SUPABASE_JWT_SECRET:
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

    if alg not in {"RS256", "ES256"} or not jwks_url:
        return None
    try:
        kid = header.get("kid")
        jwks = _fetch_jwks(jwks_url)
        key_dict = _select_jwk(jwks.get("keys", []) if isinstance(jwks, dict) else [], kid)
        if key_dict is None and kid:
            jwks = _fetch_jwks(jwks_url, force_refresh=True)
            key_dict = _select_jwk(
                jwks.get("keys", []) if isinstance(jwks, dict) else [], kid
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
