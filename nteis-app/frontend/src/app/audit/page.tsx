"use client"

import { useEffect, useState } from "react"
import { AppShell } from "@/components/layout"
import { useAuth } from "@/contexts/auth-context"
import {
  AuditLogRow,
  healthCheck,
  HealthStatus,
  listAuditLogs,
  listMyAuditLogs,
} from "@/lib/api"
import { formatDateTime, truncate } from "@/lib/utils"
import { Card } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { DataTable } from "@/components/ui/table"

export default function AuditAndGovernancePage() {
  const { user, isAuthenticated, isHydrated } = useAuth()
  const [health, setHealth] = useState<HealthStatus | null>(null)
  const [logs, setLogs] = useState<AuditLogRow[]>([])
  const [loading, setLoading] = useState(true)
  const [scopeNotice, setScopeNotice] = useState("")

  const canAudit =
    user?.role === "auditor" || user?.role === "administrator"

  useEffect(() => {
    if (!isHydrated || !isAuthenticated) return
    let active = true
    async function load() {
      setLoading(true)
      setScopeNotice("")
      try {
        const [h, auditRows] = await Promise.all([
          healthCheck(),
          canAudit ? listAuditLogs(50) : listMyAuditLogs(50),
        ])
        if (!active) return
        setHealth(h)
        setLogs(Array.isArray(auditRows) ? auditRows : [])
        if (!canAudit) {
          setScopeNotice(
            "Showing your own session & activity audit events (global ledger inspection requires auditor or administrator role).",
          )
        }
      } catch {
        if (active) {
          setScopeNotice("Unable to retrieve audit log stream.")
        }
      } finally {
        if (active) setLoading(false)
      }
    }
    load()
    return () => {
      active = false
    }
  }, [canAudit, isAuthenticated, isHydrated])

  return (
    <AppShell
      title="Governance & Audit Trail"
      subtitle="Data provenance boundaries, storage/database isolation, and immutable audit events"
    >
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
        <Card material="crystal">
          <p className="text-xs font-semibold uppercase tracking-wider text-spatial-muted mb-1">
            Relational Store (PostgreSQL)
          </p>
          <p className="font-mono text-sm text-spatial-ink">
            {health?.integrations?.database || "unknown"}
          </p>
        </Card>
        <Card material="crystal">
          <p className="text-xs font-semibold uppercase tracking-wider text-spatial-muted mb-1">
            Supabase RLS / Storage
          </p>
          <p className="font-mono text-sm text-spatial-ink">
            {health?.integrations?.supabase || "unknown"}
          </p>
        </Card>
        <Card material="crystal">
          <p className="text-xs font-semibold uppercase tracking-wider text-spatial-muted mb-1">
            MongoDB Metadata Store
          </p>
          <p className="font-mono text-sm text-spatial-ink">
            {health?.integrations?.mongodb || "disabled"}
          </p>
        </Card>
      </div>

      <Card material="frosted">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div>
            <h2 className="text-lg font-semibold text-spatial-ink">
              {canAudit ? "System Governance Audit Log" : "My Session & Activity Audit Log"}
            </h2>
            <p className="text-xs text-spatial-secondary">
              Tracks authentication events, record creation, exports, and alerts without storing secrets
            </p>
          </div>
          <Badge variant={canAudit ? "success" : "secondary"}>
            Role: {user?.role || "guest"}
          </Badge>
        </div>

        {scopeNotice && (
          <div
            role="note"
            className="mb-4 rounded-xl border border-black/10 dark:border-white/10 bg-black/[0.02] dark:bg-white/[0.03] px-4 py-2.5 text-xs text-spatial-secondary"
          >
            {scopeNotice}
          </div>
        )}

        <DataTable
          columns={[
            {
              key: "created_at",
              header: "Timestamp",
              render: (v) => (
                <span className="font-mono text-xs text-spatial-secondary">
                  {formatDateTime(String(v || ""))}
                </span>
              ),
            },
            {
              key: "actor_id",
              header: "Actor",
              render: (v) => (
                <span className="font-medium text-spatial-ink">
                  {v ? String(v) : "system"}
                </span>
              ),
            },
            {
              key: "action",
              header: "Action",
              render: (v) => (
                <Badge variant="default" className="font-mono text-[10px]">
                  {String(v || "–")}
                </Badge>
              ),
            },
            {
              key: "resource_type",
              header: "Resource",
              render: (v) => (
                <span className="text-xs text-spatial-secondary">
                  {String(v || "–")}
                </span>
              ),
            },
            {
              key: "resource_id",
              header: "Resource ID",
              render: (v) => (
                <span className="font-mono text-xs text-spatial-muted">
                  {v ? truncate(String(v), 18) : "–"}
                </span>
              ),
            },
          ]}
          data={logs}
          loading={loading}
          pageSize={10}
          emptyMessage="No audit events recorded yet."
        />
      </Card>
    </AppShell>
  )
}
