"""Authentication API routes — Local DB, Prototype OAuth2, and Supabase Auth JWKS."""

from collections import defaultdict, deque
from datetime import timedelta
import logging
import re
from threading import Lock
import time
from typing import Any, Dict, Optional
import uuid

from fastapi import APIRouter, Depends, HTTPException, Request, status
from fastapi.security import OAuth2PasswordBearer, OAuth2PasswordRequestForm
import httpx
from sqlalchemy import func, or_
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import (
    ALLOWED_APP_ROLES,
    create_access_token,
    decode_external_token,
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
from app.schemas.emission import (
    AuthProvidersResponse,
    SignupRequest,
    SignupResponse,
    SupabaseLoginRequest,
    Token,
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


def _supabase_auth_headers() -> Dict[str, str]:
    assert settings.SUPABASE_PUBLISHABLE_KEY is not None
    return {
        "apikey": settings.SUPABASE_PUBLISHABLE_KEY.strip(),
        "Content-Type": "application/json",
    }


def _authenticate_with_supabase(
    email: str, password: str, db: Session, client_ip: Optional[str]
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
        msg = str(body.get("error_description") or body.get("msg") or "Invalid credentials")
        if "confirm" in msg.lower():
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Please confirm your email address before signing in.",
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
    try:
        ensure_sqlite_tables()
        db.add(
            AuditLog(
                actor_id=verified["username"],
                action="auth.supabase_login",
                resource_type="user_profile",
                resource_id=str(verified.get("sub")),
                details={"role": verified["role"], "provider": verified.get("provider")},
                ip_address=client_ip,
            )
        )
        db.commit()
    except Exception:
        db.rollback()

    return {
        "access_token": access_token,
        "token_type": "bearer",
        "auth_provider": "supabase",
        "user": verified,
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
                return {
                    "id": sub_val,
                    "sub": sub_val,
                    "username": str(uname_claim or sub_val),
                    "role": role_claim,
                    "provider": "local_db",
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


@router.get("/auth/providers", response_model=AuthProvidersResponse, tags=["auth"])
async def get_auth_providers():
    """Return safe, secret-free authentication provider status for login/signup UI."""
    proto_active = bool(settings.PROTOTYPE_MODE and not settings.is_production)
    return {
        "prototype_mode": proto_active,
        "supabase_configured": _supabase_ready(),
        "supabase_url": settings.SUPABASE_URL.rstrip("/") if settings.SUPABASE_URL else None,
        "local_signup_enabled": proto_active,
        "password_policy": {
            "min_length": 12,
            "requires_upper_lower_digit": True,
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
        signup_url = f"{settings.SUPABASE_URL.rstrip('/')}/auth/v1/signup"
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
                detail = str(
                    body.get("msg")
                    or body.get("error_description")
                    or body.get("message")
                    or "Supabase signup rejected."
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
            msg = (
                "Account created in Supabase Auth."
                if access_token
                else "Account created in Supabase Auth. Check your email to confirm before login."
            )
            return {
                "access_token": access_token,
                "token_type": "bearer",
                "requires_email_confirmation": not bool(access_token),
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


@router.post("/auth/supabase/login", tags=["auth"])
async def supabase_login(
    payload: SupabaseLoginRequest,
    request: Request,
    db: Session = Depends(get_db),
):
    """Sign in via Supabase Auth password grant and verify token against JWKS."""
    client_ip = request.client.host if request.client else "unknown"
    _check_auth_rate_limit(client_ip)
    return _authenticate_with_supabase(payload.email, payload.password, db, client_ip)


@router.post("/auth/token", response_model=Token, tags=["auth"])
async def login(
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
async def get_me(current_user=Depends(get_current_user)):
    return {
        "id": current_user.get("id") or current_user.get("sub"),
        "username": current_user["username"],
        "role": current_user["role"],
        "provider": current_user.get("provider", "prototype"),
        "prototype_mode": settings.PROTOTYPE_MODE,
    }
