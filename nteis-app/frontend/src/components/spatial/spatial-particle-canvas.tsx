"use client"

import { useEffect, useRef } from "react"
import { useExperience } from "@/contexts/experience-context"
import { SpatialParticleEngine } from "@/lib/particles/spatial-particle-engine"

export function SpatialParticleCanvas() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const engineRef = useRef<SpatialParticleEngine | null>(null)
  const { theme, motionMode, particleQuality, isProcessing } = useExperience()

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    const engine = new SpatialParticleEngine(canvas, {
      theme,
      quality: particleQuality,
      reducedMotion: motionMode === "reduced",
      isProcessing,
    })
    engineRef.current = engine
    engine.start()

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        engine.resize(entry.contentRect.width, entry.contentRect.height)
      }
    })
    resizeObserver.observe(canvas)

    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType === "mouse") {
        engine.setPointer(e.clientX, e.clientY, true)
      }
    }

    const onPointerLeave = () => {
      engine.setPointer(-9999, -9999, false)
    }

    const onScroll = () => {
      engine.setScroll(window.scrollY)
    }

    const onVisibilityChange = () => {
      if (document.hidden) {
        engine.stop()
      } else {
        engine.start()
      }
    }

    window.addEventListener("pointermove", onPointerMove, { passive: true })
    document.addEventListener("mouseleave", onPointerLeave, { passive: true })
    window.addEventListener("scroll", onScroll, { passive: true })
    document.addEventListener("visibilitychange", onVisibilityChange)

    return () => {
      resizeObserver.disconnect()
      window.removeEventListener("pointermove", onPointerMove)
      document.removeEventListener("mouseleave", onPointerLeave)
      window.removeEventListener("scroll", onScroll)
      document.removeEventListener("visibilitychange", onVisibilityChange)
      engine.destroy()
      engineRef.current = null
    }
    // Engine lifecycle mounts once; subsequent state updates flow through updateOptions below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    engineRef.current?.updateOptions({
      theme,
      quality: particleQuality,
      reducedMotion: motionMode === "reduced",
      isProcessing,
    })
  }, [theme, particleQuality, motionMode, isProcessing])

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={
        particleQuality === "off"
          ? "hidden"
          : "fixed inset-0 w-full h-full pointer-events-none z-10"
      }
    />
  )
}
