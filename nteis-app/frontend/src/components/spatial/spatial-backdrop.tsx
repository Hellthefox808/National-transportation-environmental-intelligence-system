"use client"

import React from "react"
import { useExperience } from "@/contexts/experience-context"
import { SpatialParticleCanvas } from "./spatial-particle-canvas"
import { cn } from "@/lib/utils"

export function SpatialBackdrop() {
  const { notifications, dismissNotification } = useExperience()

  return (
    <>
      {/* Layer 0 — Environment ambient field */}
      <div
        aria-hidden="true"
        className="fixed inset-0 pointer-events-none z-0 overflow-hidden"
      >
        <div
          className="absolute -top-40 -left-32 w-[36rem] h-[36rem] rounded-full opacity-60 dark:opacity-35 blur-3xl"
          style={{
            background:
              "radial-gradient(circle, rgba(15, 118, 110, 0.14) 0%, transparent 70%)",
          }}
        />
        <div
          className="absolute top-1/3 -right-32 w-[32rem] h-[32rem] rounded-full opacity-50 dark:opacity-30 blur-3xl"
          style={{
            background:
              "radial-gradient(circle, rgba(71, 85, 105, 0.12) 0%, transparent 70%)",
          }}
        />
        <div
          className="absolute -bottom-48 left-1/4 w-[38rem] h-[38rem] rounded-full opacity-40 dark:opacity-25 blur-3xl"
          style={{
            background:
              "radial-gradient(circle, rgba(15, 118, 110, 0.08) 0%, transparent 70%)",
          }}
        />
      </div>

      {/* Layer 1 — Spatial 4D particle canvas */}
      <SpatialParticleCanvas />

      {/* Layer 4 — Floating notifications */}
      <div
        aria-live="polite"
        aria-label="System notifications"
        className="fixed bottom-4 right-4 z-40 flex flex-col gap-2 w-[calc(100vw-2rem)] max-w-sm pointer-events-none"
      >
        {notifications.map((note) => (
          <div
            key={note.id}
            role="status"
            className={cn(
              "pointer-events-auto rounded-xl px-4 py-3 material-crystal animate-spatial-enter flex items-start justify-between gap-3",
              note.tone === "error" && "border-red-500/40",
              note.tone === "success" && "border-emerald-500/40",
              note.tone === "warning" && "border-amber-500/40",
            )}
          >
            <div className="min-w-0">
              <p className="text-sm font-semibold text-spatial-ink">
                {note.title}
              </p>
              {note.message && (
                <p className="text-xs text-spatial-secondary mt-0.5 break-words">
                  {note.message}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => dismissNotification(note.id)}
              aria-label="Dismiss notification"
              className="shrink-0 rounded-md px-1.5 py-0.5 text-xs text-spatial-muted hover:text-spatial-ink hover:bg-black/5 dark:hover:bg-white/10"
            >
              ✕
            </button>
          </div>
        ))}
      </div>
    </>
  )
}
