"use client"

import { useCallback, useEffect, useState } from "react"
import { AppShell } from "@/components/layout"
import { useAuth } from "@/contexts/auth-context"
import {
  EmissionRecordRow,
  IndicatorDefinition,
  listEmissionRecords,
  listIndicators,
} from "@/lib/api"
import { formatNumber } from "@/lib/utils"
import { Card } from "@/components/ui/card"
import { Badge, ModeBadge } from "@/components/ui/badge"
import { DataTable } from "@/components/ui/table"

type DomainKey = "road" | "aviation" | "maritime"

const DOMAIN_META: Record<
  DomainKey,
  { title: string; scope: string; boundaries: string[] }
> = {
  road: {
    title: "Road Transportation Intelligence",
    scope:
      "Covers 2W, 3W, passenger cars, LCV, HCV, and buses across petrol, E20, diesel, CNG, CBG, hybrid, and electric powertrains (EV tailpipe CO2 = 0).",
    boundaries: [
      "Zero live VAHAN, SARATHI, PUCC, or AIS-140 connectivity.",
      "No private-vehicle tracking or citizen movement histories.",
    ],
  },
  aviation: {
    title: "Aviation Environmental Intelligence",
    scope:
      "Separates domestic vs. international operational flight estimates across CO2, NOx, HC, and CO without conflating operational figures with CORSIA filings.",
    boundaries: [
      "No live DGCA flight telemetry or air traffic management integration.",
      "CORSIA state-pair eligibility requires separate regulatory assessment.",
    ],
  },
  maritime: {
    title: "Maritime & Coastal Environmental Intelligence",
    scope:
      "Covers coastal and international shipping estimates across CO2, SOx, NOx, and PM using synthetic IMO identifiers (SYN-IMO-*) only.",
    boundaries: [
      "No live AIS, Sagar Setu, or Port Community System data feeds.",
      "IMO/MARPOL EEXI & CII ratings are distinct from prototype voyage estimates.",
    ],
  },
}

export default function DomainsPage() {
  const { isAuthenticated, isHydrated } = useAuth()
  const [domain, setDomain] = useState<DomainKey>("road")
  const [indicators, setIndicators] = useState<IndicatorDefinition[]>([])
  const [records, setRecords] = useState<EmissionRecordRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")

  const loadDomain = useCallback(async (selected: DomainKey) => {
    setLoading(true)
    setError("")
    try {
      const [indData, recData] = await Promise.all([
        listIndicators(selected),
        listEmissionRecords({ mode: selected, limit: 50 }).catch(() => []),
      ])
      setIndicators(Array.isArray(indData) ? indData : [])
      setRecords(Array.isArray(recData) ? recData : [])
    } catch {
      setError("Failed to load domain indicators and records.")
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (!isHydrated || !isAuthenticated) return
    loadDomain(domain)
  }, [domain, isAuthenticated, isHydrated, loadDomain])

  const meta = DOMAIN_META[domain]

  return (
    <AppShell
      title="Domains & Scientific Indicators"
      subtitle="Road, Aviation, and Maritime domain governance, methodology, and persisted records"
    >
      <div className="flex flex-wrap gap-2 mb-6">
        {(["road", "aviation", "maritime"] as DomainKey[]).map((key) => {
          const active = domain === key
          return (
            <button
              key={key}
              type="button"
              aria-pressed={active}
              onClick={() => setDomain(key)}
              className={`min-h-[40px] px-4 rounded-xl text-sm font-medium capitalize transition-all ${
                active
                  ? "material-crystal text-spatial-ink shadow-sm"
                  : "material-ambient text-spatial-secondary hover:text-spatial-ink"
              }`}
            >
              {key}
            </button>
          )
        })}
      </div>

      {error && (
        <div
          role="alert"
          className="mb-6 rounded-xl bg-red-500/10 border border-red-500/25 px-4 py-3 text-sm text-red-700 dark:text-red-300"
        >
          {error}
        </div>
      )}

      <Card material="crystal" className="mb-6">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-2">
          <div className="flex items-center gap-2.5">
            <ModeBadge mode={domain} />
            <h2 className="text-lg font-semibold text-spatial-ink">{meta.title}</h2>
          </div>
          <div className="flex items-center gap-2">
            <Badge variant="secondary" className="font-mono text-[10px]">
              {indicators.length} Indicators
            </Badge>
            <Badge variant="warning">SYNTHETIC · ESTIMATED</Badge>
          </div>
        </div>
        <p className="text-sm text-spatial-secondary mb-3">{meta.scope}</p>
        <ul className="list-disc pl-5 text-xs text-spatial-muted space-y-1">
          {meta.boundaries.map((b) => (
            <li key={b}>{b}</li>
          ))}
        </ul>
      </Card>

      <div className="space-y-6">
        <Card material="frosted">
          <h2 className="text-lg font-semibold text-spatial-ink mb-1">
            Scientific Indicator Registry ({domain.toUpperCase()})
          </h2>
          <p className="text-xs text-spatial-secondary mb-4">
            Versioned definitions, physical units, validation rules, and documented limitations
          </p>
          <DataTable
            columns={[
              {
                key: "indicator_id",
                header: "ID",
                render: (v) => (
                  <span className="font-mono text-xs font-semibold text-spatial-accent">
                    {String(v || "–")}
                  </span>
                ),
              },
              { key: "indicator_name", header: "Indicator" },
              {
                key: "physical_unit",
                header: "Unit",
                render: (v) => (
                  <Badge variant="secondary" className="font-mono text-[10px]">
                    {String(v || "–")}
                  </Badge>
                ),
              },
              { key: "methodology", header: "Methodology" },
              { key: "known_limitations", header: "Limitations" },
            ]}
            data={indicators}
            loading={loading}
            pageSize={6}
            emptyMessage="No indicators found for this transport domain."
          />
        </Card>

        <Card material="frosted">
          <h2 className="text-lg font-semibold text-spatial-ink mb-1">
            Persisted {domain.toUpperCase()} Observations
          </h2>
          <p className="text-xs text-spatial-secondary mb-4">
            Owner-scoped synthetic records stored in PostgreSQL
          </p>
          <DataTable
            columns={[
              {
                key: "vehicle_category",
                header: "Category",
                render: (v) => (
                  <span className="capitalize">
                    {v ? String(v) : "–"}
                  </span>
                ),
              },
              {
                key: "fuel_category",
                header: "Fuel",
                render: (v) => (
                  <span className="capitalize">
                    {v ? String(v).replace(/_/g, " ") : "–"}
                  </span>
                ),
              },
              {
                key: "distance_km",
                header: "Distance (km)",
                align: "right",
                render: (v) => (
                  <span className="font-mono">
                    {v != null ? formatNumber(Number(v)) : "–"}
                  </span>
                ),
              },
              {
                key: "pollutant",
                header: "Pollutant",
                render: (v) => (
                  <span className="font-mono text-xs font-semibold">{String(v || "–")}</span>
                ),
              },
              {
                key: "emission_value",
                header: "Value",
                align: "right",
                render: (v) => (
                  <span className="font-mono font-medium">
                    {formatNumber(Number(v))}
                  </span>
                ),
              },
              { key: "emission_unit", header: "Unit" },
              {
                key: "provenance_class",
                header: "Provenance",
                render: (v) => (
                  <Badge variant="warning" className="text-[10px]">
                    {String(v || "ESTIMATED")}
                  </Badge>
                ),
              },
            ]}
            data={records}
            loading={loading}
            pageSize={8}
            emptyMessage={`No persisted ${domain} records yet.`}
          />
        </Card>
      </div>
    </AppShell>
  )
}
