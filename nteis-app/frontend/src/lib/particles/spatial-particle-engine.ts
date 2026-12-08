/**
 * Spatial 4D Particle Engine (X, Y, Z, T)
 *
 * Computational model combining:
 * - X, Y: Screen-space coordinates
 * - Z: Perceived depth (0.18 far -> 1.0 near) controlling scale, parallax, and alpha
 * - T: Deterministic time-evolving flow field, orbital drift, and bounded reactivity
 */

import { ParticleQuality, SpatialTheme } from "@/lib/motion/tokens"

type ParticleArchetype = "ambient" | "orbital" | "fluid" | "network"
type DomainTone = "base" | "road" | "aviation" | "maritime"

interface ParticleNode {
  x: number
  y: number
  z: number
  vx: number
  vy: number
  baseRadius: number
  phase: number
  speed: number
  orbitAngle: number
  orbitRadius: number
  archetype: ParticleArchetype
  tone: DomainTone
  accent: boolean
}

export interface ParticleEngineOptions {
  theme: SpatialTheme
  quality: ParticleQuality
  reducedMotion: boolean
  isProcessing: boolean
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export class SpatialParticleEngine {
  private canvas: HTMLCanvasElement
  private ctx: CanvasRenderingContext2D | null
  private width = 0
  private height = 0
  private dpr = 1
  private particles: ParticleNode[] = []
  private rafId: number | null = null
  private lastTimestamp = 0
  private slowFrameStreak = 0
  private densityScale = 1
  private time = 0
  private pointerX = -9999
  private pointerY = -9999
  private pointerActive = false
  private cameraYaw = 0
  private cameraPitch = 0
  private scrollY = 0
  private options: ParticleEngineOptions

  constructor(canvas: HTMLCanvasElement, options: ParticleEngineOptions) {
    this.canvas = canvas
    this.ctx = canvas.getContext("2d", { alpha: true })
    this.options = options
    this.resize(canvas.clientWidth || window.innerWidth, canvas.clientHeight || window.innerHeight)
  }

  public updateOptions(next: ParticleEngineOptions) {
    const qualityChanged = next.quality !== this.options.quality
    const motionChanged = next.reducedMotion !== this.options.reducedMotion
    this.options = next

    if (qualityChanged) {
      this.densityScale = 1
      this.buildParticles()
    }

    if (this.options.quality === "off") {
      this.stop()
      this.clear()
      return
    }

    if (motionChanged || this.rafId === null) {
      if (this.options.reducedMotion) {
        this.stop()
        this.renderFrame(0)
      } else {
        this.start()
      }
    }
  }

  public setPointer(x: number, y: number, active: boolean) {
    this.pointerX = x
    this.pointerY = y
    this.pointerActive = active
  }

  public setScroll(scrollY: number) {
    this.scrollY = scrollY
  }

  public resize(width: number, height: number) {
    if (width <= 0 || height <= 0) return
    this.width = width
    this.height = height
    this.dpr = Math.min(window.devicePixelRatio || 1, 2)
    this.canvas.width = Math.floor(width * this.dpr)
    this.canvas.height = Math.floor(height * this.dpr)
    if (this.ctx) {
      this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0)
    }
    this.buildParticles()
    if (this.options.reducedMotion && this.options.quality !== "off") {
      this.renderFrame(0)
    }
  }

  public start() {
    if (this.options.quality === "off") return
    if (this.options.reducedMotion) {
      this.renderFrame(0)
      return
    }
    if (this.rafId !== null) return
    this.lastTimestamp = performance.now()
    const tick = (now: number) => {
      if (document.hidden) {
        this.rafId = null
        return
      }
      const dt = Math.min((now - this.lastTimestamp) / 1000, 0.05)
      this.lastTimestamp = now

      if (dt > 0.028) {
        this.slowFrameStreak += 1
        if (this.slowFrameStreak >= 12 && this.densityScale > 0.5) {
          this.densityScale = 0.6
          this.buildParticles()
          this.slowFrameStreak = 0
        }
      } else {
        this.slowFrameStreak = 0
      }

      this.renderFrame(dt)
      this.rafId = requestAnimationFrame(tick)
    }
    this.rafId = requestAnimationFrame(tick)
  }

