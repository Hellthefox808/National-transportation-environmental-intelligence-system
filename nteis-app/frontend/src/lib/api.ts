import axios, { AxiosInstance, InternalAxiosRequestConfig } from "axios"

export const API_BASE = process.env.NEXT_PUBLIC_API_URL || "/api/v1"

export const api: AxiosInstance = axios.create({
  baseURL: API_BASE,
  timeout: 15000,
  headers: {
    "Content-Type": "application/json",
  },
})

function generateCorrelationId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `client-${crypto.randomUUID()}`
  }
  return `client-${Date.now()}-${Math.random().toString(36).slice(2)}`
}

// Request correlation ID + auth token for traceability
api.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  config.headers["X-Correlation-ID"] = generateCorrelationId()

  if (typeof window !== "undefined") {
    const token = localStorage.getItem("nteis_token")
    if (token) {
      config.headers.Authorization = `Bearer ${token}`
    }
  }

  return config
})

let inflightRefreshPromise: Promise<{ access_token: string; user: { username: string; role: string } } | null> | null = null

export async function tryRefreshSession(): Promise<{ access_token: string; user: { username: string; role: string } } | null> {
  if (typeof window === "undefined") return null
  if (!inflightRefreshPromise) {
    inflightRefreshPromise = fetch(`${API_BASE}/auth/refresh`, {
      method: "POST",
      cache: "no-store",
    })
      .then(async (res) => {
        if (!res.ok) return null
        const data = (await res.json()) as {
          access_token?: string
          user?: { username: string; role: string }
        }
        if (data.access_token && data.user) {
          localStorage.setItem("nteis_token", data.access_token)
          localStorage.setItem("nteis_user", JSON.stringify(data.user))
          window.dispatchEvent(
            new CustomEvent("nteis:token-refreshed", {
              detail: { token: data.access_token, user: data.user },
            }),
          )
          return { access_token: data.access_token, user: data.user }
        }
        return null
      })
      .catch(() => null)
      .finally(() => {
        inflightRefreshPromise = null
      })
  }
  return inflightRefreshPromise
}

// Response error handling with transparent single-flight session refresh
api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config as (InternalAxiosRequestConfig & { _retry?: boolean }) | undefined
    const requestUrl = String(originalRequest?.url || "")
    const isAuthRequest =
      requestUrl.includes("/auth/token") ||
      requestUrl.includes("/auth/quick-email") ||
      requestUrl.includes("/auth/supabase/login") ||
      requestUrl.includes("/auth/signup") ||
      requestUrl.includes("/auth/resend") ||
      requestUrl.includes("/auth/recover") ||
      requestUrl.includes("/auth/verify") ||
      requestUrl.includes("/auth/refresh") ||
      requestUrl.includes("/auth/logout")
    if (error.response?.status === 401 && !isAuthRequest && originalRequest && !originalRequest._retry) {
      originalRequest._retry = true
      const refreshed = await tryRefreshSession()
      if (refreshed?.access_token) {
        originalRequest.headers.Authorization = `Bearer ${refreshed.access_token}`
        return api(originalRequest)
      }
      if (typeof window !== "undefined") {
        localStorage.removeItem("nteis_token")
        localStorage.removeItem("nteis_user")
        window.dispatchEvent(new CustomEvent("nteis:unauthorized"))
      }
    }
    return Promise.reject(error)
  },
)

export interface EmissionCalculationRequest {
  transport_mode: string
  vehicle_category?: string
  fuel_category?: string
  distance_km?: number
  fuel_consumed_l?: number
  is_international?: boolean
  pollutant: string
  reporting_period: string
  source_dataset: string
  metadata?: Record<string, unknown>
}

export interface EmissionCalculationResponse {
  calculation: {
    emission_value: number
    emission_unit: string
    provenance_class: string
    methodology_version: string
    notes?: string
    calculation_inputs: Record<string, unknown>
  }
  boundary_notice: string
}

export interface EVGridCalculationRequest {
  electricity_kwh: number
  grid_emission_factor_g_per_kwh: number
  reporting_period: string
  source_dataset: string
}

export interface EmissionRecordRow extends Record<string, unknown> {
  id: string
  owner_user_id?: string | null
  transport_mode: string
  vehicle_category?: string | null
  fuel_category?: string | null
  distance_km?: number | null
  pollutant: string
  emission_value: number
  emission_unit: string
  provenance_class: string
  methodology_version: string
  emission_factor_version?: string | null
  reporting_period: string
  source_dataset: string
  quality_validation_status: string
  calculation_timestamp: string
  notes?: string | null
}

