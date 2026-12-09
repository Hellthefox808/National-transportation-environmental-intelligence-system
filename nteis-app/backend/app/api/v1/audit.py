"""Governance audit log query routes."""

import logging
from typing import Any, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.api.v1.auth import get_current_user, require_role
from app.core.security import parse_uuid_or_none, redact_sensitive_text
from app.db.session import get_db
from app.models.emission import AuditLog
from app.schemas.emission import AuditLogRead

router = APIRouter()
logger = logging.getLogger("nteis.api.audit")


@router.get(
    "/audit/logs",
    response_model=List[AuditLogRead],
    tags=["audit"],
    summary="List immutable governance audit events (auditor or administrator)",
)
def list_audit_logs(
    action: Optional[str] = Query(None),
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db),
    current_user=Depends(require_role("auditor")),
):
    try:
        query = db.query(AuditLog)
        if action:
            query = query.filter(AuditLog.action == action.strip())
        return (
            query.order_by(AuditLog.created_at.desc())
            .offset(offset)
            .limit(limit)
            .all()
        )
    except Exception as exc:
        logger.warning(
            "Failed to read audit logs: %s",
            redact_sensitive_text(str(exc)),
        )
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Database unavailable for audit log lookup.",
        )


@router.get(
    "/audit/my-logs",
    response_model=List[AuditLogRead],
    tags=["audit"],
    summary="List the authenticated user's own session and activity audit events",
)
def list_my_audit_logs(
    action: Optional[str] = Query(None),
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    try:
        uid = parse_uuid_or_none(current_user.get("sub"))
        username = str(current_user.get("username") or "").strip()
        filters: List[Any] = []
        if uid is not None:
            filters.append(AuditLog.actor_user_id == uid)
        if username:
            filters.append(AuditLog.actor_id == username)
        if not filters:
            return []
        query = db.query(AuditLog).filter(or_(*filters))
        if action:
            query = query.filter(AuditLog.action == action.strip())
        return (
            query.order_by(AuditLog.created_at.desc())
            .offset(offset)
            .limit(limit)
            .all()
        )
    except Exception as exc:
        logger.warning(
            "Failed to read personal audit logs: %s",
            redact_sensitive_text(str(exc)),
        )
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Database unavailable for personal audit log lookup.",
        )
