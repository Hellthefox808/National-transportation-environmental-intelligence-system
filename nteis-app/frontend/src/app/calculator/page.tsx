"use client"

import { useEffect, useMemo, useState } from "react"
import { AppShell } from "@/components/layout"
import {
  calculateEmissions,
  calculateEvGridEmissions,
  createEmissionRecord,
  listEmissionFactors,
} from "@/lib/api"
import { useAuth } from "@/contexts/auth-context"
import { useExperience } from "@/contexts/experience-context"
import { formatNumber } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Input, Select } from "@/components/ui/input"
import { Card } from "@/components/ui/card"
import { Badge, ModeBadge } from "@/components/ui/badge"

const CALCULATOR_PRESETS: Array<{
  label: string
  mode: "road" | "aviation" | "maritime"
  vehicleCategory?: string
  fuelCategory?: string
  isInternational?: boolean
  distance: string
  pollutant: string
}> = [
  {
    label: "Delhi–Mumbai Freight",
    mode: "road",
    vehicleCategory: "heavy commercial vehicle",
    fuelCategory: "diesel",
    distance: "1420",
    pollutant: "CO2",
  },
  {
    label: "Urban E20 Commute",
    mode: "road",
    vehicleCategory: "passenger car",
    fuelCategory: "E20",
    distance: "45",
    pollutant: "CO2",
  },
  {
    label: "DEL–BOM Domestic Air",
    mode: "aviation",
    isInternational: false,
    distance: "1150",
    pollutant: "CO2",
  },
  {
    label: "West Coast Maritime",
    mode: "maritime",
    isInternational: false,
    distance: "1080",
    pollutant: "SOx",
  },
]

const VEHICLE_FUELS: Record<string, readonly string[]> = {
  "two-wheeler": ["petrol", "E20", "diesel", "CBG", "electric"],
  "three-wheeler": ["petrol", "E20", "diesel", "CNG"],
  "passenger car": ["petrol", "E20", "diesel", "CNG", "CBG", "hybrid", "electric"],
  "light commercial vehicle": ["petrol", "diesel", "CNG"],
  "heavy commercial vehicle": ["diesel"],
  bus: ["petrol", "diesel", "CNG", "CBG", "electric"],
}

const VEHICLE_CATEGORIES = Object.keys(VEHICLE_FUELS)

const MODE_POLLUTANTS: Record<"road" | "aviation" | "maritime", readonly string[]> = {
  road: ["CO2", "NOx", "PM"],
  aviation: ["CO2", "NOx", "HC", "CO"],
  maritime: ["CO2", "SOx", "NOx", "PM"],
}

const MODE_LABELS: Record<string, string> = {
  road: "Road",
  aviation: "Aviation",
  maritime: "Maritime",
}

const MODES: readonly ("road" | "aviation" | "maritime")[] = [
  "road",
  "aviation",
  "maritime",
]

interface CalculationResult {
  emission_value: number
  emission_unit: string
  provenance_class: string
  methodology_version: string
  pollutant: string
  transport_mode: "road" | "aviation" | "maritime" | "ev-grid"
  is_international?: boolean
  notes?: string
  savedRecordId?: string
}

interface SessionRun extends CalculationResult {
  id: string
  label: string
  distanceKm?: number
  fuelCategory?: string
  vehicleCategory?: string
}

interface FactorEntry {
  transport_mode: string
  vehicle_category?: string | null
  fuel_category: string
  pollutant: string
  value: number
}

