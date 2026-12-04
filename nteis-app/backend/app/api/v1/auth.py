"""Authentication API routes — OAuth2 password flow with JWT tokens."""

from collections import defaultdict, deque
from datetime import timedelta
from threading import Lock
import time

from fastapi import APIRouter, Depends, HTTPException, Request, status
from fastapi.security import OAuth2PasswordBearer, OAuth2PasswordRequestForm

from app.core.config import settings
from app.core.security import (
    create_access_token,
    decode_external_token,
    decode_token,
    get_password_hash,
    verify_password,
)
from app.schemas.emission import Token

router = APIRouter()

# Prototype-only in-memory users (active only when PROTOTYPE_MODE=true and non-prod)
USERS_DB = {
    "admin": {
        "username": "admin",
        "hashed_password": get_password_hash("admin_dev_change_me"),
        "role": "administrator",
    },
    "analyst": {
        "username": "analyst",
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


def get_current_user(token: str = Depends(oauth2_scheme)):
    payload = decode_token(token)
    if payload is not None:
        sub_val = payload.get("sub")
        username = str(sub_val) if sub_val is not None else ""
        if settings.PROTOTYPE_MODE and not settings.is_production and username in USERS_DB:
            user = USERS_DB[username]
            return {"username": user["username"], "role": user["role"]}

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


@router.post("/auth/token", response_model=Token, tags=["auth"])
async def login(
    request: Request,
    form_data: OAuth2PasswordRequestForm = Depends(),
):
    client_ip = request.client.host if request.client else "unknown"
    _check_auth_rate_limit(client_ip)

    if not settings.PROTOTYPE_MODE or settings.is_production:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Prototype authentication is disabled in production.",
        )

    user = USERS_DB.get(form_data.username)
    target_hash = user["hashed_password"] if user else _DUMMY_HASH
    password_ok = verify_password(form_data.password, target_hash)
    if not user or not password_ok:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect username or password",
            headers={"WWW-Authenticate": "Bearer"},
        )

    access_token = create_access_token(
        subject=form_data.username,
        expires_delta=timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES),
        role=user["role"],
    )
    return {"access_token": access_token, "token_type": "bearer"}


@router.get("/auth/me", tags=["auth"])
async def get_me(current_user=Depends(get_current_user)):
    return {
        "username": current_user["username"],
        "role": current_user["role"],
        "prototype_mode": settings.PROTOTYPE_MODE,
    }