export interface EmissionRecordCreateResponse {
  record: EmissionRecordRow
  boundary_notice: string
}

export interface EmissionModeSummary {
  transport_mode: string
  record_count: number
  pollutants_g: Record<string, number>
  ghg_total_g: number
  local_air_pollutant_total_g: number
  provenance_classes: string[]
}

export interface EmissionSummaryResponse {
  total_records: number
  by_mode: EmissionModeSummary[]
  by_provenance_class: Record<string, number>
  boundary_notice: string
}

export interface IndicatorDefinition extends Record<string, unknown> {
  indicator_id: string
  indicator_name: string
  transport_domain: string
  definition: string
  methodology: string
  physical_unit: string
  geographic_scope: string
  temporal_resolution: string
  applicable_standards: string[]
  validation_rules: string[]
  known_limitations: string
  methodology_version: string
  synthetic_prototype_only: boolean
}

export interface AlertRuleRow extends Record<string, unknown> {
  id: string
  rule_code: string
  indicator_id: string
  transport_mode: string
  pollutant: string
  threshold_value: number
  unit: string
  averaging_period: string
  governing_reference: string
  geographic_scope: string
  rule_version: string
  severity: string
  explanation: string
  is_active: boolean
}

export interface AlertEventRow extends Record<string, unknown> {
  id: string
  rule_code: string
  transport_mode: string
  pollutant: string
  observed_value: number
  threshold_value: number
  unit: string
  severity: string
  provenance_class: string
  synthetic: boolean
  message: string
  triggered_by?: string | null
  created_at: string
}

export interface AuditLogRow extends Record<string, unknown> {
  id: string
  actor_id?: string | null
  action: string
  resource_type: string
  resource_id?: string | null
  details?: Record<string, unknown> | null
  ip_address?: string | null
  created_at: string
}

export interface ReportSummaryResponse {
  report_title: string
  generated_at: string
  generated_by?: string
  prototype_mode: boolean
  synthetic_data_only: boolean
  methodology_version: string
  summary: EmissionSummaryResponse
  limitations: string[]
}

export interface StataFileInfo {
  filename: string
  file_path: string
  file_size_bytes: number
  variable_count: number
  observation_count: number
  variable_names: string[]
  value_labels: Record<string, Record<string | number, string>>
  variable_labels: Record<string, string | null>
  data_types: Record<string, string>
}

export interface StataPreviewResponse {
  filename: string
  columns: string[]
  row_count: number
  preview: Record<string, unknown>[]
  boundary_notice: string
}

export interface StataIngestResponse {
  ingested: boolean
  filename: string
  records: number
  variables: string[]
  sha256_checksum?: string | null
  mongo_manifest_id?: string | null
  boundary_notice: string
}

export interface HealthStatus {
  status: string
  service: string
  version: string
  prototype_mode: boolean
  synthetic_data_only: boolean
  live_gov_db_access: boolean
  integrations?: Record<string, string>
}

export interface User {
  id?: string
  username: string
  role: string
  provider?: string
  prototype_mode: boolean
}

export interface AuthProvidersStatus {
  prototype_mode: boolean
  supabase_configured: boolean
  supabase_url?: string | null
  local_signup_enabled: boolean
  quick_email_login?: boolean
  password_policy: {
    min_length: number
    requires_upper_lower_digit: boolean
  }
}

export interface SignupPayload {
  email: string
  password: string
  username?: string
  full_name?: string
  provider: "auto" | "supabase" | "local"
  redirect_to?: string
}

export interface VerifyOtpResult {
  access_token: string
  token_type: string
  auth_provider: string
  type: string
  user: {
    id?: string
    username: string
    role: string
    provider?: string
  }
}

export interface SignupResult {
  access_token?: string | null
  token_type: string
  requires_email_confirmation: boolean
  already_registered?: boolean
  auth_provider: string
  user: {
    id?: string
    email: string
    username: string
    full_name?: string | null
    role: string
  }
  message: string
}

export async function calculateEmissions(
  request: EmissionCalculationRequest,
): Promise<EmissionCalculationResponse> {
  const response = await api.post("/emissions/calculate", request)
  return response.data
}

export async function calculateEvGridEmissions(
  request: EVGridCalculationRequest,
): Promise<EmissionCalculationResponse> {
  const response = await api.post("/emissions/calculate/ev-grid", request)
  return response.data
}

