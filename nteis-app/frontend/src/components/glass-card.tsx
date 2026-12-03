"use client"

import { ReactNode } from "react"
import { GlassMaterial } from "@/lib/motion/tokens"
import { GlassSurface } from "@/components/spatial/glass-surface"

interface GlassCardProps {
  children: ReactNode
  className?: string
  padded?: boolean
  material?: GlassMaterial
}

export function GlassCard({
  children,
  className,
  padded = true,
  material = "frosted",
}: GlassCardProps) {
  return (
    <GlassSurface
      material={material}
      padding={padded ? "md" : "sm"}
      className={className}
    >
      {children}
    </GlassSurface>
  )
}
