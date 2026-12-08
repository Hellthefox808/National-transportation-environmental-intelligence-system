"""Pydantic schemas for Stata .dta file handling."""

from typing import Any, Dict, List, Optional
from pydantic import BaseModel


class StataFileInfo(BaseModel):
    filename: str
    file_size_bytes: int
    variable_count: int
    observation_count: int
    variable_names: List[str]
    value_labels: Dict[str, Dict[Any, str]]
    variable_labels: Dict[str, Optional[str]]
    data_types: Dict[str, str]


class StataPreviewResponse(BaseModel):
    filename: str
    columns: List[str]
    row_count: int
    preview: List[Dict[str, Any]]
    boundary_notice: str


class StataIngestResponse(BaseModel):
    ingested: bool
    filename: str
    records: int
    variables: List[str]
    sha256_checksum: Optional[str] = None
    mongo_manifest_id: Optional[str] = None
    boundary_notice: str


__all__ = ["StataFileInfo", "StataPreviewResponse", "StataIngestResponse"]