export async function createEmissionRecord(
  request: EmissionCalculationRequest,
): Promise<EmissionRecordCreateResponse> {
  const response = await api.post("/emissions/records", request)
  return response.data
}

export async function listEmissionRecords(params?: {
  mode?: string
  pollutant?: string
  reporting_period?: string
  limit?: number
  offset?: number
}): Promise<EmissionRecordRow[]> {
  const response = await api.get("/emissions/records", { params })
  return response.data
}

export async function getEmissionSummary(
  mode?: string,
): Promise<EmissionSummaryResponse> {
  const response = await api.get("/emissions/records/summary", {
    params: mode && mode !== "all" ? { mode } : undefined,
  })
  return response.data
}

export async function generateSyntheticDataset() {
  const response = await api.post("/emissions/synthetic/generate")
  return response.data
}

export async function listEmissionFactors(mode?: string) {
  const response = await api.get("/emissions/factors", {
    params: mode && mode !== "all" ? { mode } : undefined,
  })
  return response.data
}

export async function listIndicators(
  domain?: string,
): Promise<IndicatorDefinition[]> {
  const response = await api.get("/indicators", {
    params: domain && domain !== "all" ? { domain } : undefined,
  })
  return response.data
}

export async function listAlertRules(mode?: string): Promise<AlertRuleRow[]> {
  const response = await api.get("/alerts/rules", {
    params: mode && mode !== "all" ? { mode } : undefined,
  })
  return response.data
}

export async function evaluateAlerts(payload: {
  transport_mode: string
  pollutant: string
  observed_value: number
  unit?: string
  source_dataset?: string
}) {
  const response = await api.post("/alerts/evaluate", {
    unit: "g",
    source_dataset: "synthetic",
    ...payload,
  })
  return response.data
}

export async function listAlertEvents(limit = 50): Promise<AlertEventRow[]> {
  const response = await api.get("/alerts/events", { params: { limit } })
  return response.data
}

export async function getReportSummary(
  mode?: string,
): Promise<ReportSummaryResponse> {
  const response = await api.get("/reports/summary", {
    params: mode && mode !== "all" ? { mode } : undefined,
  })
  return response.data
}

export async function exportReportCsv(mode?: string): Promise<string> {
  const response = await api.get("/reports/export", {
    params: { format: "csv", ...(mode && mode !== "all" ? { mode } : {}) },
    responseType: "text",
  })
  return response.data
}

export async function exportReportJson(mode?: string): Promise<Record<string, unknown>> {
  const response = await api.get("/reports/export", {
    params: { format: "json", ...(mode && mode !== "all" ? { mode } : {}) },
  })
  return response.data
}

export async function listAuditLogs(limit = 50): Promise<AuditLogRow[]> {
  const response = await api.get("/audit/logs", { params: { limit } })
  return response.data
}

export async function listMyAuditLogs(limit = 50): Promise<AuditLogRow[]> {
  const response = await api.get("/audit/my-logs", { params: { limit } })
  return response.data
}

export async function healthCheck(): Promise<HealthStatus> {
  const response = await api.get("/health")
  return response.data
}

export async function login(username: string, password: string) {
  const formData = new URLSearchParams()
  formData.append("username", username)
  formData.append("password", password)
  const response = await api.post("/auth/token", formData, {
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
  })
  return response.data
}

export async function getAuthProviders(): Promise<AuthProvidersStatus> {
  const response = await api.get("/auth/providers")
  return response.data
}

export async function loginSupabase(payload: {
  email: string
  password: string
}) {
  const response = await api.post("/auth/supabase/login", payload)
  return response.data
}

export async function loginWithQuickEmail(email: string): Promise<{
  access_token: string
  token_type: string
  expires_in?: number | null
  auth_provider: string
  user: {
    id?: string
    sub?: string
    username: string
    email?: string
    role: string
    provider?: string
  }
}> {
  const response = await api.post("/auth/quick-email", { email })
  return response.data
}

export async function signupAccount(payload: SignupPayload): Promise<SignupResult> {
  const response = await api.post("/auth/signup", payload)
  return response.data
}

export async function resendConfirmation(payload: {
  email: string
  redirect_to?: string
}): Promise<{ sent: boolean; message: string }> {
  const response = await api.post("/auth/resend", payload)
  return response.data
}

