"use client"

import React from "react"
import { EmissionModeSummary, IndiaStateProperties } from "@/lib/api"
import { formatNumber } from "@/lib/utils"

const MODE_COLORS: Record<string, { bar: string; label: string; dot: string }> = {
  road: { bar: "#14b8a6", label: "Road", dot: "bg-teal-500" },
  aviation: { bar: "#38bdf8", label: "Aviation", dot: "bg-sky-400" },
  maritime: { bar: "#f59e0b", label: "Maritime", dot: "bg-amber-500" },
}

export function ModePollutantChart({
  byMode,
}: {
  byMode: EmissionModeSummary[]
}) {
  if (!byMode || byMode.length === 0) {
    return (
      <div className="py-10 px-4 text-center text-sm text-spatial-muted border border-dashed border-black/10 dark:border-white/10 rounded-xl">
        No mode telemetry available yet. Run or simulate synthetic records to populate charts.
      </div>
    )
  }

  const ordered = ["road", "aviation", "maritime"].map((modeKey) => {
    const found = byMode.find((m) => m.transport_mode.toLowerCase() === modeKey)
    return {
      mode: modeKey,
      ghgKg: found ? Math.round((found.ghg_total_g / 1000) * 100) / 100 : 0,
      localG: found ? Math.round(found.local_air_pollutant_total_g * 100) / 100 : 0,
      count: found?.record_count ?? 0,
    }
  })

  const maxGhgKg = Math.max(...ordered.map((d) => d.ghgKg), 1)
  const maxLocalG = Math.max(...ordered.map((d) => d.localG), 1)

  const panels = [
    {
      title: "GHG Inventory (CO2)",
      unit: "kg CO2",
      badge: "CLIMATE",
      max: maxGhgKg,
      rows: ordered.map((d) => ({
        mode: d.mode,
        value: d.ghgKg,
        count: d.count,
      })),
    },
    {
      title: "Local Air Pollutants (NOx · SOx · PM)",
      unit: "g",
      badge: "AIR QUALITY",
      max: maxLocalG,
      rows: ordered.map((d) => ({
        mode: d.mode,
        value: d.localG,
        count: d.count,
      })),
    },
  ]

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      {panels.map((panel) => (
        <div
          key={panel.title}
          className="p-4 rounded-xl bg-black/[0.025] dark:bg-white/[0.035] border border-black/5 dark:border-white/10 space-y-3"
        >
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-spatial-ink">{panel.title}</p>
            <span className="font-mono text-[10px] px-2 py-0.5 rounded-md bg-black/5 dark:bg-white/10 text-spatial-muted">
              {panel.badge} · {panel.unit}
            </span>
          </div>
          <svg
            role="img"
            aria-label={`${panel.title} bar chart`}
            viewBox="0 0 320 118"
            className="w-full h-28 overflow-visible"
          >
            {panel.rows.map((row, idx) => {
              const cfg = MODE_COLORS[row.mode] || {
                bar: "#64748b",
                label: row.mode,
              }
              const y = idx * 38 + 6
              const barMaxW = 195
              const barW =
                row.value > 0 ? Math.max(8, (row.value / panel.max) * barMaxW) : 2
              return (
                <g key={row.mode} transform={`translate(0, ${y})`}>
                  <text
                    x="0"
                    y="15"
                    className="fill-current text-spatial-secondary text-[11px] font-medium"
                  >
                    {cfg.label}
                  </text>
                  <rect
                    x="66"
                    y="3"
                    width={barMaxW}
                    height="18"
                    rx="6"
                    className="fill-black/[0.05] dark:fill-white/[0.07]"
                  />
                  <rect
                    x="66"
                    y="3"
                    width={barW}
                    height="18"
                    rx="6"
                    fill={cfg.bar}
                    fillOpacity="0.9"
                  />
                  <text
                    x="268"
                    y="16"
                    className="fill-current text-spatial-ink text-[11px] font-mono"
                  >
                    {formatNumber(row.value)}
                  </text>
                </g>
              )
            })}
          </svg>
        </div>
      ))}
    </div>
  )
}

export function TopStatesBarChart({
  states,
  limit = 8,
}: {
  states: IndiaStateProperties[]
  limit?: number
}) {
  const top = React.useMemo(
    () =>
      [...states]
        .sort((a, b) => b.total_emissions_kt - a.total_emissions_kt)
        .slice(0, limit),
    [states, limit],
  )

  if (top.length === 0) {
    return null
  }

  const maxTotal = Math.max(top[0]?.total_emissions_kt || 1, 1)

  return (
    <div className="space-y-2.5">
      {top.map((st, idx) => {
        const total = Math.max(st.total_emissions_kt, 1)
        const roadPct = (st.road_emissions_kt / total) * 100
        const aviPct = (st.aviation_emissions_kt / total) * 100
        const marPct = (st.maritime_emissions_kt / total) * 100
        const widthPct = Math.max(8, (st.total_emissions_kt / maxTotal) * 100)

        return (
          <div key={st.state_name} className="space-y-1">
            <div className="flex items-center justify-between gap-2 text-xs tabular-nums">
              <span className="flex items-center gap-2 min-w-0">
                <span className="font-mono text-[10px] w-4 text-spatial-muted shrink-0">
                  {idx + 1}.
                </span>
                <span className="font-medium text-spatial-ink truncate">
                  {st.state_name}
                </span>
              </span>
              <span className="flex items-center gap-2 shrink-0">
                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-700 dark:text-emerald-300">
                  EV {st.ev_share_pct}%
                </span>
                <span className="font-mono text-spatial-secondary">
                  {formatNumber(st.total_emissions_kt)} kt
                </span>
              </span>
            </div>
            <div className="h-2 w-full rounded-full bg-black/5 dark:bg-white/10 overflow-hidden">
              <div className="h-full flex" style={{ width: `${widthPct}%` }}>
                <div className="bg-teal-500 h-full" style={{ width: `${roadPct}%` }} />
                <div className="bg-sky-400 h-full" style={{ width: `${aviPct}%` }} />
                <div className="bg-amber-500 h-full" style={{ width: `${marPct}%` }} />
              </div>
            </div>
          </div>
        )
      })}
    </div>
  )
}
