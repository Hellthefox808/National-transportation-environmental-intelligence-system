"""Authentication API routes — Local DB, Prototype OAuth2, and Supabase Auth JWKS."""

from collections import defaultdict, deque
from datetime import timedelta
import logging
import re
from threading import Lock
import time
from typing import Any, Dict, Optional
from urllib.parse import quote, urlparse
import uuid

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from fastapi.security import OAuth2PasswordBearer, OAuth2PasswordRequestForm
import httpx
from sqlalchemy import func, or_
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import (
    ALLOWED_APP_ROLES,
    create_access_token,
    create_quick_refresh_token,
    decode_external_token,
    decode_quick_refresh_token,
    decode_token,
    get_password_hash,
    parse_uuid_or_none,
    redact_sensitive_text,
    resolve_external_role,
    verify_password,
)
from app.db.bootstrap import PROTO_ADMIN_ID, PROTO_ANALYST_ID, ensure_sqlite_tables
from app.db.session import get_db
from app.models.emission import AuditLog, LocalAuthUser, UserProfile
from app.services.synthetic_data import seed_user_showcase_data
from app.schemas.emission import (
    AuthProvidersResponse,
    PasswordRecoverRequest,
    PasswordUpdateRequest,
    QuickEmailLoginRequest,
    ResendConfirmationRequest,
    SignupRequest,
    SignupResponse,
    SupabaseLoginRequest,
    Token,
    VerifyOtpRequest,
)

router = APIRouter()
logger = logging.getLogger("nteis.api.auth")

_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
_USERNAME_RE = re.compile(r"^[A-Za-z0-9_.-]{3,50}$")

# Prototype-only in-memory users (active only when PROTOTYPE_MODE=true and non-prod)
USERS_DB = {
    "admin": {
        "id": str(PROTO_ADMIN_ID),
        "username": "admin",
        "email": "admin@nteis.local",
        "hashed_password": get_password_hash("admin_dev_change_me"),
        "role": "administrator",
    },
    "analyst": {
        "id": str(PROTO_ANALYST_ID),
        "username": "analyst",
        "email": "analyst@nteis.local",
        "hashed_password": get_password_hash("analyst_dev_change_me"),
        "role": "analyst",
    },
}

# Precomputed dummy hash to prevent username-enumeration timing side-channels
_DUMMY_HASH = get_password_hash("nteis-timing-padding-secret")

_rate_lock = Lock()
_auth_attempts: dict[str, deque[float]] = defaultdict(deque)
_MAX_TRACKED_IPS = 10_000

oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/v1/auth/token")


def _prune_stale_rate_buckets(now: float, window: float) -> None:
    """Evict expired IP buckets so _auth_attempts memory stays bounded."""
    stale_ips = [
        ip for ip, q in _auth_attempts.items() if not q or (now - q[-1]) > window
    ]
    for ip in stale_ips:
        del _auth_attempts[ip]
    if len(_auth_attempts) >= _MAX_TRACKED_IPS:
        overflow = len(_auth_attempts) - _MAX_TRACKED_IPS + 1
        for ip in list(_auth_attempts.keys())[:overflow]:
            del _auth_attempts[ip]


def _check_auth_rate_limit(client_ip: str) -> None:
    now = time.monotonic()
    window = 60.0
    limit = settings.AUTH_RATE_LIMIT_PER_MIN
    with _rate_lock:
        if len(_auth_attempts) >= _MAX_TRACKED_IPS:
            _prune_stale_rate_buckets(now, window)
        bucket = _auth_attempts[client_ip]
        while bucket and (now - bucket[0]) > window:
            bucket.popleft()
        if len(bucket) >= limit:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Too many authentication attempts. Please retry shortly.",
            )
        bucket.append(now)


def _supabase_ready() -> bool:
    return bool(
        settings.SUPABASE_URL
        and settings.SUPABASE_URL.strip()
        and settings.SUPABASE_PUBLISHABLE_KEY
        and settings.SUPABASE_PUBLISHABLE_KEY.strip()
    )


def _quick_email_enabled() -> bool:
    return bool(
        settings.QUICK_EMAIL_LOGIN
        and settings.PROTOTYPE_MODE
        and not settings.is_production
    )


def _validate_password_strength(password: str) -> None:
    has_lower = any(c.islower() for c in password)
    has_upper = any(c.isupper() for c in password)
    has_digit = any(c.isdigit() for c in password)
    if len(password) < 12 or not (has_lower and has_upper and has_digit):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                "Password must be at least 12 characters and include lowercase, "
                "uppercase, and numeric characters."
            ),
        )


def _upsert_user_profile(
    db: Session,
    *,
    user_id: uuid.UUID,
    email: str,
    username: Optional[str],
    full_name: Optional[str],
    role: str,
    auth_provider: str,
) -> None:
    try:
        ensure_sqlite_tables()
        safe_role = role if role in ALLOWED_APP_ROLES else "viewer"
        existing = db.query(UserProfile).filter(UserProfile.id == user_id).first()
        if existing is None:
            existing = db.query(UserProfile).filter(UserProfile.email == email).first()
        if existing is None:
            db.add(
                UserProfile(
                    id=user_id,
                    email=email,
                    username=username,
                    full_name=full_name,
                    role=safe_role,
                    auth_provider=auth_provider,
                    is_active=True,
                )
            )
        else:
            setattr(existing, "email", email)
            if full_name:
                setattr(existing, "full_name", full_name)
            setattr(existing, "role", safe_role)
        db.commit()
    except Exception as exc:
        db.rollback()
        logger.warning(
            "UserProfile DB sync skipped: %s", redact_sensitive_text(str(exc))
        )


