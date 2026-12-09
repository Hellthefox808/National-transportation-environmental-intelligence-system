import { createHash } from "node:crypto"
import indiaStatesRaw from "@/data/india_states.json"

export const METHODOLOGY_VERSION = "v1.0-2026"
export const ALLOWED_SYNTHETIC_DATASETS = new Set([
  "synthetic",
  "synthetic_prototype_v0.1",
])
export const GHG_POLLUTANTS = new Set(["CO2", "CH4", "N2O"])

export const EMISSION_BOUNDARY_NOTICE =
  "Result is ESTIMATED, not MEASURED. " +
  "Not conclusive evidence of legal violations. " +
  "Synthetic prototype data only."

export const GEOSPATIAL_BOUNDARY_NOTICE =
  "PROTOTYPE v0.1 — Synthetic Geospatial Estimates Only. " +
  "Not an approved Government of India system or official boundary survey."

export const GEOJSON_BOUNDARY_NOTE =
  "Uses a simplified pre-2020 36-feature boundary file (Daman & Diu and Dadra & Nagar " +
  "Haveli separate; Ladakh combined in Jammu & Kashmir); illustrative prototype only."

export const ALERT_BOUNDARY_NOTICE =
  "Prototype informational thresholds only. Not an official regulatory warning, " +
  "legal compliance notice, or automated enforcement action."

export const REPORT_LIMITATIONS = [
  "All values are synthetic prototype estimates (ESTIMATED), not direct physical measurements.",
  "No live integration with VAHAN, SARATHI, PUCC, DGCA, DG Shipping, Sagar Setu, or CPCB.",
  "CO2 (GHG) and local air pollutants (NOx, PM, SOx, HC, CO) are never combined into one score.",
  "Not conclusive evidence of legal violations or regulatory compliance.",
]

const VEHICLE_KEY_MAP: Record<string, string> = {
  "two-wheeler": "two_wheeler",
  "three-wheeler": "three_wheeler",
  "passenger car": "car",
  "light commercial vehicle": "lcv",
  "heavy commercial vehicle": "hcv",
  bus: "bus",
}

const FUEL_KEY_MAP: Record<string, string> = {
  petrol: "petrol",
  E20: "E20",
  e20: "E20",
  diesel: "diesel",
  CNG: "CNG",
  CBG: "CBG",
  hybrid: "hybrid",
  electric: "EV",
}

export const DEFAULT_FACTORS: Record<string, Record<string, number>> = {
  road_petrol_car: { CO2: 120.0, NOx: 0.05, PM: 0.01 },
  road_diesel_car: { CO2: 115.0, NOx: 0.12, PM: 0.02 },
  road_cng_car: { CO2: 105.0, NOx: 0.06, PM: 0.005 },
  road_ev_car: { CO2: 0.0, NOx: 0.0, PM: 0.0 },
  road_petrol_two_wheeler: { CO2: 55.0, NOx: 0.02, PM: 0.005 },
  road_diesel_bus: { CO2: 850.0, NOx: 3.5, PM: 0.15 },
  road_diesel_hcv: { CO2: 650.0, NOx: 2.8, PM: 0.12 },
  road_petrol_lcv: { CO2: 160.0, NOx: 0.08, PM: 0.015 },
  road_cbg_car: { CO2: 100.0, NOx: 0.05, PM: 0.004 },
  road_cbg_two_wheeler: { CO2: 50.0, NOx: 0.015, PM: 0.003 },
  road_cbg_bus: { CO2: 800.0, NOx: 3.0, PM: 0.1 },
  road_petrol_bus: { CO2: 900.0, NOx: 0.6, PM: 0.05 },
  road_diesel_lcv: { CO2: 220.0, NOx: 0.4, PM: 0.03 },
  road_diesel_two_wheeler: { CO2: 60.0, NOx: 0.03, PM: 0.008 },
  road_cng_bus: { CO2: 820.0, NOx: 0.5, PM: 0.02 },
  road_cng_lcv: { CO2: 180.0, NOx: 0.07, PM: 0.008 },
  road_hybrid_car: { CO2: 90.0, NOx: 0.04, PM: 0.008 },
  road_ev_two_wheeler: { CO2: 0.0, NOx: 0.0, PM: 0.0 },
  road_ev_bus: { CO2: 0.0, NOx: 0.0, PM: 0.0 },
  road_petrol_three_wheeler: { CO2: 65.0, NOx: 0.03, PM: 0.006 },
  road_diesel_three_wheeler: { CO2: 62.0, NOx: 0.05, PM: 0.008 },
  road_cng_three_wheeler: { CO2: 60.0, NOx: 0.02, PM: 0.004 },
  road_e20_car: { CO2: 108.0, NOx: 0.045, PM: 0.009 },
  road_e20_two_wheeler: { CO2: 50.0, NOx: 0.018, PM: 0.004 },
  road_e20_three_wheeler: { CO2: 58.0, NOx: 0.025, PM: 0.005 },
  aviation_domestic: { CO2: 90.0, NOx: 0.25, HC: 0.01, CO: 0.02 },
  aviation_international: { CO2: 95.0, NOx: 0.28, HC: 0.012, CO: 0.022 },
  maritime_coastal: { CO2: 12.0, SOx: 0.05, NOx: 0.15, PM: 0.01 },
  maritime_international: { CO2: 14.0, SOx: 0.06, NOx: 0.18, PM: 0.012 },
}

export function round4(n: number): number {
  return Math.round(n * 10000) / 10000
}

