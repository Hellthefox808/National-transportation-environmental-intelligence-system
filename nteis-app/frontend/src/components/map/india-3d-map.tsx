"use client"

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react"
import maplibregl, { Map as MapLibreMap, GeoJSONSource } from "maplibre-gl"
import "maplibre-gl/dist/maplibre-gl.css"
import {
  getIndiaNetworkGeoJSON,
  getIndiaStateDetail,
  getIndiaStatesGeoJSON,
  IndiaHubProperties,
  IndiaNetworkGeoJSONResponse,
  IndiaStateDetailResponse,
  IndiaStatesGeoJSONResponse,
  TransportModeFilter,
} from "@/lib/api"
import { useExperience } from "@/contexts/experience-context"
import { formatNumber } from "@/lib/utils"
import { Card } from "@/components/ui/card"
import { Badge, ModeBadge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Select } from "@/components/ui/input"

const INDIA_CENTER: [number, number] = [79.5, 22.3]

const REGION_CAMERAS: Record<
  string,
  { label: string; center: [number, number]; zoom: number; pitch: number; bearing: number }
> = {
  all: { label: "All India", center: INDIA_CENTER, zoom: 4.05, pitch: 48, bearing: -10 },
  North: { label: "North", center: [77.4, 29.2], zoom: 5.1, pitch: 54, bearing: -14 },
  West: { label: "West", center: [73.2, 20.8], zoom: 5.2, pitch: 54, bearing: 10 },
  South: { label: "South", center: [77.6, 13.0], zoom: 5.2, pitch: 54, bearing: -8 },
  East: { label: "East", center: [86.0, 22.8], zoom: 5.2, pitch: 52, bearing: 12 },
  Central: { label: "Central", center: [79.4, 22.7], zoom: 5.3, pitch: 52, bearing: -6 },
  Northeast: { label: "Northeast", center: [92.8, 25.8], zoom: 5.6, pitch: 54, bearing: 8 },
}

const MODES: Array<{ id: TransportModeFilter; label: string }> = [
  { id: "all", label: "All Modes" },
  { id: "road", label: "Road" },
  { id: "aviation", label: "Aviation" },
  { id: "maritime", label: "Maritime" },
]

interface India3DMapProps {
  compact?: boolean
}

