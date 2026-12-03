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

oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/v1/auth/token")


def _check_auth_rate_limit(client_ip: str) -> None:
    now = time.monotonic()
    window = 60.0
    limit = settings.AUTH_RATE_LIMIT_PER_MIN
    with _rate_lock:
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
    if payload is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid authentication credentials",
            headers={"WWW-Authenticate": "Bearer"},
        )
    username: str = payload.get("sub")
    if not settings.PROTOTYPE_MODE or settings.is_production or username not in USERS_DB:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User not found or prototype credentials disabled",
            headers={"WWW-Authenticate": "Bearer"},
        )
    user = USERS_DB[username]
    return {"username": user["username"], "role": user["role"]}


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