def _resolve_profile_claims(db: Session, verified: Dict[str, Any]) -> Dict[str, Any]:
    """Merge active UserProfile DB username/role claims and reject deactivated accounts."""
    sub_uuid = parse_uuid_or_none(verified.get("sub"))
    if sub_uuid is None:
        return verified
    try:
        profile = db.query(UserProfile).filter(UserProfile.id == sub_uuid).first()
    except Exception:
        return verified
    if profile is None:
        return verified
    if profile.is_active is False:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User account is inactive.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    db_role = str(profile.role or "").strip().lower()
    base_role = str(verified.get("role") or "viewer").strip().lower()
    resolved_role = (
        db_role
        if base_role == "viewer" and db_role in ALLOWED_APP_ROLES
        else base_role
    )
    uname = str(profile.username or "").strip()
    resolved_username = uname if uname else str(verified.get("username") or "")
    return {
        **verified,
        "username": resolved_username,
        "role": resolved_role,
    }


def _find_local_db_user(db: Session, identifier: str) -> Optional[LocalAuthUser]:
    try:
        ident = identifier.strip().lower()
        return (
            db.query(LocalAuthUser)
            .filter(
                or_(
                    func.lower(LocalAuthUser.username) == ident,
                    func.lower(LocalAuthUser.email) == ident,
                )
            )
            .first()
        )
    except Exception:
        return None


def _is_secure_request(request: Request) -> bool:
    proto = (request.headers.get("x-forwarded-proto") or request.url.scheme or "").lower()
    return proto == "https"


def _set_refresh_cookie(response: Response, request: Request, refresh_token: Optional[str]) -> None:
    if not refresh_token:
        return
    response.set_cookie(
        key="nteis_refresh",
        value=refresh_token,
        max_age=60 * 60 * 24 * 7,
        httponly=True,
        secure=_is_secure_request(request),
        samesite="lax",
        path="/api/v1/auth",
    )


def _clear_refresh_cookie(response: Response, request: Request) -> None:
    response.delete_cookie(
        key="nteis_refresh",
        path="/api/v1/auth",
        secure=_is_secure_request(request),
        httponly=True,
        samesite="lax",
    )


def _record_auth_audit(
    db: Session,
    *,
    action: str,
    actor_user_id: Optional[uuid.UUID],
    actor_id: str,
    resource_id: Optional[str],
    details: Dict[str, Any],
    client_ip: Optional[str],
) -> None:
    try:
        ensure_sqlite_tables()
        db.add(
            AuditLog(
                actor_user_id=actor_user_id,
                actor_id=actor_id[:100] if actor_id else None,
                action=action,
                resource_type="user_profile",
                resource_id=resource_id[:100] if resource_id else None,
                details=details,
                ip_address=client_ip,
            )
        )
        db.commit()
    except Exception:
        db.rollback()


def _supabase_auth_headers() -> Dict[str, str]:
    assert settings.SUPABASE_PUBLISHABLE_KEY is not None
    return {
        "apikey": settings.SUPABASE_PUBLISHABLE_KEY.strip(),
        "Content-Type": "application/json",
    }


def _authenticate_with_supabase(
    email: str,
    password: str,
    db: Session,
    client_ip: Optional[str],
    request: Optional[Request] = None,
    response: Optional[Response] = None,
) -> Dict[str, Any]:
    if not _supabase_ready():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Supabase Auth is not configured on this backend.",
        )
    assert settings.SUPABASE_URL is not None
    url = f"{settings.SUPABASE_URL.rstrip('/')}/auth/v1/token?grant_type=password"
    try:
        resp = httpx.post(
            url,
            headers=_supabase_auth_headers(),
            json={"email": email.strip().lower(), "password": password},
            timeout=8.0,
        )
    except httpx.RequestError as exc:
        logger.warning("Supabase login request failed: %s", redact_sensitive_text(str(exc)))
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Supabase Auth service unreachable from backend.",
        )

    is_json = resp.headers.get("content-type", "").startswith("application/json")
    body = resp.json() if is_json else {}
    if resp.status_code != 200:
        if resp.status_code >= 500:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Supabase Auth service is temporarily unavailable.",
            )
        err_code = str(body.get("error_code") or "")
        msg = str(body.get("error_description") or body.get("msg") or "Invalid credentials")
        if err_code == "email_not_confirmed" or "confirm" in msg.lower():
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Please confirm your email address before signing in.",
            )
        if resp.status_code == 429 or "rate_limit" in err_code:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Too many sign-in attempts. Please wait a moment and try again.",
            )
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect email or password.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    access_token = body.get("access_token")
    if not access_token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Supabase Auth did not return an access token.",
        )

    verified = decode_external_token(access_token)
    if verified is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Failed to verify Supabase token via JWKS.",
        )

    user_obj = body.get("user") or {}
    sub_uuid = parse_uuid_or_none(verified.get("sub"))
    if sub_uuid is not None:
        user_meta = user_obj.get("user_metadata") or {}
        _upsert_user_profile(
            db,
            user_id=sub_uuid,
            email=str(user_obj.get("email") or email.strip().lower()),
            username=user_meta.get("username"),
            full_name=user_meta.get("full_name"),
            role=verified["role"],
            auth_provider="supabase",
        )
    resolved_user = _resolve_profile_claims(db, verified)
    _record_auth_audit(
        db,
        action="auth.supabase_login",
        actor_user_id=sub_uuid,
        actor_id=resolved_user["username"],
        resource_id=str(resolved_user.get("sub")),
        details={"role": resolved_user["role"], "provider": resolved_user.get("provider")},
        client_ip=client_ip,
    )
    if response is not None and request is not None:
        _set_refresh_cookie(response, request, body.get("refresh_token"))

    return {
        "access_token": access_token,
        "token_type": "bearer",
        "expires_in": body.get("expires_in"),
        "auth_provider": "supabase",
        "user": resolved_user,
    }


