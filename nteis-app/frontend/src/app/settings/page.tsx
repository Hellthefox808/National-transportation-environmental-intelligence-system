"use client"

import { useCallback, useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { useAuth } from "@/contexts/auth-context"
import { useExperience } from "@/contexts/experience-context"
import { healthCheck, HealthStatus } from "@/lib/api"
import { AppShell } from "@/components/layout"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { SpatialDialog } from "@/components/spatial/spatial-dialog"
import { MotionMode, ParticleQuality, SpatialTheme } from "@/lib/motion/tokens"

export default function SettingsPage() {
  const { user, logout, isAuthenticated, isHydrated } = useAuth()
  const {
    theme,
    setTheme,
    motionMode,
    setMotionMode,
    particleQuality,
    setParticleQuality,
    notify,
  } = useExperience()
  const router = useRouter()

  const [health, setHealth] = useState<HealthStatus | null>(null)
  const [healthLoading, setHealthLoading] = useState(true)
  const [healthError, setHealthError] = useState("")
  const [confirmSignOut, setConfirmSignOut] = useState(false)

  const loadHealthTelemetry = useCallback(async () => {
    setHealthLoading(true)
    setHealthError("")
    try {
      const status = await healthCheck()
      setHealth(status)
    } catch {
      setHealthError("Unable to reach backend /api/v1/health endpoint.")
    } finally {
      setHealthLoading(false)
    }
  }, [])

  useEffect(() => {
    if (!isHydrated || !isAuthenticated) return
    loadHealthTelemetry()
  }, [isAuthenticated, isHydrated, loadHealthTelemetry])

  const handleConfirmLogout = () => {
    setConfirmSignOut(false)
    logout()
    notify({
      tone: "info",
      title: "Signed Out",
      message: "Your NTEIS prototype session has been closed.",
    })
    router.push("/login")
  }

  return (
    <AppShell
      title="Settings"
      subtitle="Spatial interface preferences, motion controls, and session management"
    >
      <div className="max-w-3xl space-y-6">
        {/* Spatial Appearance & Motion Engine */}
        <Card material="crystal">
          <h2 className="text-lg font-semibold text-spatial-ink mb-1">
            Spatial Experience & Motion Engine
          </h2>
          <p className="text-xs text-spatial-secondary mb-5">
            Configure glass surface lighting, motion intensity, and 4D particle rendering
          </p>

          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl bg-black/[0.03] dark:bg-white/[0.04]">
              <div>
                <p className="text-sm font-medium text-spatial-ink">
                  Spatial Theme
                </p>
                <p className="text-xs text-spatial-secondary">
                  Light alabaster or dark obsidian glass material calibration
                </p>
              </div>
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-black/[0.05] dark:bg-white/[0.06] shrink-0">
                {(["light", "dark"] as SpatialTheme[]).map((option) => (
                  <button
                    key={option}
                    type="button"
                    aria-pressed={theme === option}
                    onClick={() => setTheme(option)}
                    className={`min-h-[36px] px-3 rounded-lg text-xs font-medium capitalize transition-all ${
                      theme === option
                        ? "material-crystal text-spatial-ink"
                        : "text-spatial-secondary hover:text-spatial-ink"
                    }`}
                  >
                    {option}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl bg-black/[0.03] dark:bg-white/[0.04]">
              <div>
                <p className="text-sm font-medium text-spatial-ink">
                  Motion System
                </p>
                <p className="text-xs text-spatial-secondary">
                  Respects OS prefers-reduced-motion or manual override
                </p>
              </div>
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-black/[0.05] dark:bg-white/[0.06] shrink-0">
                {(["full", "reduced"] as MotionMode[]).map((option) => (
                  <button
                    key={option}
                    type="button"
                    aria-pressed={motionMode === option}
                    onClick={() => setMotionMode(option)}
                    className={`min-h-[36px] px-3 rounded-lg text-xs font-medium capitalize transition-all ${
                      motionMode === option
                        ? "material-crystal text-spatial-ink"
                        : "text-spatial-secondary hover:text-spatial-ink"
                    }`}
                  >
                    {option}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl bg-black/[0.03] dark:bg-white/[0.04]">
              <div>
                <p className="text-sm font-medium text-spatial-ink">
                  4D Particle Density
                </p>
                <p className="text-xs text-spatial-secondary">
                  Adaptive Canvas 2D spatial-temporal field
                </p>
              </div>
              <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-black/[0.05] dark:bg-white/[0.06] shrink-0">
                {(["auto", "minimal", "off"] as ParticleQuality[]).map((option) => (
                  <button
                    key={option}
                    type="button"
                    aria-pressed={particleQuality === option}
                    onClick={() => setParticleQuality(option)}
                    className={`min-h-[36px] px-3 rounded-lg text-xs font-medium capitalize transition-all ${
                      particleQuality === option
                        ? "material-crystal text-spatial-ink"
                        : "text-spatial-secondary hover:text-spatial-ink"
                    }`}
                  >
                    {option}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </Card>

        {/* Account */}
        <Card material="frosted">
          <h2 className="text-lg font-semibold text-spatial-ink mb-4">
            Account Telemetry
          </h2>
          <div className="space-y-3">
            <div className="flex items-center justify-between p-4 rounded-xl bg-black/[0.03] dark:bg-white/[0.04]">
              <div>
                <p className="text-sm font-medium text-spatial-ink">Username</p>
                <p className="text-xs text-spatial-secondary font-mono">
                  {user?.username || "Guest"}
                </p>
              </div>
              <Badge variant="secondary">{user?.role || "guest"}</Badge>
            </div>
            <div className="flex items-center justify-between p-4 rounded-xl bg-black/[0.03] dark:bg-white/[0.04]">
              <div>
                <p className="text-sm font-medium text-spatial-ink">
                  Access Boundary
                </p>
                <p className="text-xs text-spatial-secondary">
                  Prototype access level
                </p>
              </div>
              <Badge variant="success">Active</Badge>
            </div>
          </div>
        </Card>

        {/* Server Runtime Boundary Telemetry */}
        <Card material="frosted">
          <div className="flex items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="text-lg font-semibold text-spatial-ink">
                Runtime Boundary Telemetry
              </h2>
              <p className="text-xs text-spatial-secondary">
                Live server-enforced configuration reported by /api/v1/health
              </p>
            </div>
            <Button
              variant="glass"
              size="sm"
              isLoading={healthLoading}
              onClick={loadHealthTelemetry}
            >
              Refresh
            </Button>
          </div>
          {healthError && (
            <div
              role="alert"
              className="mb-3 rounded-xl bg-red-500/10 border border-red-500/25 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300"
            >
              {healthError}
            </div>
          )}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-4 p-4 rounded-xl bg-black/[0.03] dark:bg-white/[0.04]">
              <div>
                <p className="text-sm font-medium text-spatial-ink">
                  API Status &amp; Service
                </p>
                <p className="text-xs text-spatial-secondary font-mono">
                  {health ? `${health.service} (${health.version})` : "Awaiting response"}
                </p>
              </div>
              <Badge variant={health?.status === "ok" ? "success" : "destructive"}>
                {healthLoading ? "Checking…" : health?.status || "Offline"}
              </Badge>
            </div>

            <div className="flex items-center justify-between gap-4 p-4 rounded-xl bg-black/[0.03] dark:bg-white/[0.04]">
              <div>
                <p className="text-sm font-medium text-spatial-ink">
                  Prototype &amp; Synthetic Enforcement
                </p>
                <p className="text-xs text-spatial-secondary">
                  Server-side synthetic-only data boundary (read-only)
                </p>
              </div>
              <Badge variant={health?.synthetic_data_only ? "success" : "warning"}>
                {health
                  ? health.synthetic_data_only
                    ? "Synthetic Only"
                    : "Non-Synthetic"
                  : "Unknown"}
              </Badge>
            </div>

            <div className="flex items-center justify-between gap-4 p-4 rounded-xl bg-black/[0.03] dark:bg-white/[0.04]">
              <div>
                <p className="text-sm font-medium text-spatial-ink">
                  Live Government Registry Access
                </p>
                <p className="text-xs text-spatial-secondary">
                  VAHAN, DGCA, and DG Shipping remain disconnected in v0.2
                </p>
              </div>
              <Badge variant="secondary">
                {health?.live_gov_db_access ? "Connected" : "Disabled"}
              </Badge>
            </div>
          </div>
        </Card>

        {/* Session Control */}
        <Card material="frosted">
          <h2 className="text-lg font-semibold text-spatial-ink mb-2">
            Session Control
          </h2>
          <p className="text-xs text-spatial-secondary mb-4">
            End your current authenticated prototype session cleanly.
          </p>
          <Button
            variant="destructive"
            className="w-full sm:w-auto"
            onClick={() => setConfirmSignOut(true)}
          >
            Sign Out
          </Button>
        </Card>
      </div>

      <SpatialDialog
        open={confirmSignOut}
        title="Sign out of NTEIS?"
        description="Your current prototype session token will be cleared from this browser."
        confirmLabel="Sign Out"
        cancelLabel="Stay Signed In"
        confirmVariant="destructive"
        onConfirm={handleConfirmLogout}
        onCancel={() => setConfirmSignOut(false)}
      />
    </AppShell>
  )
}