  public stop() {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId)
      this.rafId = null
    }
  }

  public destroy() {
    this.stop()
    this.clear()
    this.particles = []
  }

  private clear() {
    if (!this.ctx) return
    this.ctx.clearRect(0, 0, this.width, this.height)
  }

  private computeTargetCount(): number {
    if (this.options.quality === "off") return 0
    const area = this.width * this.height
    const isMobile = this.width < 768
    const cores = typeof navigator !== "undefined" ? navigator.hardwareConcurrency || 4 : 4
    const hardwareFactor = cores <= 4 ? 0.72 : 1

    let base = Math.round((area / 28000) * hardwareFactor)
    if (isMobile) base = Math.min(base, 26)
    if (this.options.quality === "minimal") base = Math.round(base * 0.45)

    return Math.max(14, Math.min(64, Math.round(base * this.densityScale)))
  }

  private buildParticles() {
    const count = this.computeTargetCount()
    const rng = mulberry32(20261203)
    const archetypes: ParticleArchetype[] = [
      "ambient",
      "fluid",
      "network",
      "orbital",
    ]
    const list: ParticleNode[] = []

    const tones: DomainTone[] = ["road", "base", "aviation", "base", "maritime", "base"]

    for (let i = 0; i < count; i += 1) {
      const z = 0.2 + rng() * 0.8
      const archetype = archetypes[i % archetypes.length]
      const tone = tones[i % tones.length]
      list.push({
        x: rng() * this.width,
        y: rng() * this.height,
        z,
        vx: (rng() - 0.5) * 8,
        vy: (rng() - 0.5) * 8,
        baseRadius: 1.15 + rng() * 1.95,
        phase: rng() * Math.PI * 2,
        speed: 0.28 + rng() * 0.45,
        orbitAngle: rng() * Math.PI * 2,
        orbitRadius: 54 + rng() * 130,
        archetype,
        tone,
        accent: tone !== "base",
      })
    }

    this.particles = list
  }

  private renderFrame(dt: number) {
    const ctx = this.ctx
    if (!ctx || this.options.quality === "off") return

    ctx.clearRect(0, 0, this.width, this.height)

    const energyBoost = this.options.isProcessing ? 1.85 : 1.0
    this.time += dt * energyBoost

    const isDark = this.options.theme === "dark"
    const palette: Record<DomainTone, string> = {
      base: isDark ? "148, 163, 184" : "71, 85, 105",
      road: isDark ? "45, 212, 191" : "15, 118, 110",
      aviation: isDark ? "56, 189, 248" : "2, 132, 199",
      maritime: isDark ? "251, 191, 36" : "217, 119, 6",
    }
    const anchorA = { x: this.width * 0.26, y: this.height * 0.34 }
    const anchorB = { x: this.width * 0.75, y: this.height * 0.64 }
    const parallaxOffset = (this.scrollY % 600) * 0.08

    // Smooth bounded 3D camera yaw/pitch from pointer position
    if (dt > 0) {
      const targetYaw =
        this.pointerActive && this.width > 0
          ? (this.pointerX / this.width - 0.5) * 26
          : Math.sin(this.time * 0.18) * 6
      const targetPitch =
        this.pointerActive && this.height > 0
          ? (this.pointerY / this.height - 0.5) * 18
          : Math.cos(this.time * 0.14) * 4
      const blend = Math.min(1, dt * 3.5)
      this.cameraYaw += (targetYaw - this.cameraYaw) * blend
      this.cameraPitch += (targetPitch - this.cameraPitch) * blend
    }

    // Subtle 3D geospatial orbital horizon ellipses
    if (this.options.quality !== "minimal") {
      const cx = this.width * 0.5 + this.cameraYaw * 0.65
      const cy = this.height * 0.52 + this.cameraPitch * 0.65 - parallaxOffset * 0.25
      const rx = Math.min(this.width * 0.42, 460)
      const ry = Math.max(96, rx * (0.28 + Math.sin(this.time * 0.12) * 0.02))
      const tilt = -0.14 + this.cameraYaw * 0.0022

      ctx.save()
      ctx.beginPath()
      ctx.ellipse(cx, cy, rx, ry, tilt, 0, Math.PI * 2)
      ctx.strokeStyle = isDark ? "rgba(45, 212, 191, 0.09)" : "rgba(15, 118, 110, 0.08)"
      ctx.lineWidth = 1
      ctx.stroke()

      ctx.beginPath()
      ctx.ellipse(cx, cy, rx * 0.68, ry * 0.74, -tilt * 1.4, 0, Math.PI * 2)
      ctx.strokeStyle = isDark ? "rgba(56, 189, 248, 0.08)" : "rgba(2, 132, 199, 0.065)"
      ctx.lineWidth = 1
      ctx.stroke()
      ctx.restore()
    }

    const networkPoints: Array<{ x: number; y: number; z: number; tone: DomainTone; accent: boolean }> = []

    for (let i = 0; i < this.particles.length; i += 1) {
      const p = this.particles[i]

      if (dt > 0) {
        if (p.archetype === "orbital") {
          const anchor = i % 2 === 0 ? anchorA : anchorB
          p.orbitAngle += dt * 0.14 * p.speed * energyBoost
          const targetX = anchor.x + Math.cos(p.orbitAngle) * p.orbitRadius * (0.7 + p.z * 0.4)
          const targetY = anchor.y + Math.sin(p.orbitAngle) * p.orbitRadius * 0.6
          p.x += (targetX - p.x) * Math.min(1, dt * 1.4)
          p.y += (targetY - p.y) * Math.min(1, dt * 1.4)
        } else {
          // Deterministic 4D curl-like spatial flow field
          const flowAngle =
            Math.sin(p.x * 0.0028 + this.time * 0.35 + p.phase) +
            Math.cos(p.y * 0.0028 - this.time * 0.28)
          const drift = (7 + p.z * 11) * p.speed * energyBoost
          p.vx = Math.cos(flowAngle) * drift
          p.vy = Math.sin(flowAngle) * drift

          // Bounded reactive pointer field
          if (this.pointerActive && this.width >= 768) {
            const dx = this.pointerX - p.x
            const dy = this.pointerY - p.y
            const distSq = dx * dx + dy * dy
            if (distSq > 64 && distSq < 28000) {
              const dist = Math.sqrt(distSq)
              const force = (1 - dist / 167) * 18 * p.z
              p.vx += (dx / dist) * force
              p.vy += (dy / dist) * force
            }
          }

          p.x += p.vx * dt
          p.y += p.vy * dt
        }

        // Seamless spatial wraparound
        if (p.x < -20) p.x = this.width + 20
        if (p.x > this.width + 20) p.x = -20
        if (p.y < -20) p.y = this.height + 20
        if (p.y > this.height + 20) p.y = -20
      }

      const depthParallax = 0.45 + p.z * 0.95
      const drawX = p.x + this.cameraYaw * depthParallax
      const drawY = p.y - parallaxOffset * p.z + this.cameraPitch * depthParallax
      const scale = 0.5 + p.z * 0.8
      const radius = p.baseRadius * scale
      const alpha = (isDark ? 0.16 : 0.13) + p.z * (isDark ? 0.28 : 0.2)
      const nodeRgb = palette[p.tone]

      if (p.archetype === "network" || p.z > 0.55) {
        networkPoints.push({ x: drawX, y: drawY, z: p.z, tone: p.tone, accent: p.accent })
      }

      if (p.accent && p.z > 0.72 && this.options.quality !== "minimal") {
        ctx.beginPath()
        ctx.arc(drawX, drawY, radius * 2.5, 0, Math.PI * 2)
        ctx.fillStyle = `rgba(${nodeRgb}, ${(alpha * 0.16).toFixed(3)})`
        ctx.fill()
      }

      ctx.beginPath()
      ctx.arc(drawX, drawY, radius, 0, Math.PI * 2)
      ctx.fillStyle = `rgba(${nodeRgb}, ${alpha.toFixed(3)})`
      ctx.fill()
    }

    // Subtle geometric network filaments between nearby spatial nodes
    if (this.options.quality !== "minimal") {
      const maxDist = 128
      const maxDistSq = maxDist * maxDist
      ctx.lineWidth = 0.8

      for (let i = 0; i < networkPoints.length; i += 1) {
        const a = networkPoints[i]
        for (let j = i + 1; j < networkPoints.length; j += 1) {
          const b = networkPoints[j]
          const dx = a.x - b.x
          const dy = a.y - b.y
          const dSq = dx * dx + dy * dy
          if (dSq < maxDistSq) {
            const strength = 1 - Math.sqrt(dSq) / maxDist
            const lineAlpha = strength * (isDark ? 0.11 : 0.085) * ((a.z + b.z) * 0.5)
            const rgb = a.accent ? palette[a.tone] : b.accent ? palette[b.tone] : palette.base
            ctx.beginPath()
            ctx.moveTo(a.x, a.y)
            ctx.lineTo(b.x, b.y)
            ctx.strokeStyle = `rgba(${rgb}, ${lineAlpha.toFixed(3)})`
            ctx.stroke()
          }
        }
      }
    }
  }
}
