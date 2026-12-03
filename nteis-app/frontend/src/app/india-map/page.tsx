"use client"

import dynamic from "next/dynamic"
import { AppShell } from "@/components/layout"

const India3DMap = dynamic(
  () => import("@/components/map/india-3d-map").then((mod) => mod.India3DMap),
  {
    ssr: false,
    loading: () => (
      <div className="h-[580px] rounded-2xl material-frosted flex items-center justify-center text-sm text-spatial-secondary">
        Initializing India 3D geospatial twin…
      </div>
    ),
  },
)

export default function IndiaMapPage() {
  return (
    <AppShell
      title="India 3D Geospatial Twin"
      subtitle="36 States & UTs, multimodal corridors, and synthetic emission extrusions"
      boundaryText="PROTOTYPE v0.1 — Synthetic Geospatial Estimates Only. Not an official Government of India survey."
    >
      <India3DMap />
    </AppShell>
  )
}