def get_current_user(token: str = Depends(oauth2_scheme)):
    payload = decode_token(token)
    if payload is not None:
        sub_val = str(payload.get("sub") or "")
        uname_claim = payload.get("username")
        role_claim = str(payload.get("role") or "viewer").lower()
        if settings.PROTOTYPE_MODE and not settings.is_production:
            if sub_val in USERS_DB:
                user = USERS_DB[sub_val]
                return {
                    "id": user["id"],
                    "sub": user["id"],
                    "username": user["username"],
                    "role": user["role"],
                    "provider": "prototype",
                }
            for user in USERS_DB.values():
                if sub_val == user["id"]:
                    return {
                        "id": user["id"],
                        "sub": user["id"],
                        "username": user["username"],
                        "role": user["role"],
                        "provider": "prototype",
                    }
            if parse_uuid_or_none(sub_val) is not None and role_claim in ALLOWED_APP_ROLES:
                tok_provider = str(payload.get("provider") or "local_db")
                if tok_provider == "quick_email" and not _quick_email_enabled():
                    raise HTTPException(
                        status_code=status.HTTP_401_UNAUTHORIZED,
                        detail="Quick email login has been disabled.",
                        headers={"WWW-Authenticate": "Bearer"},
                    )
                return {
                    "id": sub_val,
                    "sub": sub_val,
                    "username": str(uname_claim or sub_val),
                    "role": role_claim,
                    "provider": tok_provider,
                }

    external = decode_external_token(token)
    if external is not None:
        return external

    raise HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Invalid authentication credentials or provider disabled",
        headers={"WWW-Authenticate": "Bearer"},
    )


def require_role(required_role: str):
    def role_checker(current_user=Depends(get_current_user)):
        if (
            current_user["role"] != required_role
            and current_user["role"] != "administrator"
        ):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Insufficient permissions",
            )
        return current_user

    return role_checker


def _resolve_safe_callback_url(request: Request, candidate: Optional[str]) -> Optional[str]:
    """Validate redirect URL strictly to prevent open redirects outside allowed app origins."""
    allowed_origins = set(settings.CORS_ORIGINS)
    req_origin = f"{request.url.scheme}://{request.url.netloc}".rstrip("/")
    allowed_origins.add(req_origin)
    origin_hdr = (request.headers.get("origin") or "").strip().rstrip("/")
    if origin_hdr:
        parsed_hdr = urlparse(origin_hdr)
        if parsed_hdr.scheme in {"http", "https"} and (
            origin_hdr in allowed_origins
            or (parsed_hdr.hostname or "").endswith(".vercel.app")
            or parsed_hdr.hostname in {"localhost", "127.0.0.1"}
        ):
            allowed_origins.add(origin_hdr)

    target = (candidate or "").strip()
    if not target:
        base = origin_hdr if origin_hdr in allowed_origins else req_origin
        return f"{base}/auth/callback"

    parsed = urlparse(target)
    target_origin = f"{parsed.scheme}://{parsed.netloc}".rstrip("/")
    if parsed.scheme in {"http", "https"} and (
        target_origin in allowed_origins
        or (parsed.hostname or "").endswith(".vercel.app")
        or parsed.hostname in {"localhost", "127.0.0.1"}
    ):
        return target
    return f"{req_origin}/auth/callback"


@router.get("/auth/providers", response_model=AuthProvidersResponse, tags=["auth"])
async def get_auth_providers():
    """Return safe, secret-free authentication provider status for login/signup UI."""
    proto_active = bool(settings.PROTOTYPE_MODE and not settings.is_production)
    return {
        "prototype_mode": proto_active,
        "supabase_configured": _supabase_ready(),
        "supabase_url": settings.SUPABASE_URL.rstrip("/") if settings.SUPABASE_URL else None,
        "local_signup_enabled": proto_active,
        "quick_email_login": _quick_email_enabled(),
        "password_policy": {
            "min_length": 12,
            "requires_upper_lower_digit": True,
        },
    }