export function calculateEmission(input: {
  transport_mode: string
  vehicle_category?: string
  fuel_category?: string
  distance_km: number
  is_international?: boolean
  pollutant: string
}) {
  const {
    transport_mode,
    vehicle_category = "passenger car",
    fuel_category = "petrol",
    distance_km,
    is_international = false,
    pollutant,
  } = input

  if (!Number.isFinite(distance_km) || distance_km < 0) {
    throw new Error("distance_km must be a finite non-negative number.")
  }

  if (transport_mode === "road") {
    const vehicleKey =
      VEHICLE_KEY_MAP[vehicle_category.toLowerCase()] ||
      vehicle_category.toLowerCase().replaceAll(" ", "_")
    const fuelKey =
      FUEL_KEY_MAP[fuel_category] ||
      FUEL_KEY_MAP[fuel_category.toLowerCase()] ||
      FUEL_KEY_MAP[fuel_category.toUpperCase()] ||
      fuel_category
    const key = `road_${fuelKey.toLowerCase()}_${vehicleKey}`
    const factors = DEFAULT_FACTORS[key] || {}
    if (!(pollutant in factors)) {
      throw new Error(
        `No emission factor for ${key} / ${pollutant}. Available: ${Object.keys(factors).join(", ")}`,
      )
    }
    const factorValue = factors[pollutant]
    const isEv = fuelKey.toLowerCase() === "ev"
    const value = isEv && pollutant === "CO2" ? 0.0 : round4(factorValue * distance_km)
    return {
      emission_value: value,
      emission_unit: "g",
      provenance_class: "ESTIMATED",
      methodology_version: METHODOLOGY_VERSION,
      notes:
        isEv && pollutant === "CO2"
          ? "EV tailpipe CO2 = 0. Grid-adjusted emissions tracked separately."
          : undefined,
      calculation_inputs: {
        vehicle_category,
        fuel_category,
        distance_km,
        pollutant,
        factor_g_per_km: factorValue,
      },
    }
  }

  if (transport_mode === "aviation") {
    const key = is_international ? "aviation_international" : "aviation_domestic"
    const factors = DEFAULT_FACTORS[key] || {}
    if (!(pollutant in factors)) {
      throw new Error(`No emission factor for ${key} / ${pollutant}.`)
    }
    const factorValue = factors[pollutant]
    return {
      emission_value: round4(factorValue * distance_km),
      emission_unit: "g",
      provenance_class: "ESTIMATED",
      methodology_version: METHODOLOGY_VERSION,
      notes: "Operational estimate. Not a CORSIA regulatory reporting figure.",
      calculation_inputs: {
        flight_distance_km: distance_km,
        is_international,
        pollutant,
        factor_g_per_km: factorValue,
        corsia_eligible: null,
      },
    }
  }

  if (transport_mode === "maritime") {
    const key = is_international ? "maritime_international" : "maritime_coastal"
    const factors = DEFAULT_FACTORS[key] || {}
    if (!(pollutant in factors)) {
      throw new Error(`No emission factor for ${key} / ${pollutant}.`)
    }
    const factorValue = factors[pollutant]
    return {
      emission_value: round4(factorValue * distance_km),
      emission_unit: "g",
      provenance_class: "ESTIMATED",
      methodology_version: METHODOLOGY_VERSION,
      notes: "Estimate. Regulatory metrics (EEXI/CII) calculated separately per IMO/MARPOL.",
      calculation_inputs: {
        voyage_distance_km: distance_km,
        is_international,
        pollutant,
        factor_g_per_km: factorValue,
      },
    }
  }

  throw new Error(`Unknown transport_mode: ${transport_mode}`)
}

export function calculateEvGrid(input: {
  electricity_kwh: number
  grid_emission_factor_g_per_kwh: number
}) {
  const { electricity_kwh, grid_emission_factor_g_per_kwh } = input
  if (!Number.isFinite(electricity_kwh) || electricity_kwh < 0) {
    throw new Error("electricity_kwh must be a finite non-negative number.")
  }
  if (
    !Number.isFinite(grid_emission_factor_g_per_kwh) ||
    grid_emission_factor_g_per_kwh < 0
  ) {
    throw new Error(
      "grid_emission_factor_g_per_kwh must be a finite non-negative number.",
    )
  }
  return {
    emission_value: round4(electricity_kwh * grid_emission_factor_g_per_kwh),
    emission_unit: "g CO2",
    provenance_class: "ESTIMATED",
    methodology_version: METHODOLOGY_VERSION,
    notes: "Grid-adjusted electricity emissions. NOT tailpipe emissions. EV tailpipe = 0.",
    calculation_inputs: {
      electricity_kwh,
      grid_emission_factor_g_per_kwh,
    },
  }
}

export function listFallbackFactors(mode?: string | null, pollutant?: string | null) {
  const rows: Array<Record<string, unknown>> = []
  for (const [key, pollutants] of Object.entries(DEFAULT_FACTORS)) {
    const parts = key.split("_")
    const tMode = parts[0]
    const fuelCat =
      tMode === "road"
        ? parts[1]
        : tMode === "aviation"
          ? "jet_fuel"
          : "marine_fuel"
    const vehicleCat =
      tMode === "road" ? parts.slice(2).join(" ") : parts.slice(1).join("_")

    if (mode && tMode !== mode.toLowerCase()) continue
    for (const [pol, value] of Object.entries(pollutants)) {
      if (pollutant && pol.toLowerCase() !== pollutant.toLowerCase()) continue
      rows.push({
        id: key,
        transport_mode: tMode,
        vehicle_category: vehicleCat || null,
        fuel_category: fuelCat,
        pollutant: pol,
        value,
        unit: "g/km",
        methodology_version: METHODOLOGY_VERSION,
        emission_factor_version: METHODOLOGY_VERSION,
        source: "synthetic_prototype_registry",
        effective_from: "2026-01-01T00:00:00Z",
        effective_to: null,
      })
    }
  }
  return rows
}

