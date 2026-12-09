"""Pydantic schemas for NTEIS API request/response validation."""

from datetime import datetime
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, ConfigDict, Field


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
    value: float = Field(
        ..., ge=0, description="Emission factor value (0 allowed for EV tailpipe)"
    )
    unit: str
    methodology_version: str
    emission_factor_version: Optional[str] = "v1.0-2026"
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


class EVGridCalculationRequest(BaseModel):
    electricity_kwh: float = Field(..., ge=0)
    grid_emission_factor_g_per_kwh: float = Field(..., ge=0)
    reporting_period: str = "2026-12"
    source_dataset: str = Field("synthetic", description="Must be 'synthetic' for prototype")


# ---- Emission Record ----
class EmissionRecordBase(BaseModel):
    owner_user_id: Optional[Any] = None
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
    emission_factor_id: Optional[Any] = None
    emission_factor_version: Optional[str] = "v1.0-2026"
    reporting_period: str
    source_dataset: str
    source_record_id: Optional[str]
    quality_validation_status: str = "pending"
    notes: Optional[str] = None
    metadata: Optional[Dict[str, Any]] = Field(None, validation_alias="extra_metadata")


class EmissionRecordCreate(EmissionRecordBase):
    pass


class EmissionRecordRead(EmissionRecordBase):
    model_config = ConfigDict(from_attributes=True)
    id: Any
    calculation_timestamp: datetime


# ---- Indicator Registry & Alerts ----
class IndicatorDefinition(BaseModel):
    indicator_id: str
    indicator_name: str
    transport_domain: str
    definition: str
    methodology: str
    physical_unit: str
    geographic_scope: str
    temporal_resolution: str
    applicable_standards: List[str]
    validation_rules: List[str]
    known_limitations: str
    methodology_version: str
    synthetic_prototype_only: bool = True


class AlertRuleRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: Any
    rule_code: str
    indicator_id: str
    transport_mode: str
    pollutant: str
    threshold_value: float
    unit: str
    averaging_period: str
    governing_reference: str
    geographic_scope: str
    rule_version: str
    severity: str
    explanation: str
    is_active: bool


class AlertEvaluateRequest(BaseModel):
    transport_mode: str
    pollutant: str
    observed_value: float = Field(..., ge=0)
    unit: str = "g"
    source_dataset: str = "synthetic"


class AlertEventRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: Any
    rule_code: str
    transport_mode: str
    pollutant: str
    observed_value: float
    threshold_value: float
    unit: str
    severity: str
    provenance_class: str
    synthetic: bool
    message: str
    triggered_by: Optional[str] = None
    created_at: datetime


class AuditLogRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: Any
    actor_user_id: Optional[Any] = None
    actor_id: Optional[str] = None
    action: str
    resource_type: str
    resource_id: Optional[str] = None
    details: Optional[Dict[str, Any]] = None
    ip_address: Optional[str] = None
    created_at: datetime


# ---- Auth ----
class Token(BaseModel):
    access_token: str
    token_type: str


class TokenData(BaseModel):
    username: Optional[str] = None


class SignupRequest(BaseModel):
    email: str = Field(..., min_length=5, max_length=255)
    password: str = Field(..., min_length=12, max_length=128)
    username: Optional[str] = Field(None, min_length=3, max_length=50)
    full_name: Optional[str] = Field(None, max_length=150)
    provider: str = Field("auto", description="auto | supabase | local")
    redirect_to: Optional[str] = Field(None, max_length=500)


class ResendConfirmationRequest(BaseModel):
    email: str = Field(..., min_length=5, max_length=255)
    redirect_to: Optional[str] = Field(None, max_length=500)


class PasswordRecoverRequest(BaseModel):
    email: str = Field(..., min_length=5, max_length=255)
    redirect_to: Optional[str] = Field(None, max_length=500)


class VerifyOtpRequest(BaseModel):
    token_hash: str = Field(..., min_length=8, max_length=512)
    type: str = Field("signup", description="signup | email | recovery | magiclink")


class PasswordUpdateRequest(BaseModel):
    password: str = Field(..., min_length=12, max_length=128)


class SupabaseLoginRequest(BaseModel):
    email: str = Field(..., min_length=5, max_length=255)
    password: str = Field(..., min_length=1, max_length=128)


class QuickEmailLoginRequest(BaseModel):
    email: str = Field(..., min_length=5, max_length=255)


class SignupResponse(BaseModel):
    access_token: Optional[str] = None
    token_type: str = "bearer"
    requires_email_confirmation: bool = False
    already_registered: bool = False
    auth_provider: str
    user: Dict[str, Any]
    message: str


class AuthProvidersResponse(BaseModel):
    prototype_mode: bool
    supabase_configured: bool
    supabase_url: Optional[str] = None
    local_signup_enabled: bool
    quick_email_login: bool = False
    password_policy: Dict[str, Any]


# ---- Health ----
class HealthResponse(BaseModel):
    status: str
    service: str
    version: str
    prototype_mode: bool
    synthetic_data_only: bool
    live_gov_db_access: bool
    integrations: Dict[str, str] = Field(default_factory=dict)