export async function recoverPassword(payload: {
  email: string
  redirect_to?: string
}): Promise<{ sent: boolean; message: string }> {
  const response = await api.post("/auth/recover", payload)
  return response.data
}

export async function verifyEmailOtp(payload: {
  token_hash: string
  type: string
}): Promise<VerifyOtpResult> {
  const response = await api.post("/auth/verify", payload)
  return response.data
}

export async function updatePassword(
  password: string,
): Promise<{ updated: boolean; message: string }> {
  const response = await api.post("/auth/update-password", { password })
  return response.data
}

export async function getMe(): Promise<User> {
  const response = await api.get("/auth/me")
  return response.data
}

export async function listStataFiles(): Promise<string[]> {
  const response = await api.get("/stata/files")
  return response.data
}

export async function getStataFileInfo(filename: string): Promise<StataFileInfo> {
  const response = await api.get(`/stata/files/${encodeURIComponent(filename)}/info`)
  return response.data
}

export async function previewStataFile(
  filename: string,
  limit = 10,
): Promise<StataPreviewResponse> {
  const response = await api.get(
    `/stata/files/${encodeURIComponent(filename)}/preview`,
    {
      params: { limit },
    },
  )
  return response.data
}

export async function uploadStataFile(file: File): Promise<StataIngestResponse> {
  const formData = new FormData()
  formData.append("file", file)
  const response = await api.post("/stata/upload", formData, {
    headers: { "Content-Type": "multipart/form-data" },
  })
  return response.data
}

export type TransportModeFilter = "all" | "road" | "aviation" | "maritime"

export interface IndiaStateProperties {
  state_name: string
  region: string
  road_emissions_kt: number
  aviation_emissions_kt: number
  maritime_emissions_kt: number
  total_emissions_kt: number
  ev_share_pct: number
  data_basis?: string
  provenance_class: string
  methodology_version: string
  synthetic: boolean
  active_mode: TransportModeFilter
  active_emissions_kt: number
  extrusion_height_m: number
}

export interface IndiaStatesGeoJSONResponse {
  type: "FeatureCollection"
  features: Array<{
    type: "Feature"
    id?: string
    properties: IndiaStateProperties
    geometry: {
      type: "Polygon" | "MultiPolygon"
      coordinates: unknown
    }
  }>
  summary: {
    state_count: number
    mode: TransportModeFilter
    region: string
    road_kt: number
    aviation_kt: number
    maritime_kt: number
    total_kt: number
    provenance_class: string
    synthetic: boolean
  }
  geojson_boundary_note?: string
  boundary_notice: string
}

export interface IndiaHubProperties {
  id: string
  name: string
  state: string
  mode: "road" | "aviation" | "maritime"
  lon: number
  lat: number
  intensity_kt: number
  provenance_class: string
  synthetic: boolean
}

export interface IndiaNetworkGeoJSONResponse {
  hubs: {
    type: "FeatureCollection"
    features: Array<{
      type: "Feature"
      id?: string
      properties: IndiaHubProperties
      geometry: { type: "Point"; coordinates: [number, number] }
    }>
  }
  corridors: {
    type: "FeatureCollection"
    features: Array<{
      type: "Feature"
      id?: string
      properties: {
        id: string
        name: string
        mode: "road" | "aviation" | "maritime"
        provenance_class: string
        synthetic: boolean
      }
      geometry: { type: "LineString"; coordinates: [number, number][] }
    }>
  }
  mode: TransportModeFilter
  boundary_notice: string
}

export interface IndiaStateDetailResponse extends IndiaStateProperties {
  hubs: IndiaHubProperties[]
  geojson_boundary_note?: string
  boundary_notice: string
}

export async function getIndiaStatesGeoJSON(
  mode: TransportModeFilter = "all",
  region?: string,
): Promise<IndiaStatesGeoJSONResponse> {
  const response = await api.get("/geospatial/india/states", {
    params: { mode, ...(region && region !== "all" ? { region } : {}) },
  })
  return response.data
}

export async function getIndiaNetworkGeoJSON(
  mode: TransportModeFilter = "all",
): Promise<IndiaNetworkGeoJSONResponse> {
  const response = await api.get("/geospatial/india/network", {
    params: { mode },
  })
  return response.data
}

export async function getIndiaStateDetail(
  stateName: string,
): Promise<IndiaStateDetailResponse> {
  const response = await api.get(
    `/geospatial/india/states/${encodeURIComponent(stateName)}`,
  )
  return response.data
}
