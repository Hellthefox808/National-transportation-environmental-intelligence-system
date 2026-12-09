"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import Link from "next/link"
import dynamic from "next/dynamic"
import { animate, createScope, stagger, type Scope } from "animejs"
import { AppShell } from "@/components/layout"
import { useAuth } from "@/contexts/auth-context"
import {
  EmissionModeSummary,
  EmissionRecordRow,
  EmissionSummaryResponse,
  generateSyntheticDataset,
  getEmissionSummary,
  getIndiaStatesGeoJSON,
  healthCheck,
  HealthStatus,
  IndiaStateProperties,
  listEmissionFactors,
  listEmissionRecords,
} from "@/lib/api"
import { useExperience } from "@/contexts/experience-context"
import { formatNumber } from "@/lib/utils"
import { Card } from "@/components/ui/card"
import { Badge, ModeBadge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { ModePollutantChart, TopStatesBarChart } from "@/components/ui/spatial-charts"
import { DataTable } from "@/components/ui/table"

const India3DMap = dynamic(
  () => import("@/components/map/india-3d-map").then((mod) => mod.India3DMap),
  {
    ssr: false,
    loading: () => (
      <div className="h-[440px] rounded-2xl material-frosted flex items-center justify-center text-sm text-spatial-secondary">
        Loading India 3D geospatial canvas…
      </div>
    ),
  },
)

interface EmissionFactorRow extends Record<string, unknown> {
  id: string
  transport_mode: string
  fuel_category: string
  pollutant: string
  value: number
  unit: string
}

export default function DashboardPage() {
  const { user, isAuthenticated, isHydrated } = useAuth()
  const { motionMode, beginProcessing, endProcessing, notify } = useExperience()
  const kpiSectionRef = useRef<HTMLElement | null>(null)
  const [records, setRecords] = useState<EmissionRecordRow[]>([])
  const [summary, setSummary] = useState<EmissionSummaryResponse | null>(null)
  const [sampleStats, setSampleStats] = useState<{
    road: number
    aviation: number
    maritime: number
  } | null>(null)
  const [factors, setFactors] = useState<EmissionFactorRow[]>([])
  const [indiaStates, setIndiaStates] = useState<IndiaStateProperties[]>([])
  const [health, setHealth] = useState<HealthStatus | null>(null)
  const [loading, setLoading] = useState(true)
  const [generatingSample, setGeneratingSample] = useState(false)
  const [searchQuery, setSearchQuery] = useState("")
  const [loadError, setLoadError] = useState("")

  const canWrite = user?.role === "analyst" || user?.role === "administrator"

  const loadTelemetry = useCallback(
    async (announce = false) => {
      setLoading(true)
      setLoadError("")
      beginProcessing()
      try {
        const [recordsData, summaryData, factorsData, healthData, statesData] =
          await Promise.all([
            listEmissionRecords({ limit: 50 }).catch(() => []),
            getEmissionSummary().catch(() => null),
            listEmissionFactors(),
            healthCheck(),
            getIndiaStatesGeoJSON("all").catch(() => null),
          ])
        setRecords(Array.isArray(recordsData) ? recordsData : [])
        setSummary(summaryData)
        setFactors(Array.isArray(factorsData) ? factorsData : [])
        setHealth(healthData)
        setIndiaStates(
          statesData?.features
            ? statesData.features.map((f) => f.properties)
            : [],
        )
        if (announce) {
          notify({
            tone: "success",
            title: "Telemetry Refreshed",
            message: "Persisted records, factor registry, and service health updated.",
          })
        }
      } catch {
        setLoadError(
          "Unable to reach NTEIS backend API. Start the FastAPI server or sign in again.",
        )
      } finally {
        endProcessing()
        setLoading(false)
      }
    },
    [beginProcessing, endProcessing, notify],
  )

  useEffect(() => {
    if (!isHydrated || !isAuthenticated) return
    loadTelemetry(false)
  }, [isAuthenticated, isHydrated, loadTelemetry])

  useEffect(() => {
    if (!kpiSectionRef.current || motionMode === "reduced") return
    const scope: Scope = createScope({ root: kpiSectionRef }).add(() => {
      animate(".dash-kpi-card", {
        y: [18, 0],
        rotateX: [8, 0],
        opacity: [0, 1],
        duration: 540,
        delay: stagger(65, { from: "first" }),
        ease: "outExpo",
      })
    })
    return () => scope.revert()
  }, [motionMode])

  const handleGenerateSample = async () => {
    setGeneratingSample(true)
    beginProcessing()
    try {
      const synthetic = await generateSyntheticDataset()
      setSampleStats(synthetic.breakdown)
      await loadTelemetry(false)
      notify({
        tone: "success",
        title: "Synthetic Sample Loaded",
        message: `${synthetic.persisted_count || synthetic.record_count} simulated records added to your ledger.`,
      })
    } catch {
      notify({
        tone: "error",
        title: "Generation Restricted",
        message: "Synthetic dataset generation requires analyst or administrator role.",
      })
    } finally {
      endProcessing()
      setGeneratingSample(false)
    }
  }

  const filteredFactors = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    if (!q) return factors
    return factors.filter((item) =>
      [item.id, item.transport_mode, item.fuel_category, item.pollutant]
        .map((v) => String(v ?? "").toLowerCase())
        .some((text) => text.includes(q)),
    )
  }, [factors, searchQuery])

  const modeCounts = useMemo(() => {
    const counts = { road: 0, aviation: 0, maritime: 0 }
    if (summary?.by_mode?.length) {
      for (const row of summary.by_mode) {
        if (row.transport_mode === "road") counts.road = row.record_count
        if (row.transport_mode === "aviation") counts.aviation = row.record_count
        if (row.transport_mode === "maritime") counts.maritime = row.record_count
      }
      return counts
    }
    if (sampleStats) return sampleStats
    return counts
  }, [summary, sampleStats])

  const totalPersisted =
    modeCounts.road + modeCounts.aviation + modeCounts.maritime

  const statCards = [
    {
      label: "Road Ledger Records",
      value: modeCounts.road,
      tag: summary ? "PERSISTED · ESTIMATED" : "SYNTHETIC",
      dot: "bg-teal-500",
      barColor: "bg-teal-500",
      share:
        totalPersisted > 0
          ? Math.round((modeCounts.road / totalPersisted) * 100)
          : null,
    },
    {
      label: "Aviation Ledger Records",
      value: modeCounts.aviation,
      tag: summary ? "PERSISTED · ESTIMATED" : "SYNTHETIC",
      dot: "bg-sky-400",
      barColor: "bg-sky-400",
      share:
        totalPersisted > 0
          ? Math.round((modeCounts.aviation / totalPersisted) * 100)
          : null,
    },
    {
      label: "Maritime Ledger Records",
      value: modeCounts.maritime,
      tag: summary ? "PERSISTED · ESTIMATED" : "SYNTHETIC",
      dot: "bg-amber-500",
      barColor: "bg-amber-500",
      share:
        totalPersisted > 0
          ? Math.round((modeCounts.maritime / totalPersisted) * 100)
          : null,
    },
    {
      label: "Emission Factors",
      value: factors.length || null,
      tag: "VERSIONED",
      dot: "bg-emerald-500",
      barColor: "bg-emerald-500",
      share: null,
    },
  ]

  const modeComparisonRows: EmissionModeSummary[] = summary?.by_mode ?? []

  return (
    <AppShell
      title="National Overview"
      subtitle="Transportation emissions intelligence — persisted synthetic ledger & reference registry"
      headerActions={
        <div className="flex items-center gap-2">
          {canWrite && (
            <Button
              variant="outline"
              size="sm"
              isLoading={generatingSample}
              onClick={handleGenerateSample}
            >
              Simulate Sample
            </Button>
          )}
          <Button
            variant="glass"
            size="sm"
            isLoading={loading}
            onClick={() => loadTelemetry(true)}
          >
            Refresh Telemetry
          </Button>
        </div>
      }
    >
      {loadError && (
        <div
          role="alert"
          className="mb-6 rounded-2xl material-frosted border-red-500/30 p-4 text-sm text-red-700 dark:text-red-300"
        >
          {loadError}
        </div>
      )}

      {/* Quick Workflow Launchpad */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-6">
        {[
          {
            href: "/calculator",
            title: "Emission Calculator",
            desc: "Compute & save estimates",
            accent: "text-teal-600 dark:text-teal-400",
          },
          {
            href: "/india-map",
            title: "India 3D Twin",
            desc: "36 states & corridor hubs",
            accent: "text-sky-600 dark:text-sky-400",
          },
          {
            href: "/domains",
            title: "Domain Registry",
            desc: "Road, aviation & maritime",
            accent: "text-amber-600 dark:text-amber-400",
          },
          {
            href: "/reports",
            title: "Reports & Alerts",
            desc: "CSV/JSON export & rules",
            accent: "text-emerald-600 dark:text-emerald-400",
          },
        ].map((item) => (
          <Link
            key={item.href}
            href={item.href}
            className="group rounded-2xl material-ambient px-4 py-3 flex items-center justify-between gap-3 hover:material-crystal hover:-translate-y-0.5 transition-all duration-micro"
          >
            <div className="min-w-0">
              <p className="text-sm font-semibold text-spatial-ink truncate group-hover:text-spatial-accent transition-colors">
                {item.title}
              </p>
              <p className="text-xs text-spatial-muted truncate">{item.desc}</p>
            </div>
            <span
              aria-hidden="true"
              className={`text-sm font-semibold transition-transform group-hover:translate-x-0.5 ${item.accent}`}
            >
              →
            </span>
          </Link>
        ))}
      </div>

      {/* KPI Telemetry Strip */}
      <section
        ref={kpiSectionRef}
        aria-label="Synthetic dataset summary"
        className="spatial-perspective-stage grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 sm:gap-5 mb-6"
      >
        {statCards.map((stat) => (
          <div
            key={stat.label}
            className="dash-kpi-card"
            style={{ transformStyle: "preserve-3d" }}
          >
            <Card material="frosted" hover tilt className="h-full">
              <div className="flex items-center justify-between gap-2 mb-3">
                <p className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-spatial-secondary">
                  <span aria-hidden="true" className={`h-2 w-2 rounded-full ${stat.dot}`} />
                  <span>{stat.label}</span>
                </p>
                <Badge variant="secondary" className="font-mono text-[10px]">
                  {stat.tag}
                </Badge>
              </div>
              {loading ? (
                <div className="h-9 w-24 rounded-lg spatial-skeleton" />
              ) : (
                <p className="text-3xl font-semibold tracking-tight text-spatial-ink tabular-nums">
                  {stat.value !== null ? formatNumber(stat.value) : "0"}
                </p>
              )}
              {stat.share !== null ? (
                <div className="mt-3 space-y-1.5">
                  <div className="flex justify-between text-[11px] text-spatial-muted tabular-nums">
                    <span>Mode share</span>
                    <span>{stat.share}%</span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-black/5 dark:bg-white/10 overflow-hidden">
                    <div
                      className={`h-full rounded-full ${stat.barColor} transition-all duration-spatial ease-spatial`}
                      style={{ width: `${stat.share}%` }}
                    />
                  </div>
                </div>
              ) : (
                <p className="mt-3 text-[11px] text-spatial-muted">
                  {stat.label === "Emission Factors"
                    ? "Active deterministic reference factors"
                    : "Run Simulate Sample or save calculations"}
                </p>
              )}
            </Card>
          </div>
        ))}
      </section>

      {/* Persisted Records & Analytical Separation */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6 mb-6">
        <Card material="frosted" className="xl:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="text-lg font-semibold text-spatial-ink">
                Persisted Synthetic Emission Ledger
              </h2>
              <p className="text-xs text-spatial-secondary">
                Audited records stored in PostgreSQL (ESTIMATED only; save new runs from Calculator)
              </p>
            </div>
            <Link
              href="/calculator"
              className="inline-flex items-center justify-center min-h-[36px] px-3 rounded-xl material-crystal text-xs font-medium text-spatial-ink hover:brightness-105"
            >
              New Calculation
            </Link>
          </div>
          <DataTable
            columns={[
              {
                key: "transport_mode",
                header: "Mode",
                render: (v) => <ModeBadge mode={String(v || "")} />,
              },
              {
                key: "pollutant",
                header: "Pollutant",
                render: (v) => (
                  <span className="font-mono text-xs font-semibold text-spatial-ink">
                    {String(v || "–")}
                  </span>
                ),
              },
              {
                key: "emission_value",
                header: "Value",
                align: "right",
                render: (v) => (
                  <span className="font-mono font-medium text-spatial-ink">
                    {formatNumber(Number(v))}
                  </span>
                ),
              },
              {
                key: "emission_unit",
                header: "Unit",
                render: (v) => (
                  <span className="text-xs text-spatial-muted">{String(v || "–")}</span>
                ),
              },
              {
                key: "provenance_class",
                header: "Provenance",
                render: (v) => (
                  <Badge variant="warning" className="text-[10px]">
                    {String(v || "ESTIMATED")}
                  </Badge>
                ),
              },
              { key: "reporting_period", header: "Period" },
            ]}
            data={records}
            loading={loading}
            pageSize={6}
            emptyMessage="No persisted records yet. Use Emission Calculator -> Save to Ledger."
          />
        </Card>

        <Card material="crystal" hover>
          <h2 className="text-lg font-semibold text-spatial-ink mb-1">
            GHG vs. Local Pollutant Summary
          </h2>
          <p className="text-xs text-spatial-secondary mb-4">
            CO2 (GHG) and local pollutants (NOx, PM, SOx, HC, CO) are never combined
          </p>
          <div className="space-y-4">
            {modeComparisonRows.length === 0 ? (
              <p className="text-sm text-spatial-muted py-5 px-4 text-center border border-dashed border-black/10 dark:border-white/10 rounded-xl">
                Persist calculations to view mode-separated GHG and local pollutant totals.
              </p>
            ) : (
              <div className="space-y-3">
                {modeComparisonRows.map((m) => (
                  <div
                    key={m.transport_mode}
                    className="p-3.5 rounded-xl bg-black/[0.03] dark:bg-white/[0.04] space-y-1.5"
                  >
                    <div className="flex items-center justify-between">
                      <ModeBadge mode={m.transport_mode} />
                      <Badge variant="warning" className="text-[10px]">
                        {m.provenance_classes.join(", ")}
                      </Badge>
                    </div>
                    <div className="flex justify-between text-xs text-spatial-secondary tabular-nums">
                      <span>GHG (CO2)</span>
                      <span className="font-mono text-spatial-ink">
                        {formatNumber(m.ghg_total_g)} g
                      </span>
                    </div>
                    <div className="flex justify-between text-xs text-spatial-secondary tabular-nums">
                      <span>Local Air Pollutants</span>
                      <span className="font-mono text-spatial-ink">
                        {formatNumber(m.local_air_pollutant_total_g)} g
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {indiaStates.length > 0 && (
              <div className="pt-3 border-t border-black/5 dark:border-white/10 space-y-2.5">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold uppercase tracking-wider text-spatial-muted">
                    Top Corridor States (kt CO2e)
                  </p>
                  <Link
                    href="/india-map"
                    className="text-xs font-medium text-spatial-accent hover:underline"
                  >
                    3D Map →
                  </Link>
                </div>
                <TopStatesBarChart states={indiaStates} limit={5} />
              </div>
            )}
          </div>
        </Card>
      </div>

      {/* Mode Comparison SVG Charts (GHG vs Local Pollutants strictly separated) */}
      <section aria-label="Mode Emissions Comparison Charts" className="mb-6">
        <Card material="frosted">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="text-lg font-semibold text-spatial-ink">
                Multi-Modal Inventory Charts
              </h2>
              <p className="text-xs text-spatial-secondary">
                Separate climate (CO2) and local air quality (NOx, SOx, PM) distributions across modes
              </p>
            </div>
            <Badge variant="secondary" className="font-mono text-[10px]">
              ESTIMATED · NON-COMPOSITE
            </Badge>
          </div>
          <ModePollutantChart byMode={modeComparisonRows} />
        </Card>
      </section>

      {/* Main Grid: Registry + System Health */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6 mb-6">
        <Card material="frosted" className="xl:col-span-2">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="text-lg font-semibold text-spatial-ink">
                Emission Factor Registry
              </h2>
              <p className="text-xs text-spatial-secondary">
                Versioned deterministic reference factors across transport modes (g/km)
              </p>
            </div>
            <div className="w-full sm:w-64">
              <Input
                aria-label="Filter emission factors"
                placeholder="Filter mode, fuel, pollutant…"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>
          </div>

          <DataTable
            columns={[
              {
                key: "transport_mode",
                header: "Mode",
                render: (v) => <ModeBadge mode={String(v || "")} />,
              },
              {
                key: "fuel_category",
                header: "Fuel",
                render: (v) => (
                  <span className="capitalize text-spatial-ink">
                    {String(v || "–").replace(/_/g, " ")}
                  </span>
                ),
              },
              {
                key: "pollutant",
                header: "Pollutant",
                render: (v) => (
                  <span className="font-mono text-xs font-semibold text-spatial-ink">
                    {String(v || "–")}
                  </span>
                ),
              },
              {
                key: "value",
                header: "Value",
                align: "right",
                render: (v) => (
                  <span className="font-mono font-medium text-spatial-ink">
                    {formatNumber(Number(v))}
                  </span>
                ),
              },
              {
                key: "unit",
                header: "Unit",
                render: (v) => (
                  <span className="text-xs text-spatial-muted">{String(v || "–")}</span>
                ),
              },
            ]}
            data={filteredFactors}
            loading={loading}
            pageSize={8}
            emptyMessage="No emission factors match your filter."
          />
        </Card>

        <Card material="crystal" hover>
          <h2 className="text-lg font-semibold text-spatial-ink mb-1">
            System Integrity
          </h2>
          <p className="text-xs text-spatial-secondary mb-5">
            Runtime boundary and API service telemetry
          </p>

          <div className="space-y-3 text-sm">
            <div className="flex items-center justify-between p-3 rounded-xl bg-black/[0.03] dark:bg-white/[0.04]">
              <span className="text-spatial-secondary">API Status</span>
              <Badge variant={health?.status === "ok" ? "success" : "destructive"}>
                {health?.status === "ok" ? "Operational" : "Offline"}
              </Badge>
            </div>
            <div className="flex items-center justify-between p-3 rounded-xl bg-black/[0.03] dark:bg-white/[0.04]">
              <span className="text-spatial-secondary">Database</span>
              <span className="font-mono text-xs text-spatial-ink">
                {health?.integrations?.database || "–"}
              </span>
            </div>
            <div className="flex items-center justify-between p-3 rounded-xl bg-black/[0.03] dark:bg-white/[0.04]">
              <span className="text-spatial-secondary">Supabase / Mongo</span>
              <span className="font-mono text-xs text-spatial-ink">
                {health?.integrations
                  ? `${health.integrations.supabase || "n/a"} / ${health.integrations.mongodb || "n/a"}`
                  : "–"}
              </span>
            </div>
            <div className="flex items-center justify-between p-3 rounded-xl bg-black/[0.03] dark:bg-white/[0.04]">
              <span className="text-spatial-secondary">Synthetic Data Only</span>
              <Badge variant={health?.synthetic_data_only ? "success" : "warning"}>
                {health?.synthetic_data_only ? "Enforced" : "Unknown"}
              </Badge>
            </div>
            <div className="flex items-center justify-between p-3 rounded-xl bg-black/[0.03] dark:bg-white/[0.04]">
              <span className="text-spatial-secondary">Live Gov DB Access</span>
              <Badge variant="secondary">
                {health?.live_gov_db_access ? "Enabled" : "Disabled"}
              </Badge>
            </div>
          </div>
        </Card>
      </div>

      {/* Embedded Interactive India 3D Map */}
      <section aria-label="India 3D Geospatial Overview" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold text-spatial-ink">
              India 3D Geospatial Twin
            </h2>
            <p className="text-xs text-spatial-secondary">
              Interactive 36-state extrusion, freight spines, air trunks, and maritime lanes
            </p>
          </div>
          <Link
            href="/india-map"
            className="inline-flex items-center justify-center min-h-[36px] px-3.5 rounded-xl material-crystal text-xs font-medium text-spatial-ink hover:brightness-105"
          >
            Open Fullscreen 3D Map
          </Link>
        </div>
        <India3DMap compact />
      </section>
    </AppShell>
  )
}
