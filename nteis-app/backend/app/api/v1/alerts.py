"""Informational prototype threshold alert rules and event evaluation routes."""

from datetime import datetime, timezone
import logging
from typing import Any, Dict, List, Optional
import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.api.v1.auth import get_current_user, require_role
from app.core.security import parse_uuid_or_none, redact_sensitive_text
from app.db.session import get_db
from app.models.emission import AlertEvent, AlertRule, AuditLog
from app.schemas.emission import AlertEvaluateRequest, AlertEventRead, AlertRuleRead
from app.services.indicator_registry import DEFAULT_ALERT_RULES

router = APIRouter()
logger = logging.getLogger("nteis.api.alerts")

ALERT_BOUNDARY_NOTICE = (
    "Prototype informational thresholds only. Not an official regulatory warning, "
    "legal compliance notice, or automated enforcement action."
)


def _matching_rules(
    db: Session, mode: Optional[str], pollutant: Optional[str]
) -> List[Dict[str, Any]]:
    try:
        query = db.query(AlertRule).filter(AlertRule.is_active.is_(True))
        if mode:
            query = query.filter(func.lower(AlertRule.transport_mode) == mode.lower())
        if pollutant:
            query = query.filter(func.lower(AlertRule.pollutant) == pollutant.lower())
        db_rules = query.order_by(AlertRule.rule_code.asc()).all()
        if db_rules:
            return [AlertRuleRead.model_validate(r).model_dump() for r in db_rules]
    except Exception:
        pass

    rules = [r for r in DEFAULT_ALERT_RULES if r["is_active"]]
    if mode:
        rules = [r for r in rules if r["transport_mode"].lower() == mode.lower()]
    if pollutant:
        rules = [r for r in rules if r["pollutant"].lower() == pollutant.lower()]
    return rules


@router.get(
    "/alerts/rules",
    response_model=List[AlertRuleRead],
    tags=["alerts"],
    summary="List documented prototype threshold rules",
)
def list_alert_rules(
    mode: Optional[str] = Query(None, description="road | aviation | maritime"),
    pollutant: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    return _matching_rules(db, mode=mode, pollutant=pollutant)


@router.post(
    "/alerts/evaluate",
    response_model=Dict[str, Any],
    tags=["alerts"],
    summary="Evaluate synthetic estimate against informational prototype threshold rules",
)
def evaluate_alerts(
    payload: AlertEvaluateRequest,
    http_request: Request,
    db: Session = Depends(get_db),
    current_user=Depends(require_role("analyst")),
):
    if payload.source_dataset not in {"synthetic", "synthetic_prototype_v0.1"}:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Prototype alert evaluation only accepts synthetic datasets.",
        )

    rules = _matching_rules(
        db, mode=payload.transport_mode.strip(), pollutant=payload.pollutant.strip()
    )
    triggered: List[Dict[str, Any]] = []
    now = datetime.now(timezone.utc)

    for rule in rules:
        if (
            rule["unit"].lower() == payload.unit.strip().lower()
            and payload.observed_value > float(rule["threshold_value"])
        ):
            msg = (
                f"[{rule['rule_code']}] Synthetic {payload.transport_mode} "
                f"{payload.pollutant} estimate {payload.observed_value} {payload.unit} "
                f"exceeded informational threshold {rule['threshold_value']} {rule['unit']}."
            )
            event_dict = {
                "id": str(uuid.uuid4()),
                "rule_code": rule["rule_code"],
                "transport_mode": payload.transport_mode.lower(),
                "pollutant": payload.pollutant,
                "observed_value": payload.observed_value,
                "threshold_value": rule["threshold_value"],
                "unit": payload.unit,
                "severity": rule["severity"],
                "provenance_class": "ESTIMATED",
                "synthetic": True,
                "message": msg,
                "triggered_by": current_user.get("username"),
                "created_at": now.isoformat(),
            }
            triggered.append(event_dict)

            try:
                rule_uuid = None
                existing_rule = (
                    db.query(AlertRule)
                    .filter(AlertRule.rule_code == rule["rule_code"])
                    .first()
                )
                if existing_rule is not None:
                    rule_uuid = existing_rule.id
                db.add(
                    AlertEvent(
                        rule_id=rule_uuid,
                        rule_code=rule["rule_code"],
                        transport_mode=payload.transport_mode.lower(),
                        pollutant=payload.pollutant,
                        observed_value=payload.observed_value,
                        threshold_value=float(rule["threshold_value"]),
                        unit=payload.unit,
                        severity=rule["severity"],
                        provenance_class="ESTIMATED",
                        synthetic=True,
                        message=msg,
                        triggered_by=current_user.get("username"),
                    )
                )
                db.add(
                    AuditLog(
                        actor_user_id=parse_uuid_or_none(current_user.get("sub")),
                        actor_id=current_user.get("username"),
                        action="alert_event.triggered",
                        resource_type="alert_rule",
                        resource_id=rule["rule_code"],
                        details={"observed_value": payload.observed_value, "unit": payload.unit},
                        ip_address=http_request.client.host if http_request.client else None,
                    )
                )
                db.commit()
            except Exception as exc:
                db.rollback()
                logger.warning(
                    "Alert event DB logging skipped: %s",
                    redact_sensitive_text(str(exc)),
                )

    return {
        "evaluated_rules": len(rules),
        "triggered_count": len(triggered),
        "triggered_events": triggered,
        "boundary_notice": ALERT_BOUNDARY_NOTICE,
    }


@router.get(
    "/alerts/events",
    response_model=List[AlertEventRead],
    tags=["alerts"],
    summary="List recent informational prototype alert events",
)
def list_alert_events(
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    try:
        return (
            db.query(AlertEvent)
            .order_by(AlertEvent.created_at.desc())
            .offset(offset)
            .limit(limit)
            .all()
        )
    except Exception:
        return []