@router.post("/auth/quick-email", tags=["auth"])
def quick_email_login(
    payload: QuickEmailLoginRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
):
    """Temporary prototype login allowing any valid email address without verification."""
    client_ip = request.client.host if request.client else "unknown"
    _check_auth_rate_limit(client_ip)

    if not _quick_email_enabled():
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Quick email login is disabled.",
        )

    email = payload.email.strip().lower()
    if not _EMAIL_RE.match(email):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Valid email address is required.",
        )

    ensure_sqlite_tables()
    deterministic_id = uuid.uuid5(uuid.NAMESPACE_DNS, f"nteis-quick-email:{email}")
    existing_profile = None
    try:
        existing_profile = (
            db.query(UserProfile)
            .filter(func.lower(UserProfile.email) == email)
            .first()
        )
    except Exception:
        existing_profile = None

    if existing_profile is not None and existing_profile.is_active is False:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User account is inactive.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    resolved_uid: uuid.UUID = (
        parse_uuid_or_none(existing_profile.id) if existing_profile is not None else None
    ) or deterministic_id
    existing_role = (
        str(existing_profile.role or "").strip().lower()
        if existing_profile is not None
        else ""
    )
    resolved_role = (
        existing_role
        if existing_role in ALLOWED_APP_ROLES and existing_role != "viewer"
        else "analyst"
    )
    resolved_username = (
        str(existing_profile.username).strip()
        if existing_profile is not None and existing_profile.username
        else email
    )

    if existing_profile is None:
        _upsert_user_profile(
            db,
            user_id=deterministic_id,
            email=email,
            username=None,
            full_name=None,
            role=resolved_role,
            auth_provider="quick_email",
        )

    ttl_minutes = max(settings.ACCESS_TOKEN_EXPIRE_MINUTES, 240)
    access_token = create_access_token(
        subject=str(resolved_uid),
        expires_delta=timedelta(minutes=ttl_minutes),
        role=resolved_role,
        username=resolved_username,
        provider="quick_email",
    )
    refresh_token = create_quick_refresh_token(
        subject=str(resolved_uid),
        role=resolved_role,
        username=resolved_username,
    )
    _set_refresh_cookie(response, request, refresh_token)
    _record_auth_audit(
        db,
        action="auth.quick_email_login",
        actor_user_id=resolved_uid,
        actor_id=resolved_username,
        resource_id=str(resolved_uid),
        details={"role": resolved_role, "provider": "quick_email"},
        client_ip=client_ip,
    )
    try:
        seed_user_showcase_data(
            db, resolved_uid, resolved_username, only_if_empty=True
        )
    except Exception as exc:
        db.rollback()
        logger.warning(
            "Quick-email showcase seeding skipped: %s",
            redact_sensitive_text(str(exc)),
        )
    return {
        "access_token": access_token,
        "token_type": "bearer",
        "expires_in": ttl_minutes * 60,
        "auth_provider": "quick_email",
        "user": {
            "id": str(resolved_uid),
            "sub": str(resolved_uid),
            "username": resolved_username,
            "email": email,
            "role": resolved_role,
            "provider": "quick_email",
        },
    }


