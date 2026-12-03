// Frontend TypeScript types for NTEIS prototype

export type TransportMode = "road" | "aviation" | "maritime"
export type ProvenanceClass = "MEASURED" | "ESTIMATED" | "MODELLED"
export type FuelCategory =
  | "petrol"
  | "diesel"
  | "CNG"
  | "CBG"
  | "hybrid"
  | "electric"

export interface EmissionRecord {
  id: string
  transport_mode: TransportMode
  vehicle_category?: string
  fuel_category?: FuelCategory
  distance_km?: number
  fuel_consumed_l?: number
  pollutant: string
  emission_value: number
  emission_unit: string
  provenance_class: ProvenanceClass
  methodology_version: string
  reporting_period: string
  source_dataset: string
  calculation_timestamp: string
  quality_validation_status: string
}

export interface HealthStatus {
  status: string
  service: string
  version: string
  prototype_mode: boolean
  synthetic_data_only: boolean
  live_gov_db_access: boolean
}

export interface SyntheticDataset {
  road: EmissionRecord[]
  aviation: EmissionRecord[]
  maritime: EmissionRecord[]
}
