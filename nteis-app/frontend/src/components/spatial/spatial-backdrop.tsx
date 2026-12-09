"use client"

import React, { useEffect, useRef } from "react"
import { animate, createAnimatable, createScope, type Scope } from "animejs"
import { useExperience } from "@/contexts/experience-context"
import { SpatialParticleCanvas } from "./spatial-particle-canvas"
import { cn } from "@/lib/utils"

export function SpatialBackdrop() {
  const { motionMode, notifications, dismissNotification } = useExperience()
  const fieldRef = useRef<HTMLDivElement | null>(null)
  const prismStageRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    const fieldEl = fieldRef.current
    if (!fieldEl || motionMode === "reduced") return

    let scope: Scope | null = null
    scope = createScope({ root: fieldRef }).add(() => {
      animate(".depth-orb-a", {
        x: [-24, 34],
        y: [-18, 26],
        scale: [0.96, 1.08],
        duration: 13000,
        ease: "inOutSine",
        alternate: true,
        loop: true,
      })

      animate(".depth-orb-b", {
        x: [28, -26],
        y: [16, -24],
        scale: [1.04, 0.94],
        duration: 15500,
        ease: "inOutSine",
        alternate: true,
        loop: true,
      })

      animate(".depth-orb-c", {
        x: [-18, 22],
        y: [12, -16],
        scale: [0.98, 1.06],
        duration: 17500,
        ease: "inOutSine",
        alternate: true,
        loop: true,
      })

      animate(".spatial-ring-outer", {
        rotateZ: [0, 360],
        duration: 46000,
        ease: "linear",
        loop: true,
      })

      animate(".spatial-ring-inner", {
        rotateZ: [360, 0],
        duration: 32000,
        ease: "linear",
        loop: true,
      })

      if (prismStageRef.current) {
        const stageRig = createAnimatable(prismStageRef.current, {
          rotateX: { unit: "deg", duration: 680, ease: "outCubic" },
          rotateY: { unit: "deg", duration: 680, ease: "outCubic" },
          x: { duration: 760, ease: "outCubic" },
          y: { duration: 760, ease: "outCubic" },
        })

        const onPointerMove = (e: PointerEvent) => {
          if (e.pointerType !== "mouse" || window.innerWidth < 768) return
          const nx = e.clientX / window.innerWidth - 0.5
          const ny = e.clientY / window.innerHeight - 0.5
          stageRig.rotateY(nx * 10)
          stageRig.rotateX(-ny * 8)
          stageRig.x(nx * 24)
          stageRig.y(ny * 18)
        }

        window.addEventListener("pointermove", onPointerMove, { passive: true })
        return () => {
          window.removeEventListener("pointermove", onPointerMove)
        }
      }
      return undefined
    })

    return () => {
      scope?.revert()
    }
  }, [motionMode])

  return (
    <>
      {/* Layer 0 — Anime.js 3D Spatial Atmosphere & Perspective Horizon */}
      <div
        ref={fieldRef}
        aria-hidden="true"
        className="fixed inset-0 pointer-events-none z-0 overflow-hidden spatial-perspective-stage"
      >
        <div
          className="depth-orb-a absolute -top-44 -left-32 w-[38rem] h-[38rem] rounded-full opacity-65 dark:opacity-40 blur-3xl will-change-transform"
          style={{
            background:
              "radial-gradient(circle, rgba(15, 118, 110, 0.16) 0%, transparent 70%)",
          }}
        />
        <div
          className="depth-orb-b absolute top-1/4 -right-36 w-[36rem] h-[36rem] rounded-full opacity-55 dark:opacity-35 blur-3xl will-change-transform"
          style={{
            background:
              "radial-gradient(circle, rgba(2, 132, 199, 0.14) 0%, transparent 70%)",
          }}
        />
        <div
          className="depth-orb-c absolute -bottom-48 left-1/4 w-[40rem] h-[40rem] rounded-full opacity-45 dark:opacity-30 blur-3xl will-change-transform"
          style={{
            background:
              "radial-gradient(circle, rgba(15, 118, 110, 0.11) 0%, transparent 70%)",
          }}
        />

        {/* Subtle 3D tilted perspective floor horizon */}
        <div className="spatial-horizon-plane absolute inset-x-[-15%] bottom-[-10%] h-[58vh] opacity-55 dark:opacity-45" />

        {/* Subtle 3D orbital rings centered in background space */}
        <div
          ref={prismStageRef}
          className="absolute inset-0 flex items-center justify-center will-change-transform"
        >
          <div
            className="relative w-[34rem] h-[34rem] sm:w-[48rem] sm:h-[48rem] opacity-30 dark:opacity-45"
            style={{
              transform: "perspective(1100px) rotateX(62deg) rotateY(-8deg)",
              transformStyle: "preserve-3d",
            }}
          >
            <div className="spatial-ring-outer absolute inset-0 rounded-full border border-teal-600/20 dark:border-teal-400/20 border-dashed" />
            <div className="spatial-ring-inner absolute inset-12 sm:inset-20 rounded-full border border-sky-600/20 dark:border-sky-400/20" />
          </div>
        </div>
      </div>

      {/* Layer 1 — Spatial 4D multi-modal particle canvas */}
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
              "pointer-events-auto rounded-xl px-4 py-3 material-solid shadow-xl border-l-4 animate-spatial-enter flex items-start justify-between gap-3",
              note.tone === "error" && "border-red-500/35 border-l-red-600 dark:border-l-red-400",
              note.tone === "success" && "border-emerald-500/35 border-l-emerald-600 dark:border-l-emerald-400",
              note.tone === "warning" && "border-amber-500/35 border-l-amber-600 dark:border-l-amber-400",
              note.tone === "info" && "border-teal-500/35 border-l-teal-600 dark:border-l-teal-400",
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
