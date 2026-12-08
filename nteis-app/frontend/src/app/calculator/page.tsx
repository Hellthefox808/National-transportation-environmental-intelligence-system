"use client"

import { useState } from "react"
import { AppShell } from "@/components/layout"
import {
  calculateEmissions,
  calculateEvGridEmissions,
  createEmissionRecord,
} from "@/lib/api"
import { useAuth } from "@/contexts/auth-context"
import { useExperience } from "@/contexts/experience-context"
import { formatNumber } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Card } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"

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

export default function CalculatorPage() {
  const { user } = useAuth()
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
  const [error, setError] = useState("")
  const [isLoading, setIsLoading] = useState(false)
  const [isSaving, setIsSaving] = useState(false)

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
      setResult({
        ...data.calculation,
        pollutant,
        transport_mode: mode,
        is_international: mode !== "road" ? isInternational : undefined,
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
      setResult({
        emission_value: res.record.emission_value,
        emission_unit: res.record.emission_unit,
        provenance_class: res.record.provenance_class,
        methodology_version: res.record.methodology_version,
        pollutant: res.record.pollutant,
        transport_mode: mode,
        is_international: mode !== "road" ? isInternational : undefined,
        notes: res.record.notes || undefined,
        savedRecordId: res.record.id,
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
      setResult({
        ...data.calculation,
        pollutant: "CO2 (Upstream Grid)",
        transport_mode: "ev-grid",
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

  const isEV = mode === "road" && fuelCategory === "electric"

  return (
    <AppShell
      title="Emission Calculator"
      subtitle="Deterministic transportation emissions estimation across Road, Aviation, and Maritime"
      boundaryText="PROTOTYPE v0.2 — Synthetic Data Only. Results are ESTIMATED, not MEASURED."
    >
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
                  <div className="space-y-1.5">
                    <label
                      htmlFor="vehicle-category"
                      className="block text-sm font-medium text-spatial-secondary"
                    >
                      Vehicle Category
                    </label>
                    <select
                      id="vehicle-category"
                      value={vehicleCategory}
                      onChange={(e) => handleVehicleChange(e.target.value)}
                      className="block w-full min-h-[44px] rounded-xl border border-black/10 dark:border-white/15 bg-white/75 dark:bg-white/5 px-3.5 py-2 text-sm text-spatial-ink focus:outline-none focus:ring-2 focus:ring-spatial-accent"
                    >
                      {VEHICLE_CATEGORIES.map((c) => (
                        <option key={c} value={c} className="bg-white dark:bg-slate-900">
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="fuel-category"
                      className="block text-sm font-medium text-spatial-secondary"
                    >
                      Fuel Category
                    </label>
                    <select
                      id="fuel-category"
                      value={fuelCategory}
                      onChange={(e) => setFuelCategory(e.target.value)}
                      className="block w-full min-h-[44px] rounded-xl border border-black/10 dark:border-white/15 bg-white/75 dark:bg-white/5 px-3.5 py-2 text-sm text-spatial-ink focus:outline-none focus:ring-2 focus:ring-spatial-accent"
                    >
                      {availableFuels.map((f) => (
                        <option key={f} value={f} className="bg-white dark:bg-slate-900">
                          {f}
                        </option>
                      ))}
                    </select>
                  </div>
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

                <div className="space-y-1.5">
                  <label
                    htmlFor="pollutant-select"
                    className="block text-sm font-medium text-spatial-secondary"
                  >
                    Pollutant
                  </label>
                  <select
                    id="pollutant-select"
                    value={pollutant}
                    onChange={(e) => setPollutant(e.target.value)}
                    className="block w-full min-h-[44px] rounded-xl border border-black/10 dark:border-white/15 bg-white/75 dark:bg-white/5 px-3.5 py-2 text-sm text-spatial-ink focus:outline-none focus:ring-2 focus:ring-spatial-accent"
                  >
                    {availablePollutants.map((p) => (
                      <option key={p} value={p} className="bg-white dark:bg-slate-900">
                        {p}
                      </option>
                    ))}
                  </select>
                </div>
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

        {/* Output panel */}
        <Card material="crystal" hover tilt className="lg:col-span-6">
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
                <Badge variant="warning">{result.provenance_class}</Badge>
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
                <div className="flex items-baseline gap-2">
                  <span className="text-4xl font-semibold tracking-tight text-spatial-ink tabular-nums">
                    {formatNumber(result.emission_value)}
                  </span>
                  <span className="text-sm font-mono text-spatial-secondary">
                    {result.emission_unit}
                  </span>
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
      </div>
    </AppShell>
  )
}
