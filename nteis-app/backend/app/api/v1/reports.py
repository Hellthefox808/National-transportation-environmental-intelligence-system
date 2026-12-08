"""Evidence-based reporting and CSV/JSON export routes."""

import csv
from datetime import datetime, timezone
import io
from typing import Any, Dict, Optional

from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy.orm import Session

from app.api.v1.auth import get_current_user
from app.api.v1.emissions import summarize_persisted_records, _apply_owner_scope
from app.db.session import get_db
from app.models.emission import EmissionRecord

router = APIRouter()

REPORT_LIMITATIONS = [
    "All values are synthetic prototype estimates (ESTIMATED), not direct physical measurements.",
    "No live integration with VAHAN, SARATHI, PUCC, DGCA, DG Shipping, Sagar Setu, or CPCB.",
    "CO2 (GHG) and local air pollutants (NOx, PM, SOx, HC, CO) are never combined into one score.",
    "Not conclusive evidence of legal violations or regulatory compliance.",
]


@router.get(
    "/reports/summary",
    response_model=Dict[str, Any],
    tags=["reports"],
    summary="Generate structured evidence report with provenance and limitations",
)
def generate_report_summary(
    mode: Optional[str] = Query(None, description="road | aviation | maritime"),
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    summary = summarize_persisted_records(mode=mode, db=db, current_user=current_user)
    return {
        "report_title": "NTEIS Transportation Environmental Intelligence Evidence Report",
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "generated_by": current_user.get("username"),
        "prototype_mode": True,
        "synthetic_data_only": True,
        "methodology_version": "v1.0-2026",
        "summary": summary,
        "limitations": REPORT_LIMITATIONS,
    }


@router.get(
    "/reports/export",
    tags=["reports"],
    summary="Export persisted synthetic emission records as CSV or JSON",
)
def export_report(
    format: str = Query("csv", pattern="^(csv|json)$"),
    mode: Optional[str] = Query(None, description="road | aviation | maritime"),
    limit: int = Query(500, ge=1, le=2000),
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    query = _apply_owner_scope(db.query(EmissionRecord), current_user)
    if mode:
        query = query.filter(EmissionRecord.transport_mode == mode.strip().lower())
    rows = query.order_by(EmissionRecord.created_at.desc()).limit(limit).all()

    if format == "json":
        return {
            "exported_at": datetime.now(timezone.utc).isoformat(),
            "synthetic_data_only": True,
            "record_count": len(rows),
            "limitations": REPORT_LIMITATIONS,
            "records": [
                {
                    "id": str(r.id),
                    "transport_mode": r.transport_mode,
                    "vehicle_category": r.vehicle_category,
                    "fuel_category": r.fuel_category,
                    "distance_km": r.distance_km,
                    "pollutant": r.pollutant,
                    "emission_value": r.emission_value,
                    "emission_unit": r.emission_unit,
                    "provenance_class": r.provenance_class,
                    "methodology_version": r.methodology_version,
                    "reporting_period": r.reporting_period,
                    "source_dataset": r.source_dataset,
                    "quality_validation_status": r.quality_validation_status,
                }
                for r in rows
            ],
        }

    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(
        [
            "id",
            "transport_mode",
            "vehicle_category",
            "fuel_category",
            "distance_km",
            "pollutant",
            "emission_value",
            "emission_unit",
            "provenance_class",
            "methodology_version",
            "reporting_period",
            "source_dataset",
            "quality_validation_status",
            "notes",
        ]
    )
    for r in rows:
        writer.writerow(
            [
                str(r.id),
                r.transport_mode,
                r.vehicle_category or "",
                r.fuel_category or "",
                r.distance_km if r.distance_km is not None else "",
                r.pollutant,
                r.emission_value,
                r.emission_unit,
                r.provenance_class,
                r.methodology_version,
                r.reporting_period,
                r.source_dataset,
                r.quality_validation_status,
                r.notes or "",
            ]
        )

    return Response(
        content=output.getvalue(),
        media_type="text/csv; charset=utf-8",
        headers={
            "Content-Disposition": 'attachment; filename="nteis_synthetic_evidence_report.csv"'
        },
    )