export default function CalculatorPage() {
  const { user, isAuthenticated, isHydrated } = useAuth()
  const { beginProcessing, endProcessing, notify } = useExperience()
  const [mode, setMode] = useState<"road" | "aviation" | "maritime">("road")
  const [vehicleCategory, setVehicleCategory] = useState("passenger car")
  const [fuelCategory, setFuelCategory] = useState("petrol")
  const [isInternational, setIsInternational] = useState(false)
  const [distance, setDistance] = useState("100")
  const [pollutant, setPollutant] = useState("CO2")
  const [reportingPeriod, setReportingPeriod] = useState("2026-12")
  const [electricityKwh, setElectricityKwh] = useState("20")
  const [gridFactor, setGridFactor] = useState("710")
  const [result, setResult] = useState<CalculationResult | null>(null)
  const [sessionRuns, setSessionRuns] = useState<SessionRun[]>([])
  const [factors, setFactors] = useState<FactorEntry[]>([])
  const [error, setError] = useState("")
  const [isLoading, setIsLoading] = useState(false)
  const [isSaving, setIsSaving] = useState(false)

  useEffect(() => {
    if (!isHydrated || !isAuthenticated) return
    listEmissionFactors()
      .then((rows) => {
        if (Array.isArray(rows)) setFactors(rows as FactorEntry[])
      })
      .catch(() => undefined)
  }, [isAuthenticated, isHydrated])

  const recordSessionRun = (
    item: CalculationResult,
    meta: { label: string; distanceKm?: number; fuelCategory?: string; vehicleCategory?: string },
  ) => {
    setSessionRuns((prev) =>
      [
        {
          ...item,
          ...meta,
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        },
        ...prev,
      ].slice(0, 6),
    )
  }

  const fuelComparison = useMemo(() => {
    if (mode !== "road" || factors.length === 0) return []
    const parsedDist = parseFloat(distance)
    const dist = Number.isFinite(parsedDist) && parsedDist >= 0 ? parsedDist : 100
    const matching = factors.filter(
      (f) =>
        f.transport_mode.toLowerCase() === "road" &&
        (f.vehicle_category || "").toLowerCase() === vehicleCategory.toLowerCase() &&
        f.pollutant.toLowerCase() === pollutant.toLowerCase(),
    )
    const dedup = new Map<string, number>()
    for (const row of matching) {
      const key = row.fuel_category
      if (!dedup.has(key)) dedup.set(key, Number(row.value))
    }
    return Array.from(dedup.entries())
      .map(([fuel, factorVal]) => ({
        fuel,
        value: Math.round(factorVal * dist * 100) / 100,
        active: fuel.toLowerCase() === fuelCategory.toLowerCase(),
      }))
      .sort((a, b) => b.value - a.value)
  }, [distance, factors, fuelCategory, mode, pollutant, vehicleCategory])

  const canPersist = user?.role === "analyst" || user?.role === "administrator"
  const availableFuels = VEHICLE_FUELS[vehicleCategory] || ["petrol"]
  const availablePollutants = MODE_POLLUTANTS[mode]

  const handleModeChange = (nextMode: "road" | "aviation" | "maritime") => {
    setMode(nextMode)
    const allowed = MODE_POLLUTANTS[nextMode]
    if (!allowed.includes(pollutant)) {
      setPollutant(allowed[0])
    }
  }

  const handleVehicleChange = (nextVehicle: string) => {
    setVehicleCategory(nextVehicle)
    const allowedFuels = VEHICLE_FUELS[nextVehicle] || ["petrol"]
    if (!allowedFuels.includes(fuelCategory)) {
      setFuelCategory(allowedFuels[0])
    }
  }

  const buildPayload = (parsedDistance: number) => ({
    transport_mode: mode,
    vehicle_category: mode === "road" ? vehicleCategory : undefined,
    fuel_category: mode === "road" ? fuelCategory : undefined,
    distance_km: parsedDistance,
    is_international: mode !== "road" ? isInternational : undefined,
    pollutant,
    reporting_period: reportingPeriod.trim() || "2026-12",
    source_dataset: "synthetic",
  })

  const handleCalculate = async (e: React.FormEvent) => {
    e.preventDefault()
    setError("")

    const parsedDistance = parseFloat(distance)
    if (Number.isNaN(parsedDistance) || parsedDistance < 0) {
      setError("Distance must be a valid non-negative number.")
      return
    }

    setIsLoading(true)
    beginProcessing()
    try {
      const data = await calculateEmissions(buildPayload(parsedDistance))
      const nextRes: CalculationResult = {
        ...data.calculation,
        pollutant,
        transport_mode: mode,
        is_international: mode !== "road" ? isInternational : undefined,
      }
      setResult(nextRes)
      recordSessionRun(nextRes, {
        label:
          mode === "road"
            ? `${vehicleCategory} (${fuelCategory})`
            : `${MODE_LABELS[mode]} (${isInternational ? "Intl" : mode === "aviation" ? "Domestic" : "Coastal"})`,
        distanceKm: parsedDistance,
        fuelCategory: mode === "road" ? fuelCategory : undefined,
        vehicleCategory: mode === "road" ? vehicleCategory : undefined,
      })
      notify({
        tone: "success",
        title: "Calculation Complete",
        message: `${formatNumber(data.calculation.emission_value)} ${data.calculation.emission_unit} (${data.calculation.provenance_class})`,
      })
    } catch (err: unknown) {
      const detail =
        (err as { response?: { data?: { detail?: string } } })?.response?.data
          ?.detail || "Calculation failed."
      setError(detail)
      notify({
        tone: "error",
        title: "Calculation Failed",
        message: detail,
      })
    } finally {
      endProcessing()
      setIsLoading(false)
    }
  }

  const handleSaveToLedger = async () => {
    setError("")
    const parsedDistance = parseFloat(distance)
    if (Number.isNaN(parsedDistance) || parsedDistance < 0) {
      setError("Distance must be a valid non-negative number.")
      return
    }
    setIsSaving(true)
    beginProcessing()
    try {
      const res = await createEmissionRecord(buildPayload(parsedDistance))
      const savedRes: CalculationResult = {
        emission_value: res.record.emission_value,
        emission_unit: res.record.emission_unit,
        provenance_class: res.record.provenance_class,
        methodology_version: res.record.methodology_version,
        pollutant: res.record.pollutant,
        transport_mode: mode,
        is_international: mode !== "road" ? isInternational : undefined,
        notes: res.record.notes || undefined,
        savedRecordId: res.record.id,
      }
      setResult(savedRes)
      recordSessionRun(savedRes, {
        label:
          mode === "road"
            ? `${vehicleCategory} (${fuelCategory}) · Saved`
            : `${MODE_LABELS[mode]} · Saved`,
        distanceKm: parsedDistance,
      })
      notify({
        tone: "success",
        title: "Saved to Audited Ledger",
        message: `Record ${res.record.id.slice(0, 8)} persisted to PostgreSQL.`,
      })
    } catch (err: unknown) {
      const detail =
        (err as { response?: { data?: { detail?: string } } })?.response?.data
          ?.detail || "Failed to persist emission record."
      setError(detail)
      notify({
        tone: "error",
        title: "Persistence Failed",
        message: detail,
      })
    } finally {
      endProcessing()
      setIsSaving(false)
    }
  }

  const handleCalculateEvGrid = async (e: React.FormEvent) => {
    e.preventDefault()
    setError("")
    const kwh = parseFloat(electricityKwh)
    const ef = parseFloat(gridFactor)
    if (Number.isNaN(kwh) || kwh < 0 || Number.isNaN(ef) || ef < 0) {
      setError("Electricity kWh and grid factor must be non-negative numbers.")
      return
    }
    setIsLoading(true)
    beginProcessing()
    try {
      const data = await calculateEvGridEmissions({
        electricity_kwh: kwh,
        grid_emission_factor_g_per_kwh: ef,
        reporting_period: reportingPeriod.trim() || "2026-12",
        source_dataset: "synthetic",
      })
      const evRes: CalculationResult = {
        ...data.calculation,
        pollutant: "CO2 (Upstream Grid)",
        transport_mode: "ev-grid",
      }
      setResult(evRes)
      recordSessionRun(evRes, {
        label: `EV Grid (${kwh} kWh @ ${ef} g/kWh)`,
      })
      notify({
        tone: "info",
        title: "EV Grid-Adjusted Estimate",
        message: `${formatNumber(data.calculation.emission_value)} ${data.calculation.emission_unit} (NOT tailpipe)`,
      })
    } catch (err: unknown) {
      const detail =
        (err as { response?: { data?: { detail?: string } } })?.response?.data
          ?.detail || "EV grid calculation failed."
      setError(detail)
    } finally {
      endProcessing()
      setIsLoading(false)
    }
  }

  const applyPreset = (preset: (typeof CALCULATOR_PRESETS)[number]) => {
    setError("")
    setMode(preset.mode)
    if (preset.vehicleCategory) setVehicleCategory(preset.vehicleCategory)
    if (preset.fuelCategory) setFuelCategory(preset.fuelCategory)
    setIsInternational(Boolean(preset.isInternational))
    setDistance(preset.distance)
    setPollutant(preset.pollutant)
  }

  const isEV = mode === "road" && fuelCategory === "electric"

  return (
    <AppShell
      title="Emission Calculator"
      subtitle="Deterministic transportation emissions estimation across Road, Aviation, and Maritime"
      boundaryText="PROTOTYPE v0.2 — Synthetic Data Only. Results are ESTIMATED, not MEASURED."
    >
      <div className="mb-5 flex flex-wrap items-center gap-2">
        <span className="text-xs font-semibold uppercase tracking-wider text-spatial-muted mr-1">
          Quick Presets
        </span>
        {CALCULATOR_PRESETS.map((preset) => (
          <button
            key={preset.label}
            type="button"
            onClick={() => applyPreset(preset)}
            className="inline-flex items-center gap-1.5 min-h-[34px] px-3 rounded-full material-ambient text-xs font-medium text-spatial-secondary hover:text-spatial-ink hover:material-crystal transition-all"
          >
            <span
              aria-hidden="true"
              className={`h-1.5 w-1.5 rounded-full ${
                preset.mode === "road"
                  ? "bg-teal-500"
                  : preset.mode === "aviation"
                    ? "bg-sky-400"
                    : "bg-amber-500"
              }`}
            />
            {preset.label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-6 space-y-6">
          {/* Primary Activity Calculator */}
          <Card material="frosted">
            <h2 className="text-lg font-semibold text-spatial-ink mb-1">
              Activity Parameters (TTW / Operational)
            </h2>
            <p className="text-xs text-spatial-secondary mb-5">
              Select transport mode and activity inputs for deterministic calculation
            </p>

            <form onSubmit={handleCalculate} className="space-y-5">
              <fieldset className="space-y-2">
                <legend className="text-sm font-medium text-spatial-secondary">
                  Transport Mode
                </legend>
                <div className="grid grid-cols-3 gap-2 p-1 rounded-xl bg-black/[0.04] dark:bg-white/[0.04]">
                  {MODES.map((m) => {
                    const active = mode === m
                    return (
                      <button
                        key={m}
                        type="button"
                        aria-pressed={active}
                        onClick={() => handleModeChange(m)}
                        className={`min-h-[40px] px-3 py-2 rounded-lg text-sm font-medium transition-all duration-micro ${
                          active
                            ? "material-crystal text-spatial-ink shadow-sm"
                            : "text-spatial-secondary hover:text-spatial-ink"
                        }`}
                      >
                        {MODE_LABELS[m]}
                      </button>
                    )
                  })}
                </div>
              </fieldset>

              {mode === "road" && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <Select
                    id="vehicle-category"
                    label="Vehicle Category"
                    value={vehicleCategory}
                    onChange={(e) => handleVehicleChange(e.target.value)}
                  >
                    {VEHICLE_CATEGORIES.map((c) => (
                      <option key={c} value={c} className="bg-white dark:bg-slate-900">
                        {c}
                      </option>
                    ))}
                  </Select>

                  <Select
                    id="fuel-category"
                    label="Fuel Category"
                    value={fuelCategory}
                    onChange={(e) => setFuelCategory(e.target.value)}
                  >
                    {availableFuels.map((f) => (
                      <option key={f} value={f} className="bg-white dark:bg-slate-900">
                        {f}
                      </option>
                    ))}
                  </Select>
                </div>
              )}

              {mode !== "road" && (
                <div className="space-y-1.5">
                  <span className="block text-sm font-medium text-spatial-secondary">
                    Route Scope
                  </span>
                  <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-black/[0.04] dark:bg-white/[0.04]">
                    {[
                      {
                        value: false,
                        label: mode === "aviation" ? "Domestic" : "Coastal",
                      },
                      { value: true, label: "International" },
                    ].map((option) => {
                      const active = isInternational === option.value
                      return (
                        <button
                          key={option.label}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setIsInternational(option.value)}
                          className={`min-h-[40px] px-3 py-2 rounded-lg text-sm font-medium transition-all duration-micro ${
                            active
                              ? "material-crystal text-spatial-ink shadow-sm"
                              : "text-spatial-secondary hover:text-spatial-ink"
                          }`}
                        >
                          {option.label}
                        </button>
                      )
                    })}
                  </div>
                </div>
              )}

              {isEV && (
                <div
                  role="note"
                  className="rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3.5 py-2.5 text-xs font-medium text-emerald-800 dark:text-emerald-200"
                >
                  EV tailpipe CO2 = 0. Use the separate EV Grid-Adjusted panel below for
                  upstream electricity estimates.
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Input
                  label="Distance (km)"
                  type="number"
                  min="0"
                  step="any"
                  placeholder="Enter distance"
                  value={distance}
                  onChange={(e) => setDistance(e.target.value)}
                  required
                />

                <Select
                  id="pollutant-select"
                  label="Pollutant"
                  value={pollutant}
                  onChange={(e) => setPollutant(e.target.value)}
                >
                  {availablePollutants.map((p) => (
                    <option key={p} value={p} className="bg-white dark:bg-slate-900">
                      {p}
                    </option>
                  ))}
                </Select>
              </div>

              <Input
                label="Reporting Period (YYYY-MM)"
                placeholder="2026-12"
                value={reportingPeriod}
                onChange={(e) => setReportingPeriod(e.target.value)}
              />

              {error && (
                <div
                  role="alert"
                  className="rounded-xl bg-red-500/10 border border-red-500/25 px-4 py-3 text-sm text-red-700 dark:text-red-300"
                >
                  {error}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Button type="submit" className="w-full" isLoading={isLoading}>
                  Calculate Estimate
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  className="w-full"
                  disabled={!canPersist}
                  isLoading={isSaving}
                  onClick={handleSaveToLedger}
                >
                  {canPersist ? "Save to Ledger" : "Save (Analyst+)"}
                </Button>
              </div>
              {!canPersist && (
                <p className="text-xs text-spatial-muted">
                  Signed in as {user?.role || "viewer"}: run live estimates and EV grid models anytime; database ledger persistence requires analyst or administrator role.
                </p>
              )}
            </form>
          </Card>

          {/* Separate EV Upstream Grid-Adjusted Panel */}
          <Card material="frosted">
            <div className="flex items-center justify-between gap-2 mb-2">
              <h2 className="text-base font-semibold text-spatial-ink">
                EV Upstream Grid-Adjusted Calculator
              </h2>
              <Badge variant="secondary">NOT TAILPIPE</Badge>
            </div>
            <p className="text-xs text-spatial-secondary mb-4">
              Tracks indirect charging electricity emissions separately from zero EV tailpipe CO2.
            </p>
            <form onSubmit={handleCalculateEvGrid} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Input
                label="Electricity (kWh)"
                type="number"
                min="0"
                step="any"
                value={electricityKwh}
                onChange={(e) => setElectricityKwh(e.target.value)}
                required
              />
              <Input
                label="Grid Factor (g CO2/kWh)"
                type="number"
                min="0"
                step="any"
                value={gridFactor}
                onChange={(e) => setGridFactor(e.target.value)}
                required
              />
              <div className="sm:col-span-2">
                <Button type="submit" variant="glass" className="w-full" isLoading={isLoading}>
                  Compute Upstream EV Grid Estimate
                </Button>
              </div>
            </form>
          </Card>
        </div>

        {/* Output, What-If Comparison & Session History */}
        <div className="lg:col-span-6 space-y-6">
        <Card material="crystal" hover tilt>
          {result ? (
            <div>
              <div className="flex items-center justify-between gap-3 mb-5">
                <div>
                  <h2 className="text-lg font-semibold text-spatial-ink">
                    Calculation Result
                  </h2>
                  <p className="text-xs text-spatial-secondary">
                    Deterministic output with provenance metadata
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <ModeBadge mode={result.transport_mode === "ev-grid" ? "road" : result.transport_mode} />
                  <Badge variant="warning">{result.provenance_class}</Badge>
                </div>
              </div>

              <div className="p-5 rounded-2xl bg-black/[0.03] dark:bg-white/[0.04] border border-black/5 dark:border-white/10 mb-4">
                <p className="text-xs uppercase tracking-wider font-semibold text-spatial-muted mb-1">
                  Estimated {result.pollutant} Output (
                  {result.transport_mode === "ev-grid"
                    ? "EV Upstream Grid"
                    : MODE_LABELS[result.transport_mode]}
                  {result.transport_mode !== "road" && result.transport_mode !== "ev-grid"
                    ? ` · ${result.is_international ? "International" : result.transport_mode === "aviation" ? "Domestic" : "Coastal"}`
                    : ""}
                  )
                </p>
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div className="flex items-baseline gap-2">
                    <span className="text-4xl font-semibold tracking-tight text-spatial-ink tabular-nums">
                      {formatNumber(result.emission_value)}
                    </span>
                    <span className="text-sm font-mono text-spatial-secondary">
                      {result.emission_unit}
                    </span>
                  </div>
                  {result.emission_unit === "g" && result.emission_value >= 1000 && (
                    <span className="text-xs font-mono px-2.5 py-1 rounded-lg bg-teal-600/10 text-teal-800 dark:text-teal-200 tabular-nums">
                      = {formatNumber(Number((result.emission_value / 1000).toFixed(2)))} kg
                    </span>
                  )}
                </div>
              </div>

              <div className="space-y-3 text-sm">
                <div className="flex items-center justify-between p-3.5 rounded-xl bg-black/[0.025] dark:bg-white/[0.03]">
                  <span className="text-spatial-secondary">Methodology Version</span>
                  <span className="font-mono text-xs text-spatial-ink">
                    {result.methodology_version}
                  </span>
                </div>
                <div className="flex items-center justify-between p-3.5 rounded-xl bg-black/[0.025] dark:bg-white/[0.03]">
                  <span className="text-spatial-secondary">Dataset Source</span>
                  <Badge variant="secondary">synthetic</Badge>
                </div>
                {result.savedRecordId && (
                  <div className="flex items-center justify-between p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25">
                    <span className="text-emerald-900 dark:text-emerald-200 text-xs font-medium">
                      Persisted Record ID
                    </span>
                    <span className="font-mono text-xs text-emerald-900 dark:text-emerald-200">
                      {result.savedRecordId}
                    </span>
                  </div>
                )}
                {result.notes && (
                  <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/25 text-xs text-amber-900 dark:text-amber-200">
                    {result.notes}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 mt-5 pt-4 border-t border-black/5 dark:border-white/10">
                <p className="text-xs text-spatial-muted">
                  Result is ESTIMATED, not MEASURED. Not conclusive evidence of legal
                  violations.
                </p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    const blob = new Blob(
                      [
                        JSON.stringify(
                          {
                            ...result,
                            reporting_period: reportingPeriod.trim() || "2026-12",
                            source_dataset: "synthetic",
                            disclaimer: "ESTIMATED synthetic output only.",
                          },
                          null,
                          2,
                        ),
                      ],
                      { type: "application/json;charset=utf-8;" },
                    )
                    const url = URL.createObjectURL(blob)
                    const anchor = document.createElement("a")
                    anchor.href = url
                    anchor.download = `nteis_${result.transport_mode}_${result.pollutant}_estimate.json`
                    anchor.click()
                    URL.revokeObjectURL(url)
                  }}
                >
                  Download JSON
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center py-14 text-center">
              <div className="w-14 h-14 rounded-2xl material-ambient flex items-center justify-center text-spatial-accent mb-4">
                <svg
                  aria-hidden="true"
                  className="w-6 h-6"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.75"
                >
                  <path d="M3 3v18h18" />
                  <path d="M7 14l4-4 4 3 5-6" />
                </svg>
              </div>
              <h2 className="text-lg font-semibold text-spatial-ink mb-1">
                Ready to Calculate
              </h2>
              <p className="text-sm text-spatial-secondary max-w-sm">
                Configure transport mode, distance, and pollutant on the left to
                compute deterministic emission estimates or save records to the ledger.
              </p>
            </div>
          )}
        </Card>

        {fuelComparison.length > 1 && (
          <Card material="frosted">
            <div className="flex items-center justify-between gap-2 mb-3">
              <div>
                <h2 className="text-base font-semibold text-spatial-ink">
                  Powertrain &amp; Fuel Comparison ({vehicleCategory})
                </h2>
                <p className="text-xs text-spatial-secondary">
                  Estimated {pollutant} across fuels for {distance || "100"} km
                </p>
              </div>
              <Badge variant="secondary" className="font-mono text-[10px]">
                WHAT-IF
              </Badge>
            </div>
            <div className="space-y-2.5">
              {(() => {
                const maxVal = Math.max(...fuelComparison.map((f) => f.value), 1)
                return fuelComparison.map((item) => {
                  const widthPct = item.value > 0 ? Math.max(6, (item.value / maxVal) * 100) : 2
                  return (
                    <div key={item.fuel} className="space-y-1">
                      <div className="flex items-center justify-between text-xs tabular-nums">
                        <span className="inline-flex items-center gap-1.5 font-medium text-spatial-ink capitalize">
                          <span>{item.fuel}</span>
                          {item.active && (
                            <Badge variant="default" className="text-[10px]">
                              Selected
                            </Badge>
                          )}
                        </span>
                        <span className="font-mono text-spatial-secondary">
                          {formatNumber(item.value)} g
                        </span>
                      </div>
                      <div className="h-2 w-full rounded-full bg-black/5 dark:bg-white/10 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-smooth ${
                            item.value === 0
                              ? "bg-emerald-500"
                              : item.active
                                ? "bg-spatial-accent"
                                : "bg-slate-400 dark:bg-slate-500"
                          }`}
                          style={{ width: `${widthPct}%` }}
                        />
                      </div>
                    </div>
                  )
                })
              })()}
            </div>
          </Card>
        )}

        {sessionRuns.length > 0 && (
          <Card material="frosted">
            <div className="flex items-center justify-between gap-2 mb-3">
              <h2 className="text-base font-semibold text-spatial-ink">
                Recent Session Runs
              </h2>
              <Badge variant="secondary" className="tabular-nums">
                {sessionRuns.length}
              </Badge>
            </div>
            <div className="space-y-2">
              {sessionRuns.map((run) => (
                <button
                  key={run.id}
                  type="button"
                  onClick={() => setResult(run)}
                  className="w-full flex items-center justify-between gap-3 p-3 rounded-xl bg-black/[0.03] dark:bg-white/[0.04] hover:bg-teal-600/10 text-left text-xs transition-colors"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <ModeBadge mode={run.transport_mode === "ev-grid" ? "road" : run.transport_mode} />
                    <span className="font-medium text-spatial-ink truncate capitalize">
                      {run.label}
                    </span>
                  </div>
                  <span className="font-mono text-spatial-ink shrink-0 tabular-nums">
                    {formatNumber(run.emission_value)} {run.emission_unit} {run.pollutant}
                  </span>
                </button>
              ))}
            </div>
          </Card>
        )}
        </div>
      </div>
    </AppShell>
  )
}