export const INDICATOR_REGISTRY = [
  {
    indicator_id: "IND-RD-CO2-TTW",
    indicator_name: "Road Tailpipe CO2 Emissions (TTW)",
    transport_domain: "road",
    definition:
      "Direct tailpipe carbon dioxide estimated from activity distance and vehicle/fuel factor. EV tailpipe CO2 is strictly 0.",
    methodology: "Deterministic activity_distance_km * factor_g_per_km (TTW)",
    physical_unit: "g",
    geographic_scope: "India Synthetic Road Corridors",
    temporal_resolution: "Per trip / reporting period (YYYY-MM or YYYY-Qn)",
    applicable_standards: ["CMVR Rule 125H context", "UNFCCC BTR ETF"],
    validation_rules: [
      "distance_km >= 0",
      "source_dataset in {'synthetic', 'synthetic_prototype_v0.1'}",
      "electric vehicle tailpipe CO2 == 0",
    ],
    known_limitations:
      "Uses prototype synthetic factors; does not reflect live VAHAN fleet or real-world driving cycle telemetry.",
    methodology_version: METHODOLOGY_VERSION,
    synthetic_prototype_only: true,
  },
  {
    indicator_id: "IND-RD-EV-GRID",
    indicator_name: "EV Upstream Grid-Adjusted CO2 Emissions",
    transport_domain: "road",
    definition:
      "Indirect electricity generation CO2 associated with EV charging; tracked separately and never labelled as tailpipe emissions.",
    methodology: "Deterministic electricity_kwh * grid_emission_factor_g_per_kwh",
    physical_unit: "g CO2",
    geographic_scope: "Regional / Grid Prototype Scope",
    temporal_resolution: "Per charging session / reporting period",
    applicable_standards: ["UNFCCC BTR Upstream Allocation"],
    validation_rules: [
      "electricity_kwh >= 0",
      "grid_emission_factor_g_per_kwh >= 0",
    ],
    known_limitations:
      "Requires user-supplied grid emission factor; not wired to live CEA dispatch feeds.",
    methodology_version: METHODOLOGY_VERSION,
    synthetic_prototype_only: true,
  },
  {
    indicator_id: "IND-RD-LOCAL-NOX-PM",
    indicator_name: "Road Local Air Pollutants (NOx, PM)",
    transport_domain: "road",
    definition:
      "Nitrogen oxides (NOx) and particulate matter (PM) tailpipe estimates; tracked separately from CO2 and never combined into a single composite score.",
    methodology: "Deterministic activity_distance_km * pollutant_factor_g_per_km",
    physical_unit: "g",
    geographic_scope: "India Synthetic Road Corridors",
    temporal_resolution: "Per trip / reporting period",
    applicable_standards: ["CPCB Ambient Air Context (non-regulatory)"],
    validation_rules: ["pollutant in {'NOx', 'PM'}", "distance_km >= 0"],
    known_limitations:
      "Synthetic prototype factors only; not ambient sensor measurements.",
    methodology_version: METHODOLOGY_VERSION,
    synthetic_prototype_only: true,
  },
  {
    indicator_id: "IND-AV-CO2-OPS",
    indicator_name: "Aviation Operational CO2 & Non-CO2 Estimate",
    transport_domain: "aviation",
    definition:
      "Operational estimate for domestic vs. international flight distance across CO2, NOx, HC, and CO. Operational estimates are separate from CORSIA figures.",
    methodology: "Deterministic flight_distance_km * scope_factor_g_per_km",
    physical_unit: "g",
    geographic_scope: "Indian Airport Trunks (Synthetic)",
    temporal_resolution: "Per flight leg / reporting period",
    applicable_standards: ["ICAO CORSIA State-Pair Scope Distinction"],
    validation_rules: ["flight_distance_km >= 0", "is_international boolean"],
    known_limitations:
      "Does not evaluate CORSIA state-pair exemptions or live DGCA flight telemetry.",
    methodology_version: METHODOLOGY_VERSION,
    synthetic_prototype_only: true,
  },
  {
    indicator_id: "IND-MA-VOY-EMISSIONS",
    indicator_name: "Maritime Voyage Emissions (CO2, SOx, NOx, PM)",
    transport_domain: "maritime",
    definition:
      "Coastal vs. international voyage estimates keeping GHG (CO2) separate from SOx, NOx, and PM; distinct from IMO EEXI/CII regulatory ratings.",
    methodology: "Deterministic voyage_distance_km * lane_factor_g_per_km",
    physical_unit: "g",
    geographic_scope: "Indian Ports & Coastal Shipping Lanes (Synthetic)",
    temporal_resolution: "Per voyage / reporting period",
    applicable_standards: ["IMO MARPOL Annex VI / EEXI / CII Context"],
    validation_rules: ["voyage_distance_km >= 0", "synthetic IMO IDs only"],
    known_limitations:
      "No live AIS or Port Community System feeds; synthetic port corridor approximations.",
    methodology_version: METHODOLOGY_VERSION,
    synthetic_prototype_only: true,
  },
]

export const DEFAULT_ALERT_RULES = [
  {
    id: "30000000-0000-4000-8000-000000000001",
    rule_code: "PROTO-ROAD-CO2-TRIP",
    indicator_id: "IND-RD-CO2-TTW",
    transport_mode: "road",
    pollutant: "CO2",
    threshold_value: 250000.0,
    unit: "g",
    averaging_period: "per_trip_record",
    governing_reference: "NTEIS v0.1 Informational Prototype Benchmark (non-regulatory)",
    geographic_scope: "All India Synthetic Corridors",
    rule_version: METHODOLOGY_VERSION,
    severity: "warning",
    explanation:
      "Flags synthetic single-trip road CO2 estimates exceeding 250 kg for analyst review. Informational only; not a regulatory limit.",
    is_active: true,
  },
  {
    id: "30000000-0000-4000-8000-000000000002",
    rule_code: "PROTO-MAR-SOX-VOYAGE",
    indicator_id: "IND-MA-VOY-EMISSIONS",
    transport_mode: "maritime",
    pollutant: "SOx",
    threshold_value: 150.0,
    unit: "g",
    averaging_period: "per_voyage_record",
    governing_reference:
      "NTEIS v0.1 Informational Prototype Reference (MARPOL Annex VI context, non-regulatory)",
    geographic_scope: "Coastal & International Prototype Lanes",
    rule_version: METHODOLOGY_VERSION,
    severity: "advisory",
    explanation:
      "Flags synthetic maritime SOx voyage estimates exceeding 150 g for analyst inspection. Not an IMO/MARPOL enforcement determination.",
    is_active: true,
  },
  {
    id: "30000000-0000-4000-8000-000000000003",
    rule_code: "PROTO-AVI-NOX-LEG",
    indicator_id: "IND-AV-CO2-OPS",
    transport_mode: "aviation",
    pollutant: "NOx",
    threshold_value: 500.0,
    unit: "g",
    averaging_period: "per_flight_record",
    governing_reference: "NTEIS v0.1 Informational Prototype Reference (non-regulatory)",
    geographic_scope: "Domestic & International Prototype Trunks",
    rule_version: METHODOLOGY_VERSION,
    severity: "advisory",
    explanation:
      "Flags synthetic aviation NOx flight estimates exceeding 500 g for review. Operational estimate only; not a CORSIA compliance determination.",
    is_active: true,
  },
]

