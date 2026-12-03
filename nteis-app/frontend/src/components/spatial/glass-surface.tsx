"use client"

import React from "react"
import { cn } from "@/lib/utils"
import { GlassMaterial } from "@/lib/motion/tokens"
import { useExperience } from "@/contexts/experience-context"

export interface GlassSurfaceProps
  extends React.HTMLAttributes<HTMLDivElement> {
  material?: GlassMaterial
  interactive?: boolean
  tilt?: boolean
  padding?: "none" | "sm" | "md" | "lg"
}

const MATERIAL_CLASSES: Record<GlassMaterial, string> = {
  ambient: "material-ambient",
  frosted: "material-frosted",
  crystal: "material-crystal",
  "dark-spatial": "material-dark-spatial",
  solid: "material-solid",
}

const PADDING_CLASSES = {
  none: "",
  sm: "p-4",
  md: "p-6",
  lg: "p-8",
}

export function GlassSurface({
  material = "frosted",
  interactive = false,
  tilt = false,
  padding = "md",
  className,
  style,
  children,
  onPointerMove,
  onPointerLeave,
  ...props
}: GlassSurfaceProps) {
  const { motionMode } = useExperience()
  const surfaceRef = React.useRef<HTMLDivElement | null>(null)

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    onPointerMove?.(e)
    if (!interactive || motionMode === "reduced" || e.pointerType !== "mouse") {
      return
    }
    const el = surfaceRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const x = e.clientX - rect.left
    const y = e.clientY - rect.top
    el.style.setProperty("--pointer-x", `${x}px`)
    el.style.setProperty("--pointer-y", `${y}px`)

    if (tilt && rect.width > 0 && rect.height > 0) {
      const normX = x / rect.width - 0.5
      const normY = y / rect.height - 0.5
      const rx = (-normY * 2.2).toFixed(2)
      const ry = (normX * 2.2).toFixed(2)
      el.style.transform = `perspective(1100px) rotateX(${rx}deg) rotateY(${ry}deg)`
    }
  }

  const handlePointerLeave = (e: React.PointerEvent<HTMLDivElement>) => {
    onPointerLeave?.(e)
    if (tilt && surfaceRef.current) {
      surfaceRef.current.style.transform = ""
    }
  }

  return (
    <div
      ref={surfaceRef}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      style={style}
      className={cn(
        "rounded-2xl transition-all duration-smooth ease-spatial",
        MATERIAL_CLASSES[material],
        PADDING_CLASSES[padding],
        interactive &&
          "spatial-sheen hover:-translate-y-0.5 hover:shadow-xl active:translate-y-0",
        className,
      )}
      {...props}
    >
      {children}
    </div>
  )
}