@router.post(
    "/auth/signup",
    response_model=SignupResponse,
    status_code=status.HTTP_201_CREATED,
    tags=["auth"],
)
def signup(
    payload: SignupRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
):
    """Register a user via Supabase Auth (with JWKS sync) or local SQLite/PG prototype DB."""
    client_ip = request.client.host if request.client else "unknown"
    _check_auth_rate_limit(client_ip)

    email = payload.email.strip().lower()
    if not _EMAIL_RE.match(email):
        raise HTTPException(status_code=400, detail="Valid email address is required.")
    _validate_password_strength(payload.password)

    username = payload.username.strip() if payload.username else None
    if username and not _USERNAME_RE.match(username):
        raise HTTPException(
            status_code=400,
            detail="Username must be 3-50 characters using letters, digits, ., _, or -.",
        )

    provider = payload.provider.strip().lower()
    if provider not in {"auto", "supabase", "local"}:
        raise HTTPException(
            status_code=400, detail="provider must be auto, supabase, or local."
        )

    proto_active = bool(settings.PROTOTYPE_MODE and not settings.is_production)
    use_supabase = provider == "supabase" or (provider == "auto" and _supabase_ready())

    if use_supabase:
        if not _supabase_ready():
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Supabase Auth is not configured on the backend.",
            )
        assert settings.SUPABASE_URL is not None
        callback_url = _resolve_safe_callback_url(request, payload.redirect_to)
        signup_url = f"{settings.SUPABASE_URL.rstrip('/')}/auth/v1/signup"
        if callback_url:
            signup_url = f"{signup_url}?redirect_to={quote(callback_url, safe='')}"
        meta: Dict[str, Any] = {}
        if payload.full_name:
            meta["full_name"] = payload.full_name.strip()
        if username:
            meta["username"] = username
        try:
            resp = httpx.post(
                signup_url,
                headers=_supabase_auth_headers(),
                json={"email": email, "password": payload.password, "data": meta},
                timeout=8.0,
            )
            body = (
                resp.json()
                if resp.headers.get("content-type", "").startswith("application/json")
                else {}
            )
            if resp.status_code not in {200, 201}:
                err_code = str(body.get("error_code") or "")
                detail = str(
                    body.get("msg")
                    or body.get("error_description")
                    or body.get("message")
                    or "Supabase signup rejected."
                )
                if resp.status_code == 429 or "rate_limit" in err_code:
                    raise HTTPException(
                        status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                        detail=(
                            "Email rate limit reached on Supabase Auth (~2 emails/hour free tier). "
                            "Wait a few minutes or disable Confirm email in Supabase Auth."
                        ),
                    )
                code = (
                    status.HTTP_409_CONFLICT
                    if "already" in detail.lower()
                    else status.HTTP_400_BAD_REQUEST
                )
                raise HTTPException(status_code=code, detail=detail)

            raw_user = body.get("user")
            supa_user = (
                raw_user
                if isinstance(raw_user, dict)
                else (body if isinstance(body, dict) else {})
            )
            supa_id = parse_uuid_or_none(supa_user.get("id"))
            role = resolve_external_role(supa_user)
            access_token = body.get("access_token")
            if access_token:
                verified = decode_external_token(access_token)
                if verified is not None:
                    role = verified["role"]

            if supa_id is not None:
                _upsert_user_profile(
                    db,
                    user_id=supa_id,
                    email=email,
                    username=username,
                    full_name=payload.full_name.strip() if payload.full_name else None,
                    role=role,
                    auth_provider="supabase",
                )
            _record_auth_audit(
                db,
                action="auth.supabase_signup",
                actor_user_id=supa_id,
                actor_id=username or email,
                resource_id=str(supa_id) if supa_id else None,
                details={"role": role, "requires_confirmation": not bool(access_token)},
                client_ip=client_ip,
            )
            identities = supa_user.get("identities")
            empty_identities = isinstance(identities, list) and len(identities) == 0
            msg = (
                "Account created in Supabase Auth."
                if access_token
                else (
                    "This email already has a pending or registered account — re-submitting "
                    "Create Account does NOT overwrite your original password. Confirm using "
                    "the newest email link and sign in with your original password, or use "
                    "Forgot password?."
                    if empty_identities
                    else (
                        "Account created in Supabase Auth. Check your newest confirmation "
                        "email before login."
                    )
                )
            )
            if access_token:
                _set_refresh_cookie(response, request, body.get("refresh_token"))
            return {
                "access_token": access_token,
                "token_type": "bearer",
                "requires_email_confirmation": not bool(access_token),
                "already_registered": empty_identities,
                "auth_provider": "supabase",
                "user": {
                    "id": str(supa_id) if supa_id else supa_user.get("id"),
                    "email": email,
                    "username": username or email,
                    "full_name": payload.full_name,
                    "role": role,
                },
                "message": msg,
            }
        except httpx.RequestError as exc:
            logger.warning(
                "Supabase signup network error: %s", redact_sensitive_text(str(exc))
            )
            if provider == "supabase" or not proto_active:
                raise HTTPException(
                    status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                    detail=(
                        "Supabase Auth is unreachable right now. Check network access "
                        "or select Local DB mode for offline prototype registration."
                    ),
                )

    if not proto_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Local signup is disabled outside prototype mode. Use Supabase Auth.",
        )

    ensure_sqlite_tables()
    derived_username = (username or email.split("@", 1)[0]).strip()
    if not _USERNAME_RE.match(derived_username):
        derived_username = re.sub(r"[^A-Za-z0-9_.-]+", "_", derived_username)[:40] or "user"

    if derived_username.lower() in USERS_DB or _find_local_db_user(db, derived_username):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Username is already registered.",
        )
    if _find_local_db_user(db, email):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Email is already registered.",
        )

    user_id = uuid.uuid4()
    new_user = LocalAuthUser(
        id=user_id,
        username=derived_username,
        email=email,
        full_name=payload.full_name.strip() if payload.full_name else None,
        hashed_password=get_password_hash(payload.password),
        role="viewer",
        is_active=True,
    )
    profile = UserProfile(
        id=user_id,
        email=email,
        username=derived_username,
        full_name=new_user.full_name,
        role="viewer",
        auth_provider="local",
        is_active=True,
    )
    try:
        db.add(new_user)
        db.add(profile)
        db.add(
            AuditLog(
                actor_id=derived_username,
                action="auth.local_signup",
                resource_type="local_auth_user",
                resource_id=str(user_id),
                details={"email": email, "role": "viewer"},
                ip_address=client_ip,
            )
        )
        db.commit()
    except Exception as exc:
        db.rollback()
        logger.warning("Local signup failed: %s", redact_sensitive_text(str(exc)))
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Database unavailable for user registration.",
        )

    token = create_access_token(
        subject=str(user_id),
        expires_delta=timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES),
        role="viewer",
        username=derived_username,
    )
    return {
        "access_token": token,
        "token_type": "bearer",
        "requires_email_confirmation": False,
        "auth_provider": "local",
        "user": {
            "id": str(user_id),
            "email": email,
            "username": derived_username,
            "full_name": new_user.full_name,
            "role": "viewer",
        },
        "message": "Local database account created and authenticated (viewer role).",
    }