const STATE_REGIONS: Record<string, string> = {
  "Jammu & Kashmir": "North",
  "Himachal Pradesh": "North",
  Punjab: "North",
  Chandigarh: "North",
  Uttarakhand: "North",
  Haryana: "North",
  "Delhi (NCT)": "North",
  Rajasthan: "North",
  "Uttar Pradesh": "North",
  Bihar: "East",
  Jharkhand: "East",
  "West Bengal": "East",
  Odisha: "East",
  Sikkim: "Northeast",
  "Arunachal Pradesh": "Northeast",
  Nagaland: "Northeast",
  Manipur: "Northeast",
  Mizoram: "Northeast",
  Tripura: "Northeast",
  Meghalaya: "Northeast",
  Assam: "Northeast",
  "Madhya Pradesh": "Central",
  Chhattisgarh: "Central",
  Gujarat: "West",
  Maharashtra: "West",
  Goa: "West",
  "Daman & Diu": "West",
  "Dadra & Nagar Haveli": "West",
  "Andhra Pradesh": "South",
  Telangana: "South",
  Karnataka: "South",
  Kerala: "South",
  "Tamil Nadu": "South",
  Puducherry: "South",
  "Andaman & Nicobar Island": "Islands",
  Lakshadweep: "Islands",
}

const STATE_BASELINES: Record<
  string,
  { road: number; aviation: number; maritime: number; ev_share: number }
> = {
  Maharashtra: { road: 42800.0, aviation: 8450.0, maritime: 6120.0, ev_share: 6.4 },
  "Uttar Pradesh": { road: 39400.0, aviation: 2840.0, maritime: 0.0, ev_share: 5.8 },
  "Tamil Nadu": { road: 31200.0, aviation: 4120.0, maritime: 4890.0, ev_share: 6.1 },
  Gujarat: { road: 29600.0, aviation: 2650.0, maritime: 7420.0, ev_share: 5.2 },
  Karnataka: { road: 27900.0, aviation: 5320.0, maritime: 1450.0, ev_share: 7.5 },
  "Delhi (NCT)": { road: 18600.0, aviation: 9850.0, maritime: 0.0, ev_share: 11.2 },
  Rajasthan: { road: 24100.0, aviation: 1950.0, maritime: 0.0, ev_share: 4.1 },
  "West Bengal": { road: 21500.0, aviation: 3410.0, maritime: 3120.0, ev_share: 4.4 },
  "Andhra Pradesh": { road: 19800.0, aviation: 1720.0, maritime: 3950.0, ev_share: 4.6 },
  Telangana: { road: 18400.0, aviation: 3890.0, maritime: 0.0, ev_share: 6.2 },
  "Madhya Pradesh": { road: 20300.0, aviation: 1240.0, maritime: 0.0, ev_share: 3.8 },
  Kerala: { road: 15200.0, aviation: 2980.0, maritime: 2340.0, ev_share: 7.1 },
  Haryana: { road: 16900.0, aviation: 420.0, maritime: 0.0, ev_share: 5.4 },
  Punjab: { road: 14800.0, aviation: 980.0, maritime: 0.0, ev_share: 4.3 },
  Bihar: { road: 15600.0, aviation: 890.0, maritime: 0.0, ev_share: 3.5 },
  Odisha: { road: 12900.0, aviation: 910.0, maritime: 2980.0, ev_share: 3.9 },
  Assam: { road: 8400.0, aviation: 1420.0, maritime: 0.0, ev_share: 3.2 },
  Jharkhand: { road: 10200.0, aviation: 640.0, maritime: 0.0, ev_share: 3.4 },
  Chhattisgarh: { road: 9800.0, aviation: 520.0, maritime: 0.0, ev_share: 3.1 },
  Uttarakhand: { road: 5900.0, aviation: 480.0, maritime: 0.0, ev_share: 4.5 },
  "Himachal Pradesh": { road: 4300.0, aviation: 240.0, maritime: 0.0, ev_share: 4.2 },
  "Jammu & Kashmir": { road: 5100.0, aviation: 1120.0, maritime: 0.0, ev_share: 3.6 },
  Goa: { road: 2150.0, aviation: 1480.0, maritime: 1180.0, ev_share: 6.9 },
}

export const TRANSPORT_HUBS = [
  { id: "HUB-RD-DEL", name: "Delhi NCR Freight & Transit Hub", state: "Delhi (NCT)", mode: "road", lon: 77.209, lat: 28.614, intensity_kt: 18600.0 },
  { id: "HUB-RD-MUM", name: "Mumbai Metropolitan Corridor", state: "Maharashtra", mode: "road", lon: 72.878, lat: 19.076, intensity_kt: 16400.0 },
  { id: "HUB-RD-BLR", name: "Bengaluru Ring & IT Corridor", state: "Karnataka", mode: "road", lon: 77.595, lat: 12.972, intensity_kt: 12800.0 },
  { id: "HUB-RD-HYD", name: "Hyderabad ORR Logistics Node", state: "Telangana", mode: "road", lon: 78.487, lat: 17.385, intensity_kt: 10500.0 },
  { id: "HUB-RD-AMD", name: "Ahmedabad-Vadodara Expressway", state: "Gujarat", mode: "road", lon: 72.571, lat: 23.023, intensity_kt: 11200.0 },
  { id: "HUB-RD-JAI", name: "Jaipur NH-48 Freight Spine", state: "Rajasthan", mode: "road", lon: 75.787, lat: 26.912, intensity_kt: 8900.0 },
  { id: "HUB-RD-LKO", name: "Lucknow-Kanpur Express Node", state: "Uttar Pradesh", mode: "road", lon: 80.946, lat: 26.847, intensity_kt: 9700.0 },
  { id: "HUB-RD-NGP", name: "Nagpur Zero-Mile Multimodal Hub", state: "Maharashtra", mode: "road", lon: 79.088, lat: 21.146, intensity_kt: 8200.0 },
  { id: "HUB-RD-GAU", name: "Guwahati Northeast Gateway", state: "Assam", mode: "road", lon: 91.736, lat: 26.144, intensity_kt: 4600.0 },
  { id: "HUB-AV-DEL", name: "Indira Gandhi Intl (DEL)", state: "Delhi (NCT)", mode: "aviation", lon: 77.1, lat: 28.556, intensity_kt: 9850.0 },
  { id: "HUB-AV-BOM", name: "Chhatrapati Shivaji Intl (BOM)", state: "Maharashtra", mode: "aviation", lon: 72.868, lat: 19.089, intensity_kt: 8150.0 },
  { id: "HUB-AV-BLR", name: "Kempegowda Intl (BLR)", state: "Karnataka", mode: "aviation", lon: 77.706, lat: 13.199, intensity_kt: 5320.0 },
  { id: "HUB-AV-MAA", name: "Chennai Intl (MAA)", state: "Tamil Nadu", mode: "aviation", lon: 80.171, lat: 12.994, intensity_kt: 4120.0 },
  { id: "HUB-AV-HYD", name: "Rajiv Gandhi Intl (HYD)", state: "Telangana", mode: "aviation", lon: 78.429, lat: 17.24, intensity_kt: 3890.0 },
  { id: "HUB-AV-CCU", name: "Netaji Subhas Chandra Bose (CCU)", state: "West Bengal", mode: "aviation", lon: 88.447, lat: 22.655, intensity_kt: 3410.0 },
  { id: "HUB-AV-COK", name: "Cochin Intl (COK)", state: "Kerala", mode: "aviation", lon: 76.402, lat: 10.152, intensity_kt: 2480.0 },
  { id: "HUB-MA-JNPT", name: "JNPT / Nhava Sheva Port", state: "Maharashtra", mode: "maritime", lon: 72.949, lat: 18.95, intensity_kt: 5400.0 },
  { id: "HUB-MA-MUN", name: "Mundra Deepwater Port", state: "Gujarat", mode: "maritime", lon: 69.721, lat: 22.742, intensity_kt: 5120.0 },
  { id: "HUB-MA-MAA", name: "Chennai & Ennore Port Complex", state: "Tamil Nadu", mode: "maritime", lon: 80.299, lat: 13.098, intensity_kt: 3980.0 },
  { id: "HUB-MA-VTZ", name: "Visakhapatnam Port", state: "Andhra Pradesh", mode: "maritime", lon: 83.285, lat: 17.686, intensity_kt: 3950.0 },
  { id: "HUB-MA-PAR", name: "Paradip Maritime Terminal", state: "Odisha", mode: "maritime", lon: 86.67, lat: 20.265, intensity_kt: 2980.0 },
  { id: "HUB-MA-COK", name: "Cochin Vallarpadam Terminal", state: "Kerala", mode: "maritime", lon: 76.245, lat: 9.967, intensity_kt: 2340.0 },
  { id: "HUB-MA-HAL", name: "Kolkata-Haldia Dock System", state: "West Bengal", mode: "maritime", lon: 88.06, lat: 22.025, intensity_kt: 3120.0 },
]

