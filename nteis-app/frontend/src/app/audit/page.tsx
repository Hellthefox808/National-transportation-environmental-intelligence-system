"use client"

import { useEffect, useState } from "react"
import { AppShell } from "@/components/layout"
import { useAuth } from "@/contexts/auth-context"
import {
  AuditLogRow,
  healthCheck,
  HealthStatus,
  listAuditLogs,
} from "@/lib/api"
import { Card } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { DataTable } from "@/components/ui/table"

export default function AuditAndGovernancePage() {
  const { user } = useAuth()
  const [health, setHealth] = useState<HealthStatus | null>(null)
  const [logs, setLogs] = useState<AuditLogRow[]>([])
  const [loading, setLoading] = useState(true)
  const [restrictedNotice, setRestrictedNotice] = useState("")

  const canAudit =
    user?.role === "auditor" || user?.role === "administrator"

  useEffect(() => {
    let active = true
    async function load() {
      setLoading(true)
      setRestrictedNotice("")
      try {
        const h = await healthCheck()
        if (!active) return
        setHealth(h)
        if (canAudit) {
          const auditRows = await listAuditLogs(50)
          if (active) setLogs(Array.isArray(auditRows) ? auditRows : [])
        } else {
          setRestrictedNotice(
            "Audit log inspection requires auditor or administrator role.",
          )
        }
      } catch {
        if (active) {
          setRestrictedNotice("Unable to retrieve audit log stream.")
        }
      } finally {
        if (active) setLoading(false)
      }
    }
    load()
    return () => {
      active = false
    }
  }, [canAudit])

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
              Immutable Audit Log
            </h2>
            <p className="text-xs text-spatial-secondary">
              Tracks record creation and threshold evaluations without storing secrets or PII
            </p>
          </div>
          <Badge variant={canAudit ? "success" : "secondary"}>
            Role: {user?.role || "guest"}
          </Badge>
        </div>

        {restrictedNotice ? (
          <div className="p-6 rounded-xl border border-dashed border-black/10 dark:border-white/10 text-sm text-spatial-secondary text-center">
            {restrictedNotice}
          </div>
        ) : (
          <DataTable
            columns={[
              { key: "created_at", header: "Timestamp" },
              { key: "actor_id", header: "Actor" },
              { key: "action", header: "Action" },
              { key: "resource_type", header: "Resource" },
              { key: "resource_id", header: "Resource ID" },
            ]}
            data={logs}
            loading={loading}
            pageSize={10}
            emptyMessage="No audit events recorded yet."
          />
        )}
      </Card>
    </AppShell>
  )
}
