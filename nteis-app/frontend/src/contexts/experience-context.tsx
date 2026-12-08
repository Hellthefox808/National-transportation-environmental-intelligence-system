"use client"

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react"
import {
  MotionMode,
  ParticleQuality,
  SpatialTheme,
} from "@/lib/motion/tokens"

export interface SpatialNotification {
  id: string
  title: string
  message?: string
  tone: "info" | "success" | "warning" | "error"
}

interface ExperienceContextValue {
  theme: SpatialTheme
  setTheme: (theme: SpatialTheme) => void
  toggleTheme: () => void
  motionMode: MotionMode
  setMotionMode: (mode: MotionMode) => void
  particleQuality: ParticleQuality
  setParticleQuality: (quality: ParticleQuality) => void
  isProcessing: boolean
  beginProcessing: () => void
  endProcessing: () => void
  notifications: SpatialNotification[]
  notify: (item: Omit<SpatialNotification, "id">) => void
  dismissNotification: (id: string) => void
}

const ExperienceContext = createContext<ExperienceContextValue | undefined>(
  undefined,
)

export function ExperienceProvider({
  children,
}: {
  children: React.ReactNode
}) {
  const [theme, setThemeState] = useState<SpatialTheme>("light")
  const [motionMode, setMotionModeState] = useState<MotionMode>("full")
  const [particleQuality, setParticleQualityState] =
    useState<ParticleQuality>("auto")
  const [processingCount, setProcessingCount] = useState(0)
  const [notifications, setNotifications] = useState<SpatialNotification[]>([])

  useEffect(() => {
    if (typeof window === "undefined") return

    const savedTheme = localStorage.getItem("nteis_theme") as SpatialTheme | null
    if (savedTheme === "light" || savedTheme === "dark") {
      setThemeState(savedTheme)
    } else if (window.matchMedia("(prefers-color-scheme: dark)").matches) {
      setThemeState("dark")
    }

    const savedQuality = localStorage.getItem(
      "nteis_particle_quality",
    ) as ParticleQuality | null
    if (
      savedQuality === "auto" ||
      savedQuality === "minimal" ||
      savedQuality === "off"
    ) {
      setParticleQualityState(savedQuality)
    }

    const mediaQuery = window.matchMedia("(prefers-reduced-motion: reduce)")
    const savedMotion = localStorage.getItem(
      "nteis_motion_mode",
    ) as MotionMode | null

    if (savedMotion === "full" || savedMotion === "reduced") {
      setMotionModeState(savedMotion)
    } else {
      setMotionModeState(mediaQuery.matches ? "reduced" : "full")
    }

    const handleChange = (e: MediaQueryListEvent) => {
      if (!localStorage.getItem("nteis_motion_mode")) {
        setMotionModeState(e.matches ? "reduced" : "full")
      }
    }
    mediaQuery.addEventListener("change", handleChange)
    return () => mediaQuery.removeEventListener("change", handleChange)
  }, [])

  useEffect(() => {
    if (typeof document === "undefined") return
    const root = document.documentElement
    root.setAttribute("data-theme", theme)
    root.classList.toggle("dark", theme === "dark")
    root.setAttribute("data-motion", motionMode)
  }, [theme, motionMode])

  const setTheme = useCallback((next: SpatialTheme) => {
    setThemeState(next)
    if (typeof window !== "undefined") {
      localStorage.setItem("nteis_theme", next)
    }
  }, [])

  const toggleTheme = useCallback(() => {
    setTheme(theme === "light" ? "dark" : "light")
  }, [theme, setTheme])

  const setMotionMode = useCallback((next: MotionMode) => {
    setMotionModeState(next)
    if (typeof window !== "undefined") {
      localStorage.setItem("nteis_motion_mode", next)
    }
  }, [])

  const setParticleQuality = useCallback((next: ParticleQuality) => {
    setParticleQualityState(next)
    if (typeof window !== "undefined") {
      localStorage.setItem("nteis_particle_quality", next)
    }
  }, [])

  const beginProcessing = useCallback(() => {
    setProcessingCount((c) => c + 1)
  }, [])

  const endProcessing = useCallback(() => {
    setProcessingCount((c) => Math.max(0, c - 1))
  }, [])

  const dismissNotification = useCallback((id: string) => {
    setNotifications((prev) => prev.filter((item) => item.id !== id))
  }, [])

  const notify = useCallback(
    (item: Omit<SpatialNotification, "id">) => {
      const id = `note-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
      setNotifications((prev) => [...prev.slice(-3), { ...item, id }])
      window.setTimeout(() => {
        dismissNotification(id)
      }, 4500)
    },
    [dismissNotification],
  )

  const value = useMemo<ExperienceContextValue>(
    () => ({
      theme,
      setTheme,
      toggleTheme,
      motionMode,
      setMotionMode,
      particleQuality,
      setParticleQuality,
      isProcessing: processingCount > 0,
      beginProcessing,
      endProcessing,
      notifications,
      notify,
      dismissNotification,
    }),
    [
      theme,
      setTheme,
      toggleTheme,
      motionMode,
      setMotionMode,
      particleQuality,
      setParticleQuality,
      processingCount,
      beginProcessing,
      endProcessing,
      notifications,
      notify,
      dismissNotification,
    ],
  )

  return (
    <ExperienceContext.Provider value={value}>
      {children}
    </ExperienceContext.Provider>
  )
}

export function useExperience() {
  const ctx = useContext(ExperienceContext)
  if (!ctx) {
    throw new Error("useExperience must be used within an ExperienceProvider")
  }
  return ctx
}