const CORRIDOR_DEFS = [
  { id: "COR-RD-GQ-W", name: "Golden Quadrilateral West (DEL-JAI-AMD-MUM)", mode: "road", points: [[77.209, 28.614], [75.787, 26.912], [72.571, 23.023], [72.878, 19.076]] },
  { id: "COR-RD-GQ-S", name: "Golden Quadrilateral South (MUM-BLR-MAA)", mode: "road", points: [[72.878, 19.076], [77.595, 12.972], [80.271, 13.083]] },
  { id: "COR-RD-NS", name: "North-South Freight Spine (DEL-NGP-HYD-BLR)", mode: "road", points: [[77.209, 28.614], [79.088, 21.146], [78.487, 17.385], [77.595, 12.972]] },
  { id: "COR-RD-EAST", name: "Eastern Express Spine (DEL-LKO-CCU-GAU)", mode: "road", points: [[77.209, 28.614], [80.946, 26.847], [88.364, 22.573], [91.736, 26.144]] },
  { id: "COR-AV-DEL-BOM", name: "DEL <-> BOM Air Trunk", mode: "aviation", points: [[77.1, 28.556], [72.868, 19.089]] },
  { id: "COR-AV-DEL-BLR", name: "DEL <-> BLR Air Trunk", mode: "aviation", points: [[77.1, 28.556], [77.706, 13.199]] },
  { id: "COR-AV-DEL-CCU", name: "DEL <-> CCU Air Trunk", mode: "aviation", points: [[77.1, 28.556], [88.447, 22.655]] },
  { id: "COR-AV-BOM-BLR", name: "BOM <-> BLR Air Trunk", mode: "aviation", points: [[72.868, 19.089], [77.706, 13.199]] },
  { id: "COR-AV-BOM-MAA", name: "BOM <-> MAA Air Trunk", mode: "aviation", points: [[72.868, 19.089], [80.171, 12.994]] },
  { id: "COR-AV-HYD-CCU", name: "HYD <-> CCU Air Trunk", mode: "aviation", points: [[78.429, 17.24], [88.447, 22.655]] },
  { id: "COR-MA-WEST", name: "West Coast Shipping Lane (MUN-JNPT-COK)", mode: "maritime", points: [[69.721, 22.742], [71.2, 20.1], [72.949, 18.95], [74.1, 14.5], [76.245, 9.967]] },
  { id: "COR-MA-CAPE", name: "Peninsular Coastal Connector (COK-MAA)", mode: "maritime", points: [[76.245, 9.967], [77.55, 7.8], [80.4, 10.6], [80.299, 13.098]] },
  { id: "COR-MA-EAST", name: "East Coast Shipping Lane (MAA-VTZ-PAR-HAL)", mode: "maritime", points: [[80.299, 13.098], [83.285, 17.686], [86.67, 20.265], [88.06, 22.025]] },
]

const ISLAND_MARITIME_STATES = new Set([
  "Puducherry",
  "Daman & Diu",
  "Andaman & Nicobar Island",
  "Lakshadweep",
])

interface GeoJsonCollectionRaw {
  type: string
  features: Array<{
    type: string
    properties: { state_name: string }
    geometry: unknown
  }>
}

function deterministicStateMetrics(stateName: string) {
  let road = 0
  let aviation = 0
  let maritime = 0
  let evShare = 0
  let dataBasis = "synthetic_baseline"

  if (stateName in STATE_BASELINES) {
    const base = STATE_BASELINES[stateName]
    road = base.road
    aviation = base.aviation
    maritime = base.maritime
    evShare = base.ev_share
  } else {
    const hex = createHash("sha256").update(stateName, "utf8").digest("hex").slice(0, 8)
    const digest = Number.parseInt(hex, 16)
    road = Math.round((900 + (digest % 3400)) * 10) / 10
    aviation = Math.round((120 + ((digest >> 4) % 620)) * 10) / 10
    maritime = ISLAND_MARITIME_STATES.has(stateName)
      ? Math.round(((digest >> 8) % 850) * 10) / 10
      : 0.0
    evShare = Math.round((2.5 + ((digest >> 12) % 45) / 10.0) * 10) / 10
    dataBasis = "synthetic_deterministic_hash"
  }

  return {
    state_name: stateName,
    region: STATE_REGIONS[stateName] || "India",
    road_emissions_kt: road,
    aviation_emissions_kt: aviation,
    maritime_emissions_kt: maritime,
    total_emissions_kt: Math.round((road + aviation + maritime) * 10) / 10,
    ev_share_pct: evShare,
    data_basis: dataBasis,
    provenance_class: "ESTIMATED",
    methodology_version: METHODOLOGY_VERSION,
    synthetic: true,
  }
}

