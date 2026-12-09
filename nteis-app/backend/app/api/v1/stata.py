"""Stata .dta file API routes."""

import logging
import os
from pathlib import Path
import re
import tempfile
from typing import List, Optional

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status

from app.api.v1.auth import get_current_user, require_role
from app.core.security import parse_uuid_or_none, redact_sensitive_text
from app.db.mongo import MongoMetadataClient
from app.db.supabase_client import SupabaseIntegration
from app.schemas.stata import (
    StataFileInfo,
    StataIngestResponse,
    StataPreviewResponse,
)
from app.services.stata_reader import DATA_DIR, StataReader

router = APIRouter()
logger = logging.getLogger("nteis.api.stata")

BOUNDARY_NOTICE = (
    "All data is SYNTHETIC — simulated for prototype demonstration. "
    "No live government database access. No real citizen location histories."
)
DEMO_STATA_FILENAME = "nteis_synthetic_transport_2026.dta"
DEMO_STATA_ROWS = [
    {
        "record_id": "SYN-DTA-001",
        "state_name": "Maharashtra",
        "transport_mode": "road",
        "vehicle_cat": "heavy_commercial",
        "fuel_type": "diesel",
        "distance_km": 1420,
        "co2_g": 923000,
        "provenance": "ESTIMATED",
    },
    {
        "record_id": "SYN-DTA-002",
        "state_name": "Karnataka",
        "transport_mode": "road",
        "vehicle_cat": "passenger_car",
        "fuel_type": "E20",
        "distance_km": 85,
        "co2_g": 9180,
        "provenance": "ESTIMATED",
    },
    {
        "record_id": "SYN-DTA-003",
        "state_name": "Delhi (NCT)",
        "transport_mode": "road",
        "vehicle_cat": "bus",
        "fuel_type": "CNG",
        "distance_km": 210,
        "co2_g": 172200,
        "provenance": "ESTIMATED",
    },
    {
        "record_id": "SYN-DTA-004",
        "state_name": "Delhi (NCT)",
        "transport_mode": "aviation",
        "vehicle_cat": "narrow_body",
        "fuel_type": "jet_fuel",
        "distance_km": 1150,
        "co2_g": 103500,
        "provenance": "ESTIMATED",
    },
    {
        "record_id": "SYN-DTA-005",
        "state_name": "Maharashtra",
        "transport_mode": "maritime",
        "vehicle_cat": "coastal_tanker",
        "fuel_type": "marine_fuel",
        "distance_km": 1080,
        "co2_g": 12960,
        "provenance": "ESTIMATED",
    },
    {
        "record_id": "SYN-DTA-006",
        "state_name": "Tamil Nadu",
        "transport_mode": "maritime",
        "vehicle_cat": "container_feeder",
        "fuel_type": "marine_fuel",
        "distance_km": 640,
        "co2_g": 7680,
        "provenance": "ESTIMATED",
    },
]
MAX_STATA_UPLOAD_BYTES = 10 * 1024 * 1024  # 10 MiB safety cap
_SAFE_DTA_FILENAME_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]{0,120}\.dta$")


@router.get(
    "/stata/files",
    response_model=List[str],
    tags=["stata"],
    summary="List available Stata .dta files",
)
def list_stata_files(current_user=Depends(get_current_user)):
    """List all .dta files in the backend data directory."""
    files = StataReader.list_dta_files()
    if DEMO_STATA_FILENAME not in files:
        return [DEMO_STATA_FILENAME, *files]
    return files


@router.get(
    "/stata/files/{filename}/info",
    response_model=StataFileInfo,
    tags=["stata"],
    summary="Get metadata for a Stata .dta file",
)
def get_stata_file_info(
    filename: str,
    current_user=Depends(get_current_user),
):
    """Return metadata (variables, observations, types, labels) for a .dta file."""
    if filename == DEMO_STATA_FILENAME and filename not in StataReader.list_dta_files():
        cols = list(DEMO_STATA_ROWS[0].keys())
        return {
            "filename": DEMO_STATA_FILENAME,
            "file_path": f"synthetic://demo/{DEMO_STATA_FILENAME}",
            "file_size_bytes": 18432,
            "variable_count": len(cols),
            "observation_count": len(DEMO_STATA_ROWS),
            "variable_names": cols,
            "value_labels": {
                "provenance": {"ESTIMATED": "Synthetic deterministic model estimate"}
            },
            "variable_labels": {
                "record_id": "Synthetic Observation ID",
                "state_name": "Indian State / UT",
                "transport_mode": "Transport Domain",
                "vehicle_cat": "Vehicle / Asset Class",
                "fuel_type": "Fuel / Energy Vector",
                "distance_km": "Activity Distance (km)",
                "co2_g": "Estimated CO2 Tailpipe (g)",
                "provenance": "Data Provenance Class",
            },
            "data_types": {
                "record_id": "str16",
                "state_name": "str24",
                "transport_mode": "str12",
                "vehicle_cat": "str20",
                "fuel_type": "str12",
                "distance_km": "double",
                "co2_g": "double",
                "provenance": "str12",
            },
        }
    try:
        return StataReader.get_file_info(filename)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc))
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))


