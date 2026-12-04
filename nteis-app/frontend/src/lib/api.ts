import axios, { AxiosInstance, InternalAxiosRequestConfig } from "axios"

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "/api/v1"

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

// Response error handling
api.interceptors.response.use(
  (response) => response,
  (error) => {
    const requestUrl = String(error.config?.url || "")
    const isAuthRequest = requestUrl.includes("/auth/token")
    if (error.response?.status === 401 && !isAuthRequest) {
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
  boundary_notice: string
}

export interface HealthStatus {
  status: string
  service: string
  version: string
  prototype_mode: boolean
  synthetic_data_only: boolean
  live_gov_db_access: boolean
}

export interface User {
  username: string
  role: string
  prototype_mode: boolean
}

export async function calculateEmissions(
  request: EmissionCalculationRequest,
): Promise<EmissionCalculationResponse> {
  const response = await api.post("/emissions/calculate", request)
  return response.data
}

export async function generateSyntheticDataset() {
  const response = await api.post("/emissions/synthetic/generate")
  return response.data
}

export async function listEmissionFactors() {
  const response = await api.get("/emissions/factors")
  return response.data
}

export async function healthCheck() {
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