function arcPoints(start: number[], end: number[], steps = 18): number[][] {
  const coords: number[][] = []
  const dx = end[0] - start[0]
  const dy = end[1] - start[1]
  const dist = Math.hypot(dx, dy)
  const nx = dist > 0 ? -dy / dist : 0.0
  const ny = dist > 0 ? dx / dist : 0.0
  const arcAmp = Math.min(2.2, dist * 0.14)
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps
    const lift = Math.sin(t * Math.PI) * arcAmp
    coords.push([
      Math.round((start[0] + dx * t + nx * lift) * 1000) / 1000,
      Math.round((start[1] + dy * t + ny * lift) * 1000) / 1000,
    ])
  }
  return coords
}

export function getIndiaStatesGeojson(mode = "all", region?: string | null) {
  const modeNorm = mode.toLowerCase()
  const base = indiaStatesRaw as unknown as GeoJsonCollectionRaw
  const features = []
  let roadKt = 0
  let aviationKt = 0
  let maritimeKt = 0
  let totalKt = 0

  for (const feat of base.features || []) {
    const stateName = feat.properties.state_name
    const metrics = deterministicStateMetrics(stateName)
    if (region && region.toLowerCase() !== "all" && metrics.region.toLowerCase() !== region.toLowerCase()) {
      continue
    }
    const activeValue =
      modeNorm === "road"
        ? metrics.road_emissions_kt
        : modeNorm === "aviation"
          ? metrics.aviation_emissions_kt
          : modeNorm === "maritime"
            ? metrics.maritime_emissions_kt
            : metrics.total_emissions_kt

    const extrusionHeightM =
      activeValue > 0 ? Math.round(12000 + activeValue * 4.2) : 4000

    roadKt += metrics.road_emissions_kt
    aviationKt += metrics.aviation_emissions_kt
    maritimeKt += metrics.maritime_emissions_kt
    totalKt += metrics.total_emissions_kt

    features.push({
      type: "Feature",
      id: stateName,
      properties: {
        ...metrics,
        active_mode: modeNorm,
        active_emissions_kt: activeValue,
        extrusion_height_m: extrusionHeightM,
      },
      geometry: feat.geometry,
    })
  }

  return {
    type: "FeatureCollection",
    features,
    summary: {
      state_count: features.length,
      mode: modeNorm,
      region: region || "all",
      road_kt: Math.round(roadKt * 10) / 10,
      aviation_kt: Math.round(aviationKt * 10) / 10,
      maritime_kt: Math.round(maritimeKt * 10) / 10,
      total_kt: Math.round(totalKt * 10) / 10,
      provenance_class: "ESTIMATED",
      synthetic: true,
    },
    geojson_boundary_note: GEOJSON_BOUNDARY_NOTE,
    boundary_notice: GEOSPATIAL_BOUNDARY_NOTICE,
  }
}

export function getIndiaNetworkGeojson(mode = "all") {
  const modeNorm = mode.toLowerCase()
  const hubFeatures = TRANSPORT_HUBS.filter((h) => modeNorm === "all" || h.mode === modeNorm).map(
    (h) => ({
      type: "Feature",
      id: h.id,
      properties: { ...h, provenance_class: "ESTIMATED", synthetic: true },
      geometry: { type: "Point", coordinates: [h.lon, h.lat] },
    }),
  )
  const corridorFeatures = CORRIDOR_DEFS.filter(
    (c) => modeNorm === "all" || c.mode === modeNorm,
  ).map((c) => ({
    type: "Feature",
    id: c.id,
    properties: {
      id: c.id,
      name: c.name,
      mode: c.mode,
      provenance_class: "ESTIMATED",
      synthetic: true,
    },
    geometry: {
      type: "LineString",
      coordinates:
        c.mode === "aviation" && c.points.length === 2
          ? arcPoints(c.points[0], c.points[1])
          : c.points,
    },
  }))

  return {
    hubs: { type: "FeatureCollection", features: hubFeatures },
    corridors: { type: "FeatureCollection", features: corridorFeatures },
    mode: modeNorm,
    boundary_notice: GEOSPATIAL_BOUNDARY_NOTICE,
  }
}

export function getIndiaStateDetail(stateName: string) {
  const base = indiaStatesRaw as unknown as GeoJsonCollectionRaw
  const match = (base.features || []).find(
    (f) => f.properties.state_name.toLowerCase() === stateName.trim().toLowerCase(),
  )
  if (!match) return null
  const canonical = match.properties.state_name
  const metrics = deterministicStateMetrics(canonical)
  const hubs = TRANSPORT_HUBS.filter((h) => h.state.toLowerCase() === canonical.toLowerCase())
  return {
    ...metrics,
    hubs,
    geojson_boundary_note: GEOJSON_BOUNDARY_NOTE,
    boundary_notice: GEOSPATIAL_BOUNDARY_NOTICE,
  }
}