@router.post("/auth/resend", tags=["auth"])
def resend_confirmation(payload: ResendConfirmationRequest, request: Request):
    """Resend Supabase signup verification email without exposing account state."""
    client_ip = request.client.host if request.client else "unknown"
    _check_auth_rate_limit(client_ip)

    email = payload.email.strip().lower()
    if not _EMAIL_RE.match(email):
        raise HTTPException(status_code=400, detail="Valid email address is required.")
    if not _supabase_ready():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Supabase Auth is not configured on the backend.",
        )

    assert settings.SUPABASE_URL is not None
    callback_url = _resolve_safe_callback_url(request, payload.redirect_to)
    resend_url = f"{settings.SUPABASE_URL.rstrip('/')}/auth/v1/resend"
    if callback_url:
        resend_url = f"{resend_url}?redirect_to={quote(callback_url, safe='')}"

    try:
        resp = httpx.post(
            resend_url,
            headers=_supabase_auth_headers(),
            json={"type": "signup", "email": email},
            timeout=8.0,
        )
        if resp.status_code not in {200, 201, 204}:
            body = (
                resp.json()
                if resp.headers.get("content-type", "").startswith("application/json")
                else {}
            )
            err_code = str(body.get("error_code") or "")
            detail = str(
                body.get("msg")
                or body.get("error_description")
                or body.get("message")
                or "Unable to resend confirmation email right now."
            )
            if resp.status_code == 429 or "rate_limit" in err_code or "rate" in detail.lower():
                raise HTTPException(
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    detail=(
                        "Email rate limit reached (~2 emails/hour on Supabase free tier). "
                        "Wait a few minutes or disable Confirm email in Supabase Auth."
                    ),
                )
            raise HTTPException(status_code=400, detail=detail)
    except httpx.RequestError as exc:
        logger.warning("Supabase resend error: %s", redact_sensitive_text(str(exc)))
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Supabase Auth is unreachable right now.",
        )

    return {
        "sent": True,
        "message": "If an unconfirmed account exists for this email, a fresh link was sent.",
    }


@router.post("/auth/recover", tags=["auth"])
def recover_password(payload: PasswordRecoverRequest, request: Request):
    """Trigger a Supabase password recovery email."""
    client_ip = request.client.host if request.client else "unknown"
    _check_auth_rate_limit(client_ip)

    email = payload.email.strip().lower()
    if not _EMAIL_RE.match(email):
        raise HTTPException(status_code=400, detail="Valid email address is required.")
    if not _supabase_ready():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Supabase Auth is not configured on the backend.",
        )

    assert settings.SUPABASE_URL is not None
    callback_url = _resolve_safe_callback_url(request, payload.redirect_to)
    recover_url = f"{settings.SUPABASE_URL.rstrip('/')}/auth/v1/recover"
    if callback_url:
        recover_url = f"{recover_url}?redirect_to={quote(callback_url, safe='')}"

    try:
        resp = httpx.post(
            recover_url,
            headers=_supabase_auth_headers(),
            json={"email": email},
            timeout=8.0,
        )
        if resp.status_code not in {200, 201, 204}:
            if resp.status_code >= 500:
                raise HTTPException(
                    status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                    detail="Supabase Auth service is temporarily unavailable.",
                )
            body = (
                resp.json()
                if resp.headers.get("content-type", "").startswith("application/json")
                else {}
            )
            err_code = str(body.get("error_code") or "")
            detail = str(
                body.get("msg")
                or body.get("error_description")
                or body.get("message")
                or "Unable to send recovery email."
            )
            if (
                resp.status_code == 429
                or "rate_limit" in err_code
                or "rate" in detail.lower()
            ):
                raise HTTPException(
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    detail=(
                        "Too many reset requests (~2 emails/hour on free tier). "
                        "Wait before retrying."
                    ),
                )
    except httpx.RequestError as exc:
        logger.warning("Supabase recover error: %s", redact_sensitive_text(str(exc)))
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Supabase Auth is unreachable right now.",
        )

    return {
        "sent": True,
        "message": "If an account matches this email, a password reset link has been dispatched.",
    }


@router.post("/auth/verify", tags=["auth"])
def verify_otp_token(
    payload: VerifyOtpRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
):
    """Verify Supabase confirmation or recovery token_hash and return verified JWT."""
    client_ip = request.client.host if request.client else "unknown"
    _check_auth_rate_limit(client_ip)

    otp_type = payload.type.strip().lower()
    if otp_type not in {"signup", "email", "recovery", "magiclink"}:
        raise HTTPException(status_code=400, detail="Unsupported verification type.")
    if not _supabase_ready():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Supabase Auth is not configured on the backend.",
        )

    assert settings.SUPABASE_URL is not None
    verify_url = f"{settings.SUPABASE_URL.rstrip('/')}/auth/v1/verify"
    try:
        resp = httpx.post(
            verify_url,
            headers=_supabase_auth_headers(),
            json={"token_hash": payload.token_hash.strip(), "type": otp_type},
            timeout=8.0,
        )
        body = (
            resp.json()
            if resp.headers.get("content-type", "").startswith("application/json")
            else {}
        )
        if resp.status_code not in {200, 201}:
            if resp.status_code >= 500:
                raise HTTPException(
                    status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                    detail="Supabase Auth service is temporarily unavailable.",
                )
            detail = str(
                body.get("error_description")
                or body.get("msg")
                or body.get("message")
                or "Verification link is invalid or expired."
            )
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=detail)

        access_token = body.get("access_token")
        if not isinstance(access_token, str) or not access_token:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Supabase verify did not return an access token.",
            )
        verified = decode_external_token(access_token)
        if verified is None:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Failed to verify Supabase token signature.",
            )

        raw_user = body.get("user")
        supa_user = raw_user if isinstance(raw_user, dict) else {}
        supa_id = parse_uuid_or_none(verified.get("sub"))
        email_val = str(supa_user.get("email") or verified.get("username") or "").lower()
        if supa_id is not None and email_val:
            user_meta = supa_user.get("user_metadata")
            full_name = (
                user_meta.get("full_name") if isinstance(user_meta, dict) else None
            )
            _upsert_user_profile(
                db,
                user_id=supa_id,
                email=email_val,
                username=None,
                full_name=str(full_name) if full_name else None,
                role=verified["role"],
                auth_provider="supabase",
            )
        resolved = _resolve_profile_claims(db, verified)
        _record_auth_audit(
            db,
            action="auth.supabase_verify",
            actor_user_id=supa_id,
            actor_id=resolved["username"],
            resource_id=str(resolved.get("sub")),
            details={"type": otp_type, "role": resolved["role"]},
            client_ip=client_ip,
        )
        _set_refresh_cookie(response, request, body.get("refresh_token"))
        return {
            "access_token": access_token,
            "token_type": "bearer",
            "expires_in": body.get("expires_in"),
            "auth_provider": "supabase",
            "type": otp_type,
            "user": resolved,
        }
    except httpx.RequestError as exc:
        logger.warning("Supabase verify error: %s", redact_sensitive_text(str(exc)))
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Supabase Auth is unreachable right now.",
        )


