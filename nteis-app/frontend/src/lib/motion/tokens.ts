/**
 * Centralized Motion Design Tokens (Phase 33)
 * Governs all durations, easing curves, spatial distances, and reduced-motion rules.
 */

export const MOTION_DURATIONS = {
  instant: 100,
  micro: 160,
  standard: 220,
  smooth: 320,
  spatial: 450,
  cinematic: 650,
} as const

export const MOTION_EASINGS = {
  standard: "cubic-bezier(0.2, 0.8, 0.2, 1)",
  decelerate: "cubic-bezier(0.16, 1, 0.3, 1)",
  accelerate: "cubic-bezier(0.7, 0, 0.84, 0)",
  spatial: "cubic-bezier(0.22, 1, 0.36, 1)",
  spring: "cubic-bezier(0.34, 1.36, 0.64, 1)",
} as const

export const DEPTH_LAYERS = {
  environment: 0,
  particles: 10,
  interface: 20,
  interactive: 30,
  floating: 40,
  focus: 50,
} as const

export type MotionMode = "full" | "reduced"
export type ParticleQuality = "auto" | "minimal" | "off"
export type SpatialTheme = "light" | "dark"
export type GlassMaterial =
  | "ambient"
  | "frosted"
  | "crystal"
  | "dark-spatial"
  | "solid"