export function summarizeRecords(records: Array<Record<string, unknown>>) {
  const byMode: Record<
    string,
    {
      pollutants: Record<string, number>
      ghg_g: number
      local_g: number
      count: number
      provenances: Set<string>
    }
  > = {}
  const byProvenance: Record<string, number> = {}

  for (const row of records) {
    const mode = String(row.transport_mode || "unknown").toLowerCase()
    const pol = String(row.pollutant || "unknown")
    const val = Number(row.emission_value || 0)
    const prov = String(row.provenance_class || "ESTIMATED")

    if (!byMode[mode]) {
      byMode[mode] = {
        pollutants: {},
        ghg_g: 0,
        local_g: 0,
        count: 0,
        provenances: new Set(),
      }
    }
    byMode[mode].count += 1
    byMode[mode].pollutants[pol] = round4((byMode[mode].pollutants[pol] || 0) + val)
    byMode[mode].provenances.add(prov)
    if (GHG_POLLUTANTS.has(pol)) {
      byMode[mode].ghg_g = round4(byMode[mode].ghg_g + val)
    } else {
      byMode[mode].local_g = round4(byMode[mode].local_g + val)
    }
    byProvenance[prov] = (byProvenance[prov] || 0) + 1
  }

  return {
    total_records: records.length,
    by_mode: Object.keys(byMode)
      .sort()
      .map((m) => ({
        transport_mode: m,
        record_count: byMode[m].count,
        pollutants_g: byMode[m].pollutants,
        ghg_total_g: byMode[m].ghg_g,
        local_air_pollutant_total_g: byMode[m].local_g,
        provenance_classes: Array.from(byMode[m].provenances).sort(),
      })),
    by_provenance_class: byProvenance,
    boundary_notice: EMISSION_BOUNDARY_NOTICE,
  }
}

export function buildQuickShowcaseRecords(
  ownerUserId: string,
  actorUsername: string,
): Array<Record<string, unknown>> {
  const specs: Array<{
    idSuffix: string
    transport_mode: "road" | "aviation" | "maritime"
    vehicle_category: string
    fuel_category: string
    distance_km: number
    is_international?: boolean
    pollutant: string
    corridor: string
  }> = [
    {
      idSuffix: "001",
      transport_mode: "road",
      vehicle_category: "heavy commercial vehicle",
      fuel_category: "diesel",
      distance_km: 1420,
      pollutant: "CO2",
      corridor: "Delhi-Mumbai Freight Spine",
    },
    {
      idSuffix: "002",
      transport_mode: "road",
      vehicle_category: "heavy commercial vehicle",
      fuel_category: "diesel",
      distance_km: 1420,
      pollutant: "NOx",
      corridor: "Delhi-Mumbai Freight Spine",
    },
    {
      idSuffix: "003",
      transport_mode: "road",
      vehicle_category: "passenger car",
      fuel_category: "E20",
      distance_km: 85,
      pollutant: "CO2",
      corridor: "Bengaluru Urban E20 Fleet",
    },
    {
      idSuffix: "004",
      transport_mode: "road",
      vehicle_category: "bus",
      fuel_category: "CNG",
      distance_km: 210,
      pollutant: "CO2",
      corridor: "NCR-Jaipur CNG Express",
    },
    {
      idSuffix: "005",
      transport_mode: "road",
      vehicle_category: "bus",
      fuel_category: "electric",
      distance_km: 160,
      pollutant: "CO2",
      corridor: "Pune Metro Feeder EV",
    },
    {
      idSuffix: "006",
      transport_mode: "road",
      vehicle_category: "two-wheeler",
      fuel_category: "petrol",
      distance_km: 42,
      pollutant: "CO2",
      corridor: "Hyderabad Commuter Ring",
    },
    {
      idSuffix: "007",
      transport_mode: "aviation",
      vehicle_category: "narrow-body",
      fuel_category: "jet_fuel",
      distance_km: 1150,
      is_international: false,
      pollutant: "CO2",
      corridor: "DEL-BOM Domestic Trunk",
    },
    {
      idSuffix: "008",
      transport_mode: "aviation",
      vehicle_category: "narrow-body",
      fuel_category: "jet_fuel",
      distance_km: 1150,
      is_international: false,
      pollutant: "NOx",
      corridor: "DEL-BOM Domestic Trunk",
    },
    {
      idSuffix: "009",
      transport_mode: "aviation",
      vehicle_category: "wide-body",
      fuel_category: "jet_fuel",
      distance_km: 3850,
      is_international: true,
      pollutant: "CO2",
      corridor: "BLR-SIN International Arc",
    },
    {
      idSuffix: "010",
      transport_mode: "maritime",
      vehicle_category: "coastal tanker",
      fuel_category: "marine_fuel",
      distance_km: 1080,
      is_international: false,
      pollutant: "CO2",
      corridor: "Mumbai-Kochi Coastal Lane",
    },
    {
      idSuffix: "011",
      transport_mode: "maritime",
      vehicle_category: "coastal tanker",
      fuel_category: "marine_fuel",
      distance_km: 1080,
      is_international: false,
      pollutant: "SOx",
      corridor: "Mumbai-Kochi Coastal Lane",
    },
    {
      idSuffix: "012",
      transport_mode: "maritime",
      vehicle_category: "container feeder",
      fuel_category: "marine_fuel",
      distance_km: 2400,
      is_international: true,
      pollutant: "NOx",
      corridor: "Chennai-Colombo Feeder",
    },
  ]

  const baseTimestamp = "2026-12-09T08:00:00.000Z"
  return specs.map((spec) => {
    const calc = calculateEmission({
      transport_mode: spec.transport_mode,
      vehicle_category: spec.vehicle_category,
      fuel_category: spec.fuel_category,
      distance_km: spec.distance_km,
      is_international: spec.is_international,
      pollutant: spec.pollutant,
    })
    const hash = createHash("sha256")
      .update(`${ownerUserId}:showcase:${spec.idSuffix}`)
      .digest("hex")
    const recordId = `${hash.slice(0, 8)}-${hash.slice(8, 12)}-4${hash.slice(13, 16)}-8${hash.slice(17, 20)}-${hash.slice(20, 32)}`
    return {
      id: recordId,
      owner_user_id: ownerUserId,
      transport_mode: spec.transport_mode,
      vehicle_category: spec.vehicle_category,
      fuel_category: spec.fuel_category,
      distance_km: spec.distance_km,
      fuel_consumed_l: null,
      pollutant: spec.pollutant,
      emission_value: calc.emission_value,
      emission_unit: calc.emission_unit,
      provenance_class: calc.provenance_class,
      methodology_version: calc.methodology_version,
      emission_factor_id: null,
      emission_factor_version: METHODOLOGY_VERSION,
      reporting_period: "2026-12",
      calculation_timestamp: baseTimestamp,
      source_dataset: "synthetic",
      quality_validation_status: "validated",
      notes: calc.notes || `Synthetic corridor sample: ${spec.corridor}`,
      metadata: {
        synthetic: true,
        corridor: spec.corridor,
        actor: actorUsername,
        inputs: calc.calculation_inputs,
      },
    }
  })
}