@router.post("/auth/update-password", tags=["auth"])
def update_password(
    payload: PasswordUpdateRequest,
    request: Request,
    token: str = Depends(oauth2_scheme),
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    """Update password for an authenticated user (Supabase recovery or local DB user)."""
    _validate_password_strength(payload.password)
    provider = str(current_user.get("provider", ""))

    if provider == "supabase_jwks":
        if not _supabase_ready():
            raise HTTPException(status_code=503, detail="Supabase Auth unavailable.")
        assert settings.SUPABASE_URL is not None
        headers = _supabase_auth_headers()
        headers["Authorization"] = f"Bearer {token}"
        try:
            resp = httpx.put(
                f"{settings.SUPABASE_URL.rstrip('/')}/auth/v1/user",
                headers=headers,
                json={"password": payload.password},
                timeout=8.0,
            )
            if resp.status_code not in {200, 201}:
                body = (
                    resp.json()
                    if resp.headers.get("content-type", "").startswith("application/json")
                    else {}
                )
                detail = str(
                    body.get("msg")
                    or body.get("error_description")
                    or "Unable to update password."
                )
                raise HTTPException(status_code=400, detail=detail)
        except httpx.RequestError as exc:
            logger.warning("Supabase password update error: %s", redact_sensitive_text(str(exc)))
            raise HTTPException(status_code=503, detail="Supabase Auth is unreachable right now.")
        _record_auth_audit(
            db,
            action="auth.password_updated",
            actor_user_id=parse_uuid_or_none(current_user.get("sub")),
            actor_id=str(current_user.get("username") or ""),
            resource_id=str(current_user.get("sub") or ""),
            details={"provider": "supabase"},
            client_ip=request.client.host if request.client else None,
        )
        return {"updated": True, "message": "Password updated successfully."}

    uid = parse_uuid_or_none(current_user.get("sub"))
    if uid is not None:
        db_user = db.query(LocalAuthUser).filter(LocalAuthUser.id == uid).first()
        if db_user is not None:
            setattr(db_user, "hashed_password", get_password_hash(payload.password))
            db.commit()
            _record_auth_audit(
                db,
                action="auth.password_updated",
                actor_user_id=uid,
                actor_id=str(current_user.get("username") or ""),
                resource_id=str(uid),
                details={"provider": "local"},
                client_ip=request.client.host if request.client else None,
            )
            return {"updated": True, "message": "Local account password updated."}

    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail="Built-in ephemeral prototype accounts cannot mutate passwords at runtime.",
    )


@router.post("/auth/supabase/login", tags=["auth"])
def supabase_login(
    payload: SupabaseLoginRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
):
    """Sign in via Supabase Auth password grant and verify token against JWKS."""
    client_ip = request.client.host if request.client else "unknown"
    _check_auth_rate_limit(client_ip)
    return _authenticate_with_supabase(
        payload.email, payload.password, db, client_ip, request=request, response=response
    )