export function India3DMap({ compact = false }: India3DMapProps) {
  const { theme, motionMode, beginProcessing, endProcessing, notify } =
    useExperience()

  const containerRef = useRef<HTMLDivElement | null>(null)
  const mapRef = useRef<MapLibreMap | null>(null)
  const orbitRafRef = useRef<number | null>(null)
  const motionModeRef = useRef(motionMode)
  const fetchSeqRef = useRef(0)
  const detailSeqRef = useRef(0)

  useEffect(() => {
    motionModeRef.current = motionMode
  }, [motionMode])

  const [mode, setMode] = useState<TransportModeFilter>("all")
  const [region, setRegion] = useState<string>("all")
  const [pitch, setPitch] = useState<number>(48)
  const [autoOrbit, setAutoOrbit] = useState<boolean>(false)
  const [showBasemapTiles, setShowBasemapTiles] = useState<boolean>(false)
  const [mapReady, setMapReady] = useState<boolean>(false)
  const [webglError, setWebglError] = useState<string>("")
  const [loading, setLoading] = useState<boolean>(true)
  const [apiError, setApiError] = useState<string>("")

  const [statesData, setStatesData] =
    useState<IndiaStatesGeoJSONResponse | null>(null)
  const [networkData, setNetworkData] =
    useState<IndiaNetworkGeoJSONResponse | null>(null)
  const [hoveredState, setHoveredState] = useState<{
    name: string
    emissionsKt: number
    region: string
  } | null>(null)
  const [hoveredHub, setHoveredHub] = useState<IndiaHubProperties | null>(null)
  const [selectedState, setSelectedState] =
    useState<IndiaStateDetailResponse | null>(null)
  const [loadingDetail, setLoadingDetail] = useState<boolean>(false)

  const fetchGeospatial = useCallback(
    async (nextMode: TransportModeFilter, nextRegion: string) => {
      const requestId = ++fetchSeqRef.current
      setLoading(true)
      setApiError("")
      beginProcessing()
      try {
        const [statesResp, networkResp] = await Promise.all([
          getIndiaStatesGeoJSON(nextMode, nextRegion),
          getIndiaNetworkGeoJSON(nextMode),
        ])
        if (requestId !== fetchSeqRef.current) return
        setStatesData(statesResp)
        setNetworkData(networkResp)
      } catch {
        if (requestId !== fetchSeqRef.current) return
        setApiError(
          "Unable to load India 3D geospatial API. Ensure you are signed in and backend port 8000 is running.",
        )
      } finally {
        endProcessing()
        if (requestId === fetchSeqRef.current) {
          setLoading(false)
        }
      }
    },
    [beginProcessing, endProcessing],
  )

  useEffect(() => {
    fetchGeospatial(mode, region)
  }, [fetchGeospatial, mode, region])

  const loadStateDetail = useCallback(
    async (stateName: string) => {
      const requestId = ++detailSeqRef.current
      setLoadingDetail(true)
      try {
        const detail = await getIndiaStateDetail(stateName)
        if (requestId !== detailSeqRef.current) return
        setSelectedState(detail)
      } catch {
        if (requestId !== detailSeqRef.current) return
        notify({
          tone: "error",
          title: "State Drilldown Failed",
          message: `Could not fetch metrics for ${stateName}.`,
        })
      } finally {
        if (requestId === detailSeqRef.current) {
          setLoadingDetail(false)
        }
      }
    },
    [notify],
  )

  // Initialize MapLibre GL JS 3D Canvas once
  useEffect(() => {
    const container = containerRef.current
    if (!container || mapRef.current) return

    // Verify WebGL availability gracefully
    const probe = document.createElement("canvas")
    const hasWebGL = !!(
      probe.getContext("webgl2") ||
      probe.getContext("webgl") ||
      probe.getContext("experimental-webgl")
    )
    if (!hasWebGL) {
      setWebglError(
        "WebGL 3D context is unavailable in this browser environment. Displaying tabular state telemetry instead.",
      )
      return
    }

    const emptyCollection = { type: "FeatureCollection" as const, features: [] }

    const map = new maplibregl.Map({
      container,
      center: INDIA_CENTER,
      zoom: compact ? 3.8 : 4.05,
      pitch: 48,
      bearing: -10,
      maxPitch: 68,
      minZoom: 3.1,
      maxZoom: 11,
      canvasContextAttributes: { antialias: true },
      style: {
        version: 8,
        name: "NTEIS Spatial India 3D",
        sources: {
          "carto-basemap": {
            type: "raster",
            tiles: [
              "https://basemaps.cartocdn.com/light_nolabels/{z}/{x}/{y}.png",
            ],
            tileSize: 256,
            attribution: "Carto / OpenStreetMap",
          },
          "carto-basemap-dark": {
            type: "raster",
            tiles: [
              "https://basemaps.cartocdn.com/dark_nolabels/{z}/{x}/{y}.png",
            ],
            tileSize: 256,
            attribution: "Carto / OpenStreetMap",
          },
          "india-states": {
            type: "geojson",
            data: emptyCollection,
            promoteId: "state_name",
          },
          "india-corridors": {
            type: "geojson",
            data: emptyCollection,
          },
          "india-hubs": {
            type: "geojson",
            data: emptyCollection,
          },
        },
        layers: [
          {
            id: "spatial-bg",
            type: "background",
            paint: {
              "background-color": theme === "dark" ? "#0b0f16" : "#eaece8",
            },
          },
          {
            id: "carto-raster",
            type: "raster",
            source: "carto-basemap",
            layout: {
              visibility: "none",
            },
            paint: {
              "raster-opacity": 0.65,
            },
          },
          {
            id: "carto-raster-dark",
            type: "raster",
            source: "carto-basemap-dark",
            layout: {
              visibility: "none",
            },
            paint: {
              "raster-opacity": 0.55,
            },
          },
          {
            id: "india-states-3d",
            type: "fill-extrusion",
            source: "india-states",
            paint: {
              "fill-extrusion-height": ["get", "extrusion_height_m"],
              "fill-extrusion-base": 0,
              "fill-extrusion-opacity": 0.88,
              "fill-extrusion-color": [
                "case",
                ["boolean", ["feature-state", "selected"], false],
                "#f59e0b",
                ["boolean", ["feature-state", "hover"], false],
                "#2dd4bf",
                [
                  "interpolate",
                  ["linear"],
                  ["get", "active_emissions_kt"],
                  0,
                  theme === "dark" ? "#1e293b" : "#cbd5e1",
                  2500,
                  "#0f766e",
                  12000,
                  "#0d9488",
                  25000,
                  "#0284c7",
                  45000,
                  "#1d4ed8",
                ],
              ],
            },
          },
          {
            id: "india-states-outline",
            type: "line",
            source: "india-states",
            paint: {
              "line-color": theme === "dark" ? "rgba(255,255,255,0.28)" : "rgba(15,23,42,0.3)",
              "line-width": 1.1,
            },
          },
          {
            id: "india-corridors",
            type: "line",
            source: "india-corridors",
            paint: {
              "line-width": 2.4,
              "line-opacity": 0.85,
              "line-color": [
                "match",
                ["get", "mode"],
                "road",
                "#14b8a6",
                "aviation",
                "#38bdf8",
                "maritime",
                "#f59e0b",
                "#64748b",
              ],
            },
          },
          {
            id: "india-hubs-halo",
            type: "circle",
            source: "india-hubs",
            paint: {
              "circle-radius": 9,
              "circle-opacity": 0.28,
              "circle-color": [
                "match",
                ["get", "mode"],
                "road",
                "#14b8a6",
                "aviation",
                "#38bdf8",
                "maritime",
                "#f59e0b",
                "#94a3b8",
              ],
            },
          },
          {
            id: "india-hubs-core",
            type: "circle",
            source: "india-hubs",
            paint: {
              "circle-radius": 4.5,
              "circle-stroke-width": 1.5,
              "circle-stroke-color": "#ffffff",
              "circle-color": [
                "match",
                ["get", "mode"],
                "road",
                "#0f766e",
                "aviation",
                "#0284c7",
                "maritime",
                "#d97706",
                "#475569",
              ],
            },
          },
        ],
      },
    })

    map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), "top-right")
    map.addControl(new maplibregl.ScaleControl({ unit: "metric" }), "bottom-left")

    let hoveredId: string | null = null

    map.on("load", () => {
      setMapReady(true)
    })

    map.on("mousemove", "india-states-3d", (e) => {
      const feat = e.features?.[0]
      if (!feat) return
      map.getCanvas().style.cursor = "pointer"
      const stateName = String(feat.properties?.state_name || "")
      if (!stateName || hoveredId === stateName) return
      if (hoveredId) {
        map.setFeatureState({ source: "india-states", id: hoveredId }, { hover: false })
      }
      hoveredId = stateName
      map.setFeatureState({ source: "india-states", id: stateName }, { hover: true })
      setHoveredState({
        name: stateName,
        emissionsKt: Number(feat.properties?.active_emissions_kt || 0),
        region: String(feat.properties?.region || ""),
      })
    })

    map.on("mouseleave", "india-states-3d", () => {
      map.getCanvas().style.cursor = ""
      if (hoveredId) {
        map.setFeatureState({ source: "india-states", id: hoveredId }, { hover: false })
        hoveredId = null
      }
      setHoveredState(null)
    })

    map.on("click", "india-states-3d", (e) => {
      const feat = e.features?.[0]
      const stateName = feat?.properties?.state_name
      if (stateName) {
        loadStateDetail(String(stateName))
      }
    })

    map.on("mouseenter", "india-hubs-core", (e) => {
      const feat = e.features?.[0]
      if (!feat) return
      map.getCanvas().style.cursor = "pointer"
      setHoveredHub(feat.properties as unknown as IndiaHubProperties)
    })

    map.on("mouseleave", "india-hubs-core", () => {
      map.getCanvas().style.cursor = ""
      setHoveredHub(null)
    })

    map.on("click", "india-hubs-core", (e) => {
      const feat = e.features?.[0]
      if (!feat) return
      const props = feat.properties as unknown as IndiaHubProperties
      const geom = feat.geometry as { type?: string; coordinates?: [number, number] }
      if (geom?.type === "Point" && Array.isArray(geom.coordinates)) {
        map.flyTo({
          center: geom.coordinates,
          zoom: Math.max(map.getZoom(), 5.8),
          pitch: 56,
          duration: motionModeRef.current === "reduced" ? 0 : 850,
        })
      }
      if (props?.state) {
        loadStateDetail(String(props.state))
      }
    })

    const ro = new ResizeObserver(() => {
      map.resize()
    })
    ro.observe(container)

    mapRef.current = map

    return () => {
      ro.disconnect()
      if (orbitRafRef.current !== null) {
        cancelAnimationFrame(orbitRafRef.current)
      }
      map.remove()
      mapRef.current = null
      setMapReady(false)
    }
    // Mount map instance once; dynamic theme & data updates run via dedicated effects.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Sync GeoJSON data into MapLibre sources whenever API responses update
  useEffect(() => {
    const map = mapRef.current
    if (!map || !mapReady) return

    if (statesData) {
      const src = map.getSource("india-states") as GeoJSONSource | undefined
      src?.setData(statesData as unknown as GeoJSON.FeatureCollection)
    }
    if (networkData) {
      const corSrc = map.getSource("india-corridors") as GeoJSONSource | undefined
      const hubSrc = map.getSource("india-hubs") as GeoJSONSource | undefined
      corSrc?.setData(networkData.corridors as unknown as GeoJSON.FeatureCollection)
      hubSrc?.setData(networkData.hubs as unknown as GeoJSON.FeatureCollection)
    }
  }, [mapReady, statesData, networkData])

  // Sync theme, basemap tiles, and selected state highlight
  useEffect(() => {
    const map = mapRef.current
    if (!map || !mapReady) return

    map.setPaintProperty(
      "spatial-bg",
      "background-color",
      theme === "dark" ? "#0b0f16" : "#eaece8",
    )
    map.setPaintProperty(
      "india-states-3d",
      "fill-extrusion-color",
      [
        "case",
        ["boolean", ["feature-state", "selected"], false],
        "#f59e0b",
        ["boolean", ["feature-state", "hover"], false],
        "#2dd4bf",
        [
          "interpolate",
          ["linear"],
          ["get", "active_emissions_kt"],
          0,
          theme === "dark" ? "#1e293b" : "#cbd5e1",
          2500,
          "#0f766e",
          12000,
          "#0d9488",
          25000,
          "#0284c7",
          45000,
          "#1d4ed8",
        ],
      ],
    )
    map.setPaintProperty(
      "india-states-outline",
      "line-color",
      theme === "dark" ? "rgba(255,255,255,0.28)" : "rgba(15,23,42,0.3)",
    )
    map.setLayoutProperty(
      "carto-raster",
      "visibility",
      showBasemapTiles && theme !== "dark" ? "visible" : "none",
    )
    map.setLayoutProperty(
      "carto-raster-dark",
      "visibility",
      showBasemapTiles && theme === "dark" ? "visible" : "none",
    )
  }, [mapReady, theme, showBasemapTiles])

  // Sync selected state feature-state
  useEffect(() => {
    const map = mapRef.current
    if (!map || !mapReady || !statesData) return
    for (const f of statesData.features) {
      const id = f.properties.state_name
      map.setFeatureState(
        { source: "india-states", id },
        { selected: selectedState?.state_name === id },
      )
    }
  }, [mapReady, statesData, selectedState])

  // Pitch slider sync
  useEffect(() => {
    const map = mapRef.current
    if (!map || !mapReady) return
    map.setPitch(pitch)
  }, [mapReady, pitch])

  // Optional smooth 3D auto-orbit (strictly disabled in reduced-motion mode)
  useEffect(() => {
    const map = mapRef.current
    if (!map || !mapReady || !autoOrbit || motionMode === "reduced") {
      if (orbitRafRef.current !== null) {
        cancelAnimationFrame(orbitRafRef.current)
        orbitRafRef.current = null
      }
      return
    }

    let last = performance.now()
    const step = (now: number) => {
      const dt = Math.min((now - last) / 1000, 0.05)
      last = now
      map.setBearing(map.getBearing() + dt * 4.5)
      orbitRafRef.current = requestAnimationFrame(step)
    }
    orbitRafRef.current = requestAnimationFrame(step)
    return () => {
      if (orbitRafRef.current !== null) {
        cancelAnimationFrame(orbitRafRef.current)
        orbitRafRef.current = null
      }
    }
  }, [mapReady, autoOrbit, motionMode])

  const handleRegionSelect = (nextRegion: string) => {
    setRegion(nextRegion)
    const cam = REGION_CAMERAS[nextRegion] || REGION_CAMERAS.all
    setPitch(cam.pitch)
    mapRef.current?.flyTo({
      center: cam.center,
      zoom: cam.zoom,
      pitch: cam.pitch,
      bearing: cam.bearing,
      duration: motionMode === "reduced" ? 0 : 900,
    })
  }

  const handleResetView = () => {
    setRegion("all")
    setPitch(48)
    setAutoOrbit(false)
    mapRef.current?.flyTo({
      center: INDIA_CENTER,
      zoom: compact ? 3.8 : 4.05,
      pitch: 48,
      bearing: -10,
      duration: motionMode === "reduced" ? 0 : 800,
    })
  }

  const stateNames = useMemo(
    () =>
      (statesData?.features ?? [])
        .map((f) => f.properties.state_name)
        .sort((a, b) => a.localeCompare(b)),
    [statesData],
  )

  const topStates = useMemo(
    () =>
      [...(statesData?.features ?? [])]
        .map((f) => f.properties)
        .sort((a, b) => b.total_emissions_kt - a.total_emissions_kt)
        .slice(0, 5),
    [statesData],
  )

  return (
    <div className="space-y-4">
      {/* Control Toolbar */}
      <Card material="frosted" padded={false} className="p-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-spatial-muted mr-1">
              Mode
            </span>
            {MODES.map((m) => (
              <button
                key={m.id}
                type="button"
                aria-pressed={mode === m.id}
                onClick={() => setMode(m.id)}
                className={`min-h-[36px] px-3 rounded-lg text-xs font-medium transition-all ${
                  mode === m.id
                    ? "material-crystal text-spatial-ink shadow-sm"
                    : "bg-black/[0.04] dark:bg-white/[0.05] text-spatial-secondary hover:text-spatial-ink"
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="india-region-select" className="text-xs font-semibold uppercase tracking-wider text-spatial-muted">
              Region
            </label>
            <div className="w-32">
              <Select
                id="india-region-select"
                compact
                value={region}
                onChange={(e) => handleRegionSelect(e.target.value)}
              >
                {Object.entries(REGION_CAMERAS).map(([key, item]) => (
                  <option key={key} value={key} className="bg-white dark:bg-slate-900">
                    {item.label}
                  </option>
                ))}
              </Select>
            </div>

            <label htmlFor="india-state-jump" className="text-xs font-semibold uppercase tracking-wider text-spatial-muted ml-1">
              State
            </label>
            <div className="w-44">
              <Select
                id="india-state-jump"
                compact
                value={selectedState?.state_name ?? ""}
                onChange={(e) => {
                  if (e.target.value) loadStateDetail(e.target.value)
                }}
              >
                <option value="" className="bg-white dark:bg-slate-900">
                  Inspect State / UT…
                </option>
                {stateNames.map((name) => (
                  <option key={name} value={name} className="bg-white dark:bg-slate-900">
                    {name}
                  </option>
                ))}
              </Select>
            </div>

            <Button
              variant="outline"
              size="sm"
              onClick={() => setShowBasemapTiles((prev) => !prev)}
            >
              {showBasemapTiles ? "Vector Only" : "Basemap Tiles"}
            </Button>

            {motionMode !== "reduced" && (
              <Button
                variant={autoOrbit ? "default" : "outline"}
                size="sm"
                onClick={() => setAutoOrbit((prev) => !prev)}
              >
                {autoOrbit ? "Stop Orbit" : "3D Orbit"}
              </Button>
            )}

            <Button variant="ghost" size="sm" onClick={handleResetView}>
              Reset View
            </Button>
          </div>
        </div>

        {/* 3D Pitch control + Legend */}
        <div className="mt-3 pt-3 border-t border-black/5 dark:border-white/10 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <label htmlFor="map-pitch-slider" className="text-xs text-spatial-secondary">
              3D Tilt ({pitch}°)
            </label>
            <input
              id="map-pitch-slider"
              type="range"
              min={0}
              max={65}
              value={pitch}
              onChange={(e) => setPitch(Number(e.target.value))}
              className="w-28 accent-teal-600"
            />
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs text-spatial-secondary">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-teal-500" />
              Road Corridors
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-sky-400" />
              Aviation Trunks
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-amber-500" />
              Maritime Lanes
            </span>
            {statesData?.summary && (
              <span className="font-mono text-spatial-ink tabular-nums">
                {statesData.summary.state_count} States/UTs ·{" "}
                {formatNumber(statesData.summary.total_kt)} kt CO2e (ESTIMATED)
              </span>
            )}
          </div>
        </div>
      </Card>

      {apiError && (
        <div
          role="alert"
          className="rounded-xl bg-red-500/10 border border-red-500/25 px-4 py-3 text-sm text-red-700 dark:text-red-300"
        >
          {apiError}
        </div>
      )}

      {/* Main 3D Map + Inspector Split */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
        <Card
          material="dark-spatial"
          padded={false}
          className={`xl:col-span-8 relative overflow-hidden ${
            compact ? "h-[460px]" : "h-[600px]"
          }`}
        >
          {webglError ? (
            <div className="p-6 h-full flex flex-col justify-center items-center text-center">
              <Badge variant="warning" className="mb-3">WebGL Fallback</Badge>
              <p className="text-sm text-slate-200 max-w-md">{webglError}</p>
            </div>
          ) : (
            <div ref={containerRef} className="w-full h-full" />
          )}

          {/* Floating HUD Telemetry Overlay */}
          <div className="pointer-events-none absolute top-3 left-3 z-10 flex flex-col gap-2 max-w-xs">
            <div className="rounded-xl material-crystal px-3.5 py-2.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-spatial-ink">
                  India 3D Spatial Twin
                </span>
                <Badge variant="warning" className="text-[10px]">
                  SYNTHETIC
                </Badge>
              </div>
              {loading ? (
                <p className="text-spatial-secondary mt-1">
                  Streaming geospatial layers…
                </p>
              ) : hoveredHub ? (
                <div className="mt-1.5 space-y-0.5">
                  <p className="font-semibold text-spatial-ink">{hoveredHub.name}</p>
                  <p className="text-spatial-secondary">
                    {hoveredHub.state} · {hoveredHub.mode.toUpperCase()} ·{" "}
                    <span className="font-mono tabular-nums">
                      {formatNumber(hoveredHub.intensity_kt)} kt
                    </span>
                  </p>
                </div>
              ) : hoveredState ? (
                <div className="mt-1.5 space-y-0.5">
                  <p className="font-semibold text-spatial-ink">{hoveredState.name}</p>
                  <p className="text-spatial-secondary">
                    {hoveredState.region} ·{" "}
                    <span className="font-mono tabular-nums">
                      {formatNumber(hoveredState.emissionsKt)} kt CO2e
                    </span>
                  </p>
                </div>
              ) : (
                <p className="text-spatial-secondary mt-1">
                  Click any extruded state or hub node to inspect 3D telemetry.
                </p>
              )}
            </div>
          </div>

          {/* Choropleth Extrusion Color Scale Legend */}
          <div className="pointer-events-none absolute bottom-3 right-3 z-10 rounded-xl material-crystal px-3 py-2 text-[10px] space-y-1">
            <p className="font-semibold uppercase tracking-wider text-spatial-muted">
              Intensity (kt CO2e)
            </p>
            <div className="h-1.5 w-32 rounded-full bg-gradient-to-r from-[#cbd5e1] via-[#0d9488] to-[#1d4ed8] dark:from-[#1e293b] dark:via-[#0d9488] dark:to-[#1d4ed8]" />
            <div className="flex justify-between font-mono text-spatial-secondary tabular-nums">
              <span>0</span>
              <span>12k</span>
              <span>25k</span>
              <span>45k+</span>
            </div>
          </div>
        </Card>

        {/* State Drilldown Inspector */}
        <Card material="crystal" className="xl:col-span-4 flex flex-col justify-between">
          {selectedState ? (
            <div>
              <div className="flex items-start justify-between gap-2 mb-4">
                <div>
                  <p className="text-xs font-mono uppercase tracking-wider text-spatial-muted">
                    {selectedState.region} Region
                  </p>
                  <h2 className="text-xl font-semibold text-spatial-ink">
                    {selectedState.state_name}
                  </h2>
                </div>
                <Badge variant="warning">{selectedState.provenance_class}</Badge>
              </div>
              {selectedState.data_basis && (
                <p className="text-[11px] font-mono text-spatial-secondary mb-3">
                  Basis: {selectedState.data_basis}
                </p>
              )}

              {loadingDetail ? (
                <p className="text-sm text-spatial-secondary">Loading telemetry…</p>
              ) : (
                <div className="space-y-3 text-sm">
                  <div className="p-4 rounded-xl bg-black/[0.03] dark:bg-white/[0.05] space-y-2.5">
                    <p className="text-xs uppercase tracking-wider text-spatial-muted">
                      Total Simulated Emissions
                    </p>
                    <p className="text-3xl font-semibold text-spatial-ink tabular-nums">
                      {formatNumber(selectedState.total_emissions_kt)}{" "}
                      <span className="text-xs font-mono text-spatial-secondary">
                        kt CO2e
                      </span>
                    </p>
                    {(() => {
                      const total = Math.max(selectedState.total_emissions_kt, 1)
                      const roadPct = Math.round((selectedState.road_emissions_kt / total) * 100)
                      const aviPct = Math.round((selectedState.aviation_emissions_kt / total) * 100)
                      const marPct = Math.max(0, 100 - roadPct - aviPct)
                      return (
                        <div className="space-y-1">
                          <div className="h-2 w-full rounded-full bg-black/10 dark:bg-white/10 overflow-hidden flex">
                            <div className="bg-teal-500 h-full" style={{ width: `${roadPct}%` }} />
                            <div className="bg-sky-400 h-full" style={{ width: `${aviPct}%` }} />
                            <div className="bg-amber-500 h-full" style={{ width: `${marPct}%` }} />
                          </div>
                          <div className="flex justify-between text-[11px] text-spatial-muted tabular-nums">
                            <span>Road {roadPct}%</span>
                            <span>Air {aviPct}%</span>
                            <span>Sea {marPct}%</span>
                          </div>
                        </div>
                      )
                    })()}
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="p-3 rounded-xl bg-black/[0.025] dark:bg-white/[0.04]">
                      <p className="text-xs text-spatial-muted">Road</p>
                      <p className="font-semibold text-spatial-ink tabular-nums">
                        {formatNumber(selectedState.road_emissions_kt)} kt
                      </p>
                    </div>
                    <div className="p-3 rounded-xl bg-black/[0.025] dark:bg-white/[0.04]">
                      <p className="text-xs text-spatial-muted">Aviation</p>
                      <p className="font-semibold text-spatial-ink tabular-nums">
                        {formatNumber(selectedState.aviation_emissions_kt)} kt
                      </p>
                    </div>
                    <div className="p-3 rounded-xl bg-black/[0.025] dark:bg-white/[0.04]">
                      <p className="text-xs text-spatial-muted">Maritime</p>
                      <p className="font-semibold text-spatial-ink tabular-nums">
                        {formatNumber(selectedState.maritime_emissions_kt)} kt
                      </p>
                    </div>
                    <div className="p-3 rounded-xl bg-black/[0.025] dark:bg-white/[0.04]">
                      <p className="text-xs text-spatial-muted">EV Fleet Share</p>
                      <p className="font-semibold text-emerald-700 dark:text-emerald-300 tabular-nums">
                        {selectedState.ev_share_pct}%
                      </p>
                    </div>
                  </div>

                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-spatial-muted mb-2">
                      Multimodal Hubs ({selectedState.hubs.length})
                    </p>
                    {selectedState.hubs.length === 0 ? (
                      <p className="text-xs text-spatial-secondary">
                        No major national trunk hubs mapped in this state/UT.
                      </p>
                    ) : (
                      <div className="space-y-2 max-h-40 overflow-y-auto pr-1">
                        {selectedState.hubs.map((hub) => (
                          <div
                            key={hub.id}
                            className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-black/[0.025] dark:bg-white/[0.04] text-xs"
                          >
                            <span className="font-medium text-spatial-ink truncate">
                              {hub.name}
                            </span>
                            <ModeBadge mode={hub.mode} />
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="flex flex-col justify-center items-center text-center py-8">
              <div className="w-12 h-12 rounded-2xl material-ambient flex items-center justify-center text-spatial-accent mb-3">
                <svg
                  aria-hidden="true"
                  className="w-6 h-6"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.75"
                >
                  <circle cx="12" cy="12" r="9" />
                  <path d="M3.6 9h16.8" />
                  <path d="M3.6 15h16.8" />
                  <path d="M12 3a14 14 0 0 1 0 18" />
                  <path d="M12 3a14 14 0 0 0 0 18" />
                </svg>
              </div>
              <h2 className="text-base font-semibold text-spatial-ink mb-1">
                Select Any Indian State or UT
              </h2>
              <p className="text-xs text-spatial-secondary max-w-xs mb-4">
                Click an extruded 3D state polygon or pick a high-corridor state below:
              </p>
              {topStates.length > 0 && (
                <div className="w-full space-y-1.5 text-left">
                  {topStates.map((st) => (
                    <button
                      key={st.state_name}
                      type="button"
                      onClick={() => loadStateDetail(st.state_name)}
                      className="w-full flex items-center justify-between px-3 py-2 rounded-xl bg-black/[0.03] dark:bg-white/[0.04] hover:bg-teal-600/10 text-xs transition-colors"
                    >
                      <span className="font-medium text-spatial-ink truncate">
                        {st.state_name}
                      </span>
                      <span className="font-mono text-spatial-secondary tabular-nums">
                        {formatNumber(st.total_emissions_kt)} kt
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="pt-4 mt-4 border-t border-black/5 dark:border-white/10 space-y-1.5">
            {(selectedState?.geojson_boundary_note || statesData?.geojson_boundary_note) && (
              <p className="text-[11px] text-spatial-secondary">
                {selectedState?.geojson_boundary_note || statesData?.geojson_boundary_note}
              </p>
            )}
            <p className="text-[11px] text-spatial-muted">
              {statesData?.boundary_notice ||
                "PROTOTYPE v0.1 — Synthetic Geospatial Estimates Only. Not a Government of India system."}
            </p>
          </div>
        </Card>
      </div>
    </div>
  )
}
