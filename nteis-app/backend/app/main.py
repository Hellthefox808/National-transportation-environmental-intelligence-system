"""NTEIS Backend Application Entry Point."""

from contextlib import asynccontextmanager
import json
import logging
from threading import Lock
import time
from typing import Any, Dict
import uuid

from fastapi import FastAPI, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.trustedhost import TrustedHostMiddleware
from fastapi.responses import JSONResponse

from app.api.v1 import (
    alerts,
    audit,
    auth,
    emissions,
    geospatial,
    health,
    indicators,
    reports,
    stata,
)
from app.core.config import settings
from app.core.security import redact_sensitive_text
from app.db.bootstrap import initialize_local_database

logger = logging.getLogger("nteis.api")
if not logger.handlers:
    handler = logging.StreamHandler()
    handler.setFormatter(logging.Formatter("%(message)s"))
    logger.addHandler(handler)
logger.propagate = False
logger.setLevel(getattr(logging, settings.LOG_LEVEL.upper(), logging.INFO))

_metrics_lock = Lock()
_metrics: Dict[str, Any] = {
    "requests_total": 0,
    "requests_5xx_total": 0,
    "latency_ms_sum": 0.0,
    "started_at": time.time(),
}


@asynccontextmanager
async def lifespan(app_instance: FastAPI):
    initialize_local_database()
    yield


app = FastAPI(
    title="NTEIS API",
    description=(
        "National Transportation Environmental Intelligence System — "
        "Prototype v0.1 (Synthetic Data Only)"
    ),
    version="0.1.0",
    lifespan=lifespan,
    docs_url=None if settings.is_production else "/docs",
    redoc_url=None if settings.is_production else "/redoc",
    openapi_url=None if settings.is_production else "/api/v1/openapi.json",
)

# CORS — restrict to configured origins and explicit headers
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "X-Correlation-ID", "Accept"],
)

# Trusted host — prevent Host header attacks while supporting local dev & configured ALB hosts
app.add_middleware(
    TrustedHostMiddleware,
    allowed_hosts=["*"] if settings.is_development else settings.ALLOWED_HOSTS,
)


@app.middleware("http")
async def security_and_observability_middleware(request: Request, call_next):
    correlation_id = request.headers.get("X-Correlation-ID") or str(uuid.uuid4())
    request.state.correlation_id = correlation_id
    start = time.perf_counter()
    status_code = 500
    response = None
    try:
        response = await call_next(request)
        status_code = response.status_code
        response.headers["X-Correlation-ID"] = correlation_id
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
        response.headers["Permissions-Policy"] = "geolocation=(), camera=(), microphone=()"
        if not settings.is_development:
            response.headers["Strict-Transport-Security"] = "max-age=63072000; includeSubDomains"
        if request.url.path.startswith("/api/v1/auth"):
            response.headers["Cache-Control"] = "no-store"
        return response
    finally:
        elapsed_ms = (time.perf_counter() - start) * 1000.0
        with _metrics_lock:
            _metrics["requests_total"] += 1
            _metrics["latency_ms_sum"] += elapsed_ms
            if status_code >= 500:
                _metrics["requests_5xx_total"] += 1
        payload = {
            "event": "http_request",
            "correlation_id": correlation_id,
            "method": request.method,
            "path": request.url.path,
            "status_code": status_code,
            "latency_ms": round(elapsed_ms, 2),
        }
        if status_code in (401, 403, 429):
            logger.warning(json.dumps({**payload, "event": "security_boundary"}))
        else:
            logger.info(json.dumps(payload))


@app.exception_handler(RequestValidationError)
async def validation_exception_handler(request: Request, exc: RequestValidationError):
    cid = getattr(request.state, "correlation_id", None) or str(uuid.uuid4())
    return JSONResponse(
        status_code=422,
        content={"detail": exc.errors(), "correlation_id": cid},
        headers={"X-Correlation-ID": cid},
    )


@app.exception_handler(Exception)
async def unhandled_exception_handler(request: Request, exc: Exception):
    cid = getattr(request.state, "correlation_id", None) or str(uuid.uuid4())
    logger.error(
        "Unhandled server exception [cid=%s]: %s",
        cid,
        redact_sensitive_text(str(exc)),
    )
    return JSONResponse(
        status_code=500,
        content={"detail": "Internal server error.", "correlation_id": cid},
        headers={"X-Correlation-ID": cid},
    )


# Include routers
app.include_router(health.router, prefix="/api/v1")
app.include_router(auth.router, prefix="/api/v1")
app.include_router(emissions.router, prefix="/api/v1")
app.include_router(stata.router, prefix="/api/v1")
app.include_router(geospatial.router, prefix="/api/v1")
app.include_router(indicators.router, prefix="/api/v1")
app.include_router(alerts.router, prefix="/api/v1")
app.include_router(reports.router, prefix="/api/v1")
app.include_router(audit.router, prefix="/api/v1")


@app.get("/metrics", tags=["observability"], include_in_schema=False)
async def prometheus_metrics():
    with _metrics_lock:
        uptime = time.time() - _metrics["started_at"]
        body = (
            "# HELP nteis_http_requests_total Total HTTP requests handled\n"
            "# TYPE nteis_http_requests_total counter\n"
            f"nteis_http_requests_total {_metrics['requests_total']}\n"
            "# HELP nteis_http_requests_5xx_total Total HTTP 5xx responses\n"
            "# TYPE nteis_http_requests_5xx_total counter\n"
            f"nteis_http_requests_5xx_total {_metrics['requests_5xx_total']}\n"
            "# HELP nteis_http_request_duration_ms_sum Cumulative request latency in ms\n"
            "# TYPE nteis_http_request_duration_ms_sum counter\n"
            f"nteis_http_request_duration_ms_sum {_metrics['latency_ms_sum']:.2f}\n"
            "# HELP nteis_process_uptime_seconds Process uptime in seconds\n"
            "# TYPE nteis_process_uptime_seconds gauge\n"
            f"nteis_process_uptime_seconds {uptime:.2f}\n"
        )
    return Response(content=body, media_type="text/plain; version=0.0.4")


@app.get("/", tags=["root"])
async def root():
    return {
        "service": "NTEIS API",
        "version": "0.1.0",
        "status": "prototype",
        "mission": "Measure. Monitor. Reduce.",
        "boundary": "Synthetic data only. Not a Government of India system.",
    }
