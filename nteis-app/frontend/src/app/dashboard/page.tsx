"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import Link from "next/link"
import dynamic from "next/dynamic"
import { AppShell } from "@/components/layout"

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
import {
  generateSyntheticDataset,
  listEmissionFactors,
  healthCheck,
  HealthStatus,
} from "@/lib/api"
import { useExperience } from "@/contexts/experience-context"
import { formatNumber } from "@/lib/utils"
import { Card } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { DataTable } from "@/components/ui/table"

interface EmissionFactorRow extends Record<string, unknown> {
  id: string
  transport_mode: string
  fuel_category: string
  pollutant: string
  value: number
  unit: string
}

export default function DashboardPage() {
  const { beginProcessing, endProcessing, notify } = useExperience()
  const [stats, setStats] = useState<{
    road: number
    aviation: number
    maritime: number
  } | null>(null)
  const [factors, setFactors] = useState<EmissionFactorRow[]>([])
  const [health, setHealth] = useState<HealthStatus | null>(null)
  const [loading, setLoading] = useState(true)
  const [searchQuery, setSearchQuery] = useState("")
  const [loadError, setLoadError] = useState("")

  const loadTelemetry = useCallback(
    async (announce = false) => {
      setLoading(true)
      setLoadError("")
      beginProcessing()
      try {
        const [synthetic, factorsData, healthData] = await Promise.all([
          generateSyntheticDataset(),
          listEmissionFactors(),
          healthCheck(),
        ])
        setStats(synthetic.breakdown)
        setFactors(Array.isArray(factorsData) ? factorsData : [])
        setHealth(healthData)
        if (announce) {
          notify({
            tone: "success",
            title: "Telemetry Refreshed",
            message: "Synthetic dataset and emission factor registry updated.",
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
    loadTelemetry(false)
  }, [loadTelemetry])

  const filteredFactors = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    if (!q) return factors
    return factors.filter((item) =>
      [item.id, item.transport_mode, item.fuel_category, item.pollutant]
        .map((v) => String(v ?? "").toLowerCase())
        .some((text) => text.includes(q)),
    )
  }, [factors, searchQuery])

  const totalRecords =
    (stats?.road ?? 0) + (stats?.aviation ?? 0) + (stats?.maritime ?? 0)

  const statCards = [
    {
      label: "Road Records",
      value: stats?.road ?? null,
      tag: "SYNTHETIC",
      share: totalRecords > 0 && stats ? Math.round((stats.road / totalRecords) * 100) : null,
    },
    {
      label: "Aviation Records",
      value: stats?.aviation ?? null,
      tag: "SYNTHETIC",
      share: totalRecords > 0 && stats ? Math.round((stats.aviation / totalRecords) * 100) : null,
    },
    {
      label: "Maritime Records",
      value: stats?.maritime ?? null,
      tag: "SYNTHETIC",
      share: totalRecords > 0 && stats ? Math.round((stats.maritime / totalRecords) * 100) : null,
    },
    {
      label: "Emission Factors",
      value: factors.length || null,
      tag: "VERSIONED",
      share: null,
    },
  ]

  return (
    <AppShell
      title="National Overview"
      subtitle="Transportation emissions intelligence — synthetic prototype telemetry"
      headerActions={
        <Button
          variant="glass"
          size="sm"
          isLoading={loading}
          onClick={() => loadTelemetry(true)}
        >
          Refresh Telemetry
        </Button>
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

      {/* KPI Telemetry Strip */}
      <section aria-label="Synthetic dataset summary" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 sm:gap-5 mb-6">
        {statCards.map((stat) => (
          <Card key={stat.label} material="frosted" hover tilt>
            <div className="flex items-center justify-between gap-2 mb-3">
              <p className="text-xs font-semibold uppercase tracking-wider text-spatial-secondary">
                {stat.label}
              </p>
              <Badge variant="secondary" className="font-mono text-[10px]">
                {stat.tag}
              </Badge>
            </div>
            <p className="text-3xl font-semibold tracking-tight text-spatial-ink tabular-nums">
              {loading ? "–" : stat.value !== null ? formatNumber(stat.value) : "0"}
            </p>
            {stat.share !== null && (
              <div className="mt-3 space-y-1.5">
                <div className="flex justify-between text-[11px] text-spatial-muted tabular-nums">
                  <span>Mode share</span>
                  <span>{stat.share}%</span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-black/5 dark:bg-white/10 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-spatial-accent transition-all duration-spatial ease-spatial"
                    style={{ width: `${stat.share}%` }}
                  />
                </div>
              </div>
            )}
          </Card>
        ))}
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
                Versioned deterministic reference factors across transport modes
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
              { key: "id", header: "ID" },
              { key: "transport_mode", header: "Mode" },
              { key: "fuel_category", header: "Fuel" },
              { key: "pollutant", header: "Pollutant" },
              { key: "value", header: "Value" },
              { key: "unit", header: "Unit" },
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
              <span className="text-spatial-secondary">Service</span>
              <span className="font-mono text-xs text-spatial-ink">
                {health?.service || "–"}
              </span>
            </div>
            <div className="flex items-center justify-between p-3 rounded-xl bg-black/[0.03] dark:bg-white/[0.04]">
              <span className="text-spatial-secondary">Version</span>
              <span className="font-mono text-xs text-spatial-ink">
                {health?.version || "–"}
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
