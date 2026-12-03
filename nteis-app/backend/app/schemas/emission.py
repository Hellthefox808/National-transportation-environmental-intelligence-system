"""Pydantic schemas for NTEIS API request/response validation."""

from datetime import datetime
from typing import Any, Dict, Optional, List
from pydantic import BaseModel, Field, ConfigDict


# ---- Provenance ----
class ProvenanceClass(str):
    MEASURED = "MEASURED"
    ESTIMATED = "ESTIMATED"
    MODELLED = "MODELLED"


# ---- Emission Factor ----
class EmissionFactorBase(BaseModel):
    transport_mode: str = Field(..., description="road | aviation | maritime")
    vehicle_category: Optional[str] = None
    fuel_category: str
    pollutant: str
    value: float = Field(..., ge=0, description="Emission factor value (0 allowed for EV tailpipe)")
    unit: str
    methodology_version: str
    source: str
    effective_from: datetime
    effective_to: Optional[datetime] = None


class EmissionFactorCreate(EmissionFactorBase):
    pass


class EmissionFactorRead(EmissionFactorBase):
    model_config = ConfigDict(from_attributes=True)
    id: Any


# ---- Emission Calculation Request ----
class EmissionCalculationRequest(BaseModel):
    transport_mode: str = Field(..., description="road | aviation | maritime")
    vehicle_category: Optional[str] = None
    fuel_category: Optional[str] = None
    distance_km: Optional[float] = Field(None, ge=0)
    fuel_consumed_l: Optional[float] = Field(None, ge=0)
    is_international: bool = False
    pollutant: str
    reporting_period: str
    source_dataset: str = Field(..., description="Must be 'synthetic' for prototype")
    metadata: Optional[Dict[str, Any]] = None


# ---- Emission Record ----
class EmissionRecordBase(BaseModel):
    transport_mode: str
    vehicle_category: Optional[str]
    fuel_category: Optional[str]
    distance_km: Optional[float]
    fuel_consumed_l: Optional[float]
    pollutant: str
    emission_value: float
    emission_unit: str
    provenance_class: str
    methodology_version: str
    reporting_period: str
    source_dataset: str
    source_record_id: Optional[str]
    quality_validation_status: str = "pending"
    metadata: Optional[Dict[str, Any]] = Field(None, validation_alias="extra_metadata")


class EmissionRecordCreate(EmissionRecordBase):
    pass


class EmissionRecordRead(EmissionRecordBase):
    model_config = ConfigDict(from_attributes=True)
    id: Any
    calculation_timestamp: datetime


# ---- Auth ----
class Token(BaseModel):
    access_token: str
    token_type: str


class TokenData(BaseModel):
    username: Optional[str] = None


# ---- Health ----
class HealthResponse(BaseModel):
    status: str
    service: str
    version: str
    prototype_mode: bool
    synthetic_data_only: bool
    live_gov_db_access: bool
    integrations: Dict[str, str] = Field(default_factory=dict)