export function buildQuickShowcaseAlerts(
  actorUsername: string,
): Array<Record<string, unknown>> {
  return [
    {
      id: "00000000-0000-4000-8000-00000000a001",
      rule_code: "SYN-ROAD-CO2-01",
      transport_mode: "road",
      pollutant: "CO2",
      observed_value: 923000,
      threshold_value: 250000,
      unit: "g",
      severity: "warning",
      provenance_class: "ESTIMATED",
      synthetic: true,
      message:
        "[SYN-ROAD-CO2-01] Synthetic road CO2 estimate 923000 g exceeded informational threshold 250000 g.",
      triggered_by: actorUsername,
      created_at: "2026-12-09T08:05:00.000Z",
    },
    {
      id: "00000000-0000-4000-8000-00000000a002",
      rule_code: "SYN-MAR-SOX-01",
      transport_mode: "maritime",
      pollutant: "SOx",
      observed_value: 54,
      threshold_value: 50,
      unit: "g",
      severity: "info",
      provenance_class: "ESTIMATED",
      synthetic: true,
      message:
        "[SYN-MAR-SOX-01] Synthetic maritime SOx estimate 54 g exceeded informational threshold 50 g.",
      triggered_by: actorUsername,
      created_at: "2026-12-09T08:04:00.000Z",
    },
  ]
}

export function buildQuickShowcaseAuditLogs(
  ownerUserId: string,
  actorUsername: string,
): Array<Record<string, unknown>> {
  return [
    {
      id: "00000000-0000-4000-8000-00000000b001",
      actor_user_id: ownerUserId,
      actor_id: actorUsername.slice(0, 100),
      action: "synthetic_baseline.seeded",
      resource_type: "emission_record",
      resource_id: ownerUserId,
      details: { record_count: 12, synthetic: true },
      created_at: "2026-12-09T08:01:00.000Z",
    },
    {
      id: "00000000-0000-4000-8000-00000000b002",
      actor_user_id: ownerUserId,
      actor_id: actorUsername.slice(0, 100),
      action: "auth.quick_email_login",
      resource_type: "user_profile",
      resource_id: ownerUserId,
      details: { role: "analyst", provider: "quick_email" },
      created_at: "2026-12-09T08:00:00.000Z",
    },
  ]
}

export const DEMO_STATA_FILENAME = "nteis_synthetic_transport_2026.dta"

const DEMO_STATA_ROWS: Array<Record<string, unknown>> = [
  {
    record_id: "SYN-DTA-001",
    state_name: "Maharashtra",
    transport_mode: "road",
    vehicle_cat: "heavy_commercial",
    fuel_type: "diesel",
    distance_km: 1420,
    co2_g: 923000,
    provenance: "ESTIMATED",
  },
  {
    record_id: "SYN-DTA-002",
    state_name: "Karnataka",
    transport_mode: "road",
    vehicle_cat: "passenger_car",
    fuel_type: "E20",
    distance_km: 85,
    co2_g: 9180,
    provenance: "ESTIMATED",
  },
  {
    record_id: "SYN-DTA-003",
    state_name: "Delhi (NCT)",
    transport_mode: "road",
    vehicle_cat: "bus",
    fuel_type: "CNG",
    distance_km: 210,
    co2_g: 172200,
    provenance: "ESTIMATED",
  },
  {
    record_id: "SYN-DTA-004",
    state_name: "Delhi (NCT)",
    transport_mode: "aviation",
    vehicle_cat: "narrow_body",
    fuel_type: "jet_fuel",
    distance_km: 1150,
    co2_g: 103500,
    provenance: "ESTIMATED",
  },
  {
    record_id: "SYN-DTA-005",
    state_name: "Maharashtra",
    transport_mode: "maritime",
    vehicle_cat: "coastal_tanker",
    fuel_type: "marine_fuel",
    distance_km: 1080,
    co2_g: 12960,
    provenance: "ESTIMATED",
  },
  {
    record_id: "SYN-DTA-006",
    state_name: "Tamil Nadu",
    transport_mode: "maritime",
    vehicle_cat: "container_feeder",
    fuel_type: "marine_fuel",
    distance_km: 640,
    co2_g: 7680,
    provenance: "ESTIMATED",
  },
  {
    record_id: "SYN-DTA-007",
    state_name: "Gujarat",
    transport_mode: "road",
    vehicle_cat: "bus",
    fuel_type: "electric",
    distance_km: 160,
    co2_g: 0,
    provenance: "ESTIMATED",
  },
  {
    record_id: "SYN-DTA-008",
    state_name: "Telangana",
    transport_mode: "road",
    vehicle_cat: "two_wheeler",
    fuel_type: "petrol",
    distance_km: 42,
    co2_g: 2310,
    provenance: "ESTIMATED",
  },
]

export function getDemoStataInfo() {
  const columns = Object.keys(DEMO_STATA_ROWS[0])
  return {
    filename: DEMO_STATA_FILENAME,
    file_path: `synthetic://demo/${DEMO_STATA_FILENAME}`,
    file_size_bytes: 18432,
    variable_count: columns.length,
    observation_count: DEMO_STATA_ROWS.length,
    variable_names: columns,
    value_labels: {
      provenance: { ESTIMATED: "Synthetic deterministic model estimate" },
    },
    variable_labels: {
      record_id: "Synthetic Observation ID",
      state_name: "Indian State / UT",
      transport_mode: "Transport Domain",
      vehicle_cat: "Vehicle / Asset Class",
      fuel_type: "Fuel / Energy Vector",
      distance_km: "Activity Distance (km)",
      co2_g: "Estimated CO2 Tailpipe (g)",
      provenance: "Data Provenance Class",
    },
    data_types: {
      record_id: "str16",
      state_name: "str24",
      transport_mode: "str12",
      vehicle_cat: "str20",
      fuel_type: "str12",
      distance_km: "double",
      co2_g: "double",
      provenance: "str12",
    },
  }
}

export function getDemoStataPreview(limit = 10) {
  const safeLimit = Math.min(100, Math.max(1, limit))
  const rows = DEMO_STATA_ROWS.slice(0, safeLimit)
  return {
    filename: DEMO_STATA_FILENAME,
    columns: Object.keys(DEMO_STATA_ROWS[0]),
    row_count: rows.length,
    preview: rows,
    boundary_notice:
      "All data is SYNTHETIC — built-in Stata prototype preview. Attach FastAPI for binary .dta uploads.",
  }
}
