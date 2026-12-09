"use client"

import { useCallback, useEffect, useState } from "react"
import { AppShell } from "@/components/layout"
import {
  AlertEventRow,
  AlertRuleRow,
  evaluateAlerts,
  exportReportCsv,
  exportReportJson,
  getReportSummary,
  listAlertEvents,
  listAlertRules,
  ReportSummaryResponse,
} from "@/lib/api"
import { useAuth } from "@/contexts/auth-context"
import { useExperience } from "@/contexts/experience-context"
import { formatNumber } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Input, Select } from "@/components/ui/input"
import { Card } from "@/components/ui/card"
import { Badge, ModeBadge, SeverityBadge } from "@/components/ui/badge"
import { ModePollutantChart } from "@/components/ui/spatial-charts"
import { DataTable } from "@/components/ui/table"

export default function ReportsAndAlertsPage() {
  const { user, isAuthenticated, isHydrated } = useAuth()
  const { beginProcessing, endProcessing, notify } = useExperience()
  const [report, setReport] = useState<ReportSummaryResponse | null>(null)
  const [rules, setRules] = useState<AlertRuleRow[]>([])
  const [events, setEvents] = useState<AlertEventRow[]>([])
  const [modeFilter, setModeFilter] = useState<string>("all")
  const [evalMode, setEvalMode] = useState("road")
  const [evalPollutant, setEvalPollutant] = useState("CO2")
  const [evalValue, setEvalValue] = useState("300000")
  const [loading, setLoading] = useState(true)
  const [evaluating, setEvaluating] = useState(false)
  const [error, setError] = useState("")

  const canEvaluate = user?.role === "analyst" || user?.role === "administrator"

  const loadData = useCallback(async () => {
    setLoading(true)
    setError("")
    try {
      const [rep, rl, ev] = await Promise.all([
        getReportSummary(modeFilter),
        listAlertRules(),
        listAlertEvents(25),
      ])
      setReport(rep)
      setRules(Array.isArray(rl) ? rl : [])
      setEvents(Array.isArray(ev) ? ev : [])
    } catch {
      setError("Unable to load reporting and alert telemetry.")
    } finally {
      setLoading(false)
    }
  }, [modeFilter])

  useEffect(() => {
    if (!isHydrated || !isAuthenticated) return
    loadData()
  }, [isAuthenticated, isHydrated, loadData])

  const handleDownloadCsv = async () => {
    beginProcessing()
    try {
      const csvText = await exportReportCsv(modeFilter)
      const blob = new Blob([csvText], { type: "text/csv;charset=utf-8;" })
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement("a")
      anchor.href = url
      anchor.download = "nteis_synthetic_evidence_report.csv"
      anchor.click()
      URL.revokeObjectURL(url)
      notify({
        tone: "success",
        title: "CSV Report Exported",
        message: "Downloaded synthetic evidence ledger with provenance columns.",
      })
    } catch {
      notify({
        tone: "error",
        title: "Export Failed",
        message: "Could not download CSV report from backend.",
      })
    } finally {
      endProcessing()
    }
  }

  const handleDownloadJson = async () => {
    beginProcessing()
    try {
      const payload = await exportReportJson(modeFilter)
      const blob = new Blob([JSON.stringify(payload, null, 2)], {
        type: "application/json;charset=utf-8;",
      })
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement("a")
      anchor.href = url
      anchor.download = "nteis_synthetic_evidence_report.json"
      anchor.click()
      URL.revokeObjectURL(url)
      notify({
        tone: "success",
        title: "JSON Report Exported",
        message: "Downloaded structured synthetic evidence JSON.",
      })
    } catch {
      notify({
        tone: "error",
        title: "Export Failed",
        message: "Could not download JSON report from backend.",
      })
    } finally {
      endProcessing()
    }
  }

  const handleEvaluate = async (e: React.FormEvent) => {
    e.preventDefault()
    const num = parseFloat(evalValue)
    if (Number.isNaN(num) || num < 0) {
      setError("Observed value must be non-negative.")
      return
    }
    setEvaluating(true)
    setError("")
    beginProcessing()
    try {
      const res = await evaluateAlerts({
        transport_mode: evalMode,
        pollutant: evalPollutant,
        observed_value: num,
      })
      notify({
        tone: res.triggered_count > 0 ? "warning" : "success",
        title: "Threshold Check Complete",
        message: `${res.triggered_count} informational alert(s) triggered across ${res.evaluated_rules} rule(s).`,
      })
      await loadData()
    } catch {
      setError("Threshold evaluation failed (requires analyst or administrator role).")
    } finally {
      endProcessing()
      setEvaluating(false)
    }
  }

  return (
    <AppShell
      title="Reports & Informational Alerts"
      subtitle="Evidence-based ledger summaries, CSV exports, and non-regulatory prototype threshold checks"
      headerActions={
        <div className="flex items-center gap-2">
          <div className="w-32">
            <Select
              aria-label="Filter report mode"
              compact
              value={modeFilter}
              onChange={(e) => setModeFilter(e.target.value)}
            >
              <option value="all" className="bg-white dark:bg-slate-900">All Modes</option>
              <option value="road" className="bg-white dark:bg-slate-900">Road</option>
              <option value="aviation" className="bg-white dark:bg-slate-900">Aviation</option>
              <option value="maritime" className="bg-white dark:bg-slate-900">Maritime</option>
            </Select>
          </div>
          <Button variant="glass" size="sm" onClick={handleDownloadCsv}>
            Export CSV
          </Button>
          <Button variant="outline" size="sm" onClick={handleDownloadJson}>
            Export JSON
          </Button>
        </div>
      }
    >
      {error && (
        <div
          role="alert"
          className="mb-6 rounded-xl bg-red-500/10 border border-red-500/25 px-4 py-3 text-sm text-red-700 dark:text-red-300"
        >
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 mb-6">
        <Card material="crystal" className="lg:col-span-7">
          <div className="flex items-center justify-between gap-2 mb-3">
            <h2 className="text-lg font-semibold text-spatial-ink">
              Evidence Report Summary
            </h2>
            <Badge variant="warning">SYNTHETIC · NON-REGULATORY</Badge>
          </div>
          {report ? (
            <div className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-sm">
                <div className="p-3 rounded-xl bg-black/[0.03] dark:bg-white/[0.04]">
                  <p className="text-xs text-spatial-muted">Persisted Records</p>
                  <p className="text-2xl font-semibold text-spatial-ink tabular-nums">
                    {formatNumber(report.summary.total_records)}
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-black/[0.03] dark:bg-white/[0.04]">
                  <p className="text-xs text-spatial-muted">Methodology</p>
                  <p className="font-mono text-sm text-spatial-ink mt-1">
                    {report.methodology_version}
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-black/[0.03] dark:bg-white/[0.04]">
                  <p className="text-xs text-spatial-muted">Generated By</p>
                  <p className="font-mono text-sm text-spatial-ink mt-1 truncate">
                    {report.generated_by || "authenticated"}
                  </p>
                </div>
              </div>
              <ModePollutantChart byMode={report.summary.by_mode} />
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-spatial-muted mb-2">
                  Scientific &amp; Legal Limitations
                </p>
                <ul className="list-disc pl-5 text-xs text-spatial-secondary space-y-1">
                  {report.limitations.map((lim) => (
                    <li key={lim}>{lim}</li>
                  ))}
                </ul>
              </div>
            </div>
          ) : (
            <p className="text-sm text-spatial-muted">
              {loading ? "Loading report summary…" : "No report summary available."}
            </p>
          )}
        </Card>

        <Card material="frosted" className="lg:col-span-5">
          <h2 className="text-lg font-semibold text-spatial-ink mb-1">
            Evaluate Threshold Rule
          </h2>
          <p className="text-xs text-spatial-secondary mb-4">
            Prototype advisory check only — never issues regulatory penalties or notices.
          </p>
          <form onSubmit={handleEvaluate} className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <Select
                id="eval-mode"
                label="Mode"
                compact
                value={evalMode}
                onChange={(e) => setEvalMode(e.target.value)}
              >
                <option value="road" className="bg-white dark:bg-slate-900">road</option>
                <option value="aviation" className="bg-white dark:bg-slate-900">aviation</option>
                <option value="maritime" className="bg-white dark:bg-slate-900">maritime</option>
              </Select>
              <Select
                id="eval-pollutant"
                label="Pollutant"
                compact
                value={evalPollutant}
                onChange={(e) => setEvalPollutant(e.target.value)}
              >
                <option value="CO2" className="bg-white dark:bg-slate-900">CO2</option>
                <option value="NOx" className="bg-white dark:bg-slate-900">NOx</option>
                <option value="SOx" className="bg-white dark:bg-slate-900">SOx</option>
              </Select>
            </div>
            <Input
              label="Estimated Value (g)"
              type="number"
              min="0"
              step="any"
              value={evalValue}
              onChange={(e) => setEvalValue(e.target.value)}
              required
            />
            <Button
              type="submit"
              className="w-full"
              disabled={!canEvaluate}
              isLoading={evaluating}
            >
              {canEvaluate ? "Run Informational Check" : "Evaluate (Analyst+)"}
            </Button>
          </form>
        </Card>
      </div>

      <div className="space-y-6">
        <Card material="frosted">
          <h2 className="text-lg font-semibold text-spatial-ink mb-1">
            Documented Threshold Rules
          </h2>
          <p className="text-xs text-spatial-secondary mb-4">
            Every threshold specifies unit, averaging period, governing reference, and scope
          </p>
          <DataTable
            columns={[
              {
                key: "rule_code",
                header: "Rule Code",
                render: (v) => (
                  <span className="font-mono text-xs font-semibold text-spatial-accent">
                    {String(v || "–")}
                  </span>
                ),
              },
              {
                key: "transport_mode",
                header: "Mode",
                render: (v) => <ModeBadge mode={String(v || "")} />,
              },
              {
                key: "pollutant",
                header: "Pollutant",
                render: (v) => (
                  <span className="font-mono text-xs font-semibold">{String(v || "–")}</span>
                ),
              },
              {
                key: "threshold_value",
                header: "Threshold",
                align: "right",
                render: (v) => (
                  <span className="font-mono font-medium">{formatNumber(Number(v))}</span>
                ),
              },
              { key: "unit", header: "Unit" },
              {
                key: "severity",
                header: "Severity",
                render: (v) => <SeverityBadge severity={String(v || "info")} />,
              },
              { key: "governing_reference", header: "Reference" },
            ]}
            data={rules}
            loading={loading}
            pageSize={6}
            emptyMessage="No alert rules configured."
          />
        </Card>

        <Card material="frosted">
          <h2 className="text-lg font-semibold text-spatial-ink mb-1">
            Recent Informational Alert Events
          </h2>
          <p className="text-xs text-spatial-secondary mb-4">
            Logged advisory evaluations over synthetic estimates
          </p>
          <DataTable
            columns={[
              {
                key: "rule_code",
                header: "Rule",
                render: (v) => (
                  <span className="font-mono text-xs font-semibold text-spatial-accent">
                    {String(v || "–")}
                  </span>
                ),
              },
              {
                key: "transport_mode",
                header: "Mode",
                render: (v) => <ModeBadge mode={String(v || "")} />,
              },
              {
                key: "pollutant",
                header: "Pollutant",
                render: (v) => (
                  <span className="font-mono text-xs font-semibold">{String(v || "–")}</span>
                ),
              },
              {
                key: "observed_value",
                header: "Observed",
                align: "right",
                render: (v) => (
                  <span className="font-mono font-medium">{formatNumber(Number(v))}</span>
                ),
              },
              {
                key: "threshold_value",
                header: "Threshold",
                align: "right",
                render: (v) => (
                  <span className="font-mono text-spatial-secondary">
                    {formatNumber(Number(v))}
                  </span>
                ),
              },
              {
                key: "severity",
                header: "Severity",
                render: (v) => <SeverityBadge severity={String(v || "info")} />,
              },
              { key: "message", header: "Details" },
            ]}
            data={events}
            loading={loading}
            pageSize={6}
            emptyMessage="No alert events logged yet."
          />
        </Card>
      </div>
    </AppShell>
  )
}