@router.post("/auth/refresh", tags=["auth"])
def refresh_session(
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
):
    """Refresh an active Supabase or quick-email session using the HttpOnly cookie."""
    client_ip = request.client.host if request.client else "unknown"
    _check_auth_rate_limit(client_ip)
    refresh_token = request.cookies.get("nteis_refresh")
    if refresh_token and _quick_email_enabled():
        quick_claims = decode_quick_refresh_token(refresh_token)
        if quick_claims is not None:
            resolved_quick = _resolve_profile_claims(
                db,
                {
                    "id": str(quick_claims.get("sub") or ""),
                    "sub": str(quick_claims.get("sub") or ""),
                    "username": str(quick_claims.get("username") or ""),
                    "role": str(quick_claims.get("role") or "analyst"),
                    "provider": "quick_email",
                },
            )
            ttl_minutes = max(settings.ACCESS_TOKEN_EXPIRE_MINUTES, 240)
            new_access = create_access_token(
                subject=str(resolved_quick["sub"]),
                expires_delta=timedelta(minutes=ttl_minutes),
                role=str(resolved_quick["role"]),
                username=str(resolved_quick["username"]),
                provider="quick_email",
            )
            new_refresh = create_quick_refresh_token(
                subject=str(resolved_quick["sub"]),
                role=str(resolved_quick["role"]),
                username=str(resolved_quick["username"]),
            )
            _set_refresh_cookie(response, request, new_refresh)
            _record_auth_audit(
                db,
                action="auth.token_refreshed",
                actor_user_id=parse_uuid_or_none(resolved_quick.get("sub")),
                actor_id=str(resolved_quick["username"]),
                resource_id=str(resolved_quick.get("sub")),
                details={"role": resolved_quick["role"], "provider": "quick_email"},
                client_ip=client_ip,
            )
            return {
                "access_token": new_access,
                "token_type": "bearer",
                "expires_in": ttl_minutes * 60,
                "auth_provider": "quick_email",
                "user": resolved_quick,
            }
    if not refresh_token or not _supabase_ready():
        _clear_refresh_cookie(response, request)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session expired. Please sign in again.",
        )

    assert settings.SUPABASE_URL is not None
    url = f"{settings.SUPABASE_URL.rstrip('/')}/auth/v1/token?grant_type=refresh_token"
    try:
        resp = httpx.post(
            url,
            headers=_supabase_auth_headers(),
            json={"refresh_token": refresh_token},
            timeout=8.0,
        )
    except httpx.RequestError as exc:
        logger.warning("Supabase refresh failed: %s", redact_sensitive_text(str(exc)))
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Authentication service unreachable.",
        )

    if resp.status_code >= 500:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Authentication service temporarily unavailable.",
        )

    is_json = resp.headers.get("content-type", "").startswith("application/json")
    body = resp.json() if is_json else {}
    if resp.status_code != 200 or not body.get("access_token"):
        _clear_refresh_cookie(response, request)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session expired. Please sign in again.",
        )

    verified = decode_external_token(str(body["access_token"]))
    if verified is None:
        _clear_refresh_cookie(response, request)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Failed to verify refreshed token.",
        )

    resolved = _resolve_profile_claims(db, verified)
    _set_refresh_cookie(response, request, body.get("refresh_token"))
    _record_auth_audit(
        db,
        action="auth.token_refreshed",
        actor_user_id=parse_uuid_or_none(resolved.get("sub")),
        actor_id=resolved["username"],
        resource_id=str(resolved.get("sub")),
        details={"role": resolved["role"]},
        client_ip=client_ip,
    )
    return {
        "access_token": body["access_token"],
        "token_type": "bearer",
        "expires_in": body.get("expires_in"),
        "auth_provider": "supabase",
        "user": resolved,
    }


@router.post("/auth/logout", tags=["auth"])
def logout_session(
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
):
    """Clear HttpOnly refresh cookie and record an authenticated logout audit event."""
    _clear_refresh_cookie(response, request)
    auth_hdr = request.headers.get("authorization") or ""
    if auth_hdr.lower().startswith("bearer "):
        token = auth_hdr[7:].strip()
        user = decode_token(token) or decode_external_token(token)
        if user is not None:
            _record_auth_audit(
                db,
                action="auth.logout",
                actor_user_id=parse_uuid_or_none(user.get("sub")),
                actor_id=str(user.get("username") or user.get("sub") or ""),
                resource_id=str(user.get("sub") or ""),
                details={"provider": user.get("provider")},
                client_ip=request.client.host if request.client else None,
            )
    return {"logged_out": True}


@router.post("/auth/token", response_model=Token, tags=["auth"])
def login(
    request: Request,
    form_data: OAuth2PasswordRequestForm = Depends(),
    db: Session = Depends(get_db),
):
    client_ip = request.client.host if request.client else "unknown"
    _check_auth_rate_limit(client_ip)

    if not settings.PROTOTYPE_MODE or settings.is_production:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Prototype authentication is disabled in production.",
        )

    ident = form_data.username.strip()
    proto_user = USERS_DB.get(ident)
    if proto_user is not None:
        if not verify_password(form_data.password, proto_user["hashed_password"]):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Incorrect username or password",
                headers={"WWW-Authenticate": "Bearer"},
            )
        access_token = create_access_token(
            subject=proto_user["username"],
            expires_delta=timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES),
            role=proto_user["role"],
            username=proto_user["username"],
        )
        return {"access_token": access_token, "token_type": "bearer"}

    db_user = _find_local_db_user(db, ident)
    if db_user is not None and bool(db_user.is_active):
        if not verify_password(form_data.password, str(db_user.hashed_password)):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Incorrect username or password",
                headers={"WWW-Authenticate": "Bearer"},
            )
        access_token = create_access_token(
            subject=str(db_user.id),
            expires_delta=timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES),
            role=str(db_user.role),
            username=str(db_user.username),
        )
        return {"access_token": access_token, "token_type": "bearer"}

    verify_password(form_data.password, _DUMMY_HASH)
    raise HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Incorrect username or password",
        headers={"WWW-Authenticate": "Bearer"},
    )


@router.get("/auth/me", tags=["auth"])
def get_me(current_user=Depends(get_current_user), db: Session = Depends(get_db)):
    resolved = (
        _resolve_profile_claims(db, current_user)
        if current_user.get("provider") != "prototype"
        else current_user
    )
    return {
        "id": resolved.get("id") or resolved.get("sub"),
        "username": resolved["username"],
        "role": resolved["role"],
        "provider": resolved.get("provider", "prototype"),
        "prototype_mode": settings.PROTOTYPE_MODE,
    }