@router.get(
    "/stata/files/{filename}/preview",
    response_model=StataPreviewResponse,
    tags=["stata"],
    summary="Preview rows from a Stata .dta file",
)
def preview_stata_file(
    filename: str,
    limit: int = 10,
    current_user=Depends(get_current_user),
):
    """Return the first N rows of a .dta file as a preview."""
    if limit < 1 or limit > 100:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="limit must be between 1 and 100",
        )
    if filename == DEMO_STATA_FILENAME and filename not in StataReader.list_dta_files():
        rows = DEMO_STATA_ROWS[:limit]
        return {
            "filename": DEMO_STATA_FILENAME,
            "columns": list(DEMO_STATA_ROWS[0].keys()),
            "row_count": len(rows),
            "preview": rows,
            "boundary_notice": BOUNDARY_NOTICE,
        }
    try:
        preview = StataReader.preview_dta(filename, limit=limit)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc))
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))
    return {
        "filename": preview["filename"],
        "columns": preview["columns"],
        "row_count": preview["row_count"],
        "preview": preview["preview"],
        "boundary_notice": BOUNDARY_NOTICE,
    }


@router.post(
    "/stata/upload",
    response_model=StataIngestResponse,
    tags=["stata"],
    summary="Upload a Stata .dta file to the backend data directory",
)
def upload_stata_file(
    file: UploadFile = File(...),
    current_user=Depends(require_role("analyst")),
):
    """Upload a .dta file to nteis-app/backend/data/.

    Prototype boundary: only synthetic data is permitted.
    Requires analyst or administrator role.
    """
    if not file.filename:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Filename is required.",
        )

    safe_filename = Path(file.filename).name
    if safe_filename != file.filename or not _SAFE_DTA_FILENAME_RE.match(safe_filename):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only direct safe .dta (Stata) filenames are accepted.",
        )

    owner_uuid = parse_uuid_or_none(current_user.get("sub"))
    if owner_uuid is not None:
        SupabaseIntegration.validate_storage_object_key(str(owner_uuid), safe_filename)

    DATA_DIR.mkdir(parents=True, exist_ok=True)
    try:
        save_path = StataReader.resolve_safe_path(safe_filename)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))

    contents = file.file.read(MAX_STATA_UPLOAD_BYTES + 1)
    if len(contents) > MAX_STATA_UPLOAD_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_CONTENT_TOO_LARGE,
            detail="Stata file exceeds 10 MiB prototype upload limit.",
        )

    sha256_checksum = StataReader.compute_sha256(contents)
    tmp_fd, tmp_name = tempfile.mkstemp(suffix=".dta", dir=str(DATA_DIR))
    tmp_path = Path(tmp_name)
    try:
        with os.fdopen(tmp_fd, "wb") as handle:
            handle.write(contents)
        info = StataReader.get_file_info(tmp_path.name)
        os.replace(tmp_path, save_path)
    except ValueError as exc:
        tmp_path.unlink(missing_ok=True)
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        )
    except Exception as exc:
        tmp_path.unlink(missing_ok=True)
        logger.warning(
            "Failed to process uploaded Stata dataset: %s",
            redact_sensitive_text(str(exc)),
        )
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to process uploaded Stata dataset.",
        )

    manifest_id: Optional[str] = None
    if MongoMetadataClient.is_configured():
        try:
            manifest_id = MongoMetadataClient.record_ingestion_manifest(
                filename=safe_filename,
                variables=info["variable_names"],
                record_count=info["observation_count"],
                sha256_checksum=sha256_checksum,
                actor_id=str(current_user.get("username", "unknown")),
            )
        except Exception as exc:
            logger.warning(
                "Optional Mongo ingestion manifest write skipped: %s",
                redact_sensitive_text(str(exc)),
            )

    return {
        "ingested": True,
        "filename": safe_filename,
        "records": info["observation_count"],
        "variables": info["variable_names"],
        "sha256_checksum": sha256_checksum,
        "mongo_manifest_id": manifest_id,
        "boundary_notice": BOUNDARY_NOTICE,
    }
