"use client"

import {
  createContext,
  useContext,
  useState,
  useCallback,
  useEffect,
  ReactNode,
} from "react"
import { usePathname, useRouter } from "next/navigation"

export interface AuthUser {
  username: string
  role: string
}

interface AuthContextType {
  token: string | null
  user: AuthUser | null
  isAuthenticated: boolean
  isHydrated: boolean
  login: (token: string, user: AuthUser) => void
  logout: () => void
  setToken: (token: string | null) => void
}

const AuthContext = createContext<AuthContextType | undefined>(undefined)

function decodeJwtPayload(token: string): Record<string, unknown> | null {
  try {
    const parts = token.split(".")
    if (parts.length !== 3) return null
    const raw = parts[1].replace(/-/g, "+").replace(/_/g, "/")
    const padded = raw + "=".repeat((4 - (raw.length % 4)) % 4)
    const bin = atob(padded)
    const bytes = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i += 1) {
      bytes[i] = bin.charCodeAt(i)
    }
    const text = new TextDecoder("utf-8").decode(bytes)
    return JSON.parse(text) as Record<string, unknown>
  } catch {
    return null
  }
}

function deriveUserFromToken(token: string): AuthUser | null {
  const payload = decodeJwtPayload(token)
  if (!payload || typeof payload.exp !== "number" || Date.now() >= payload.exp * 1000) {
    return null
  }
  const appMeta =
    payload.app_metadata && typeof payload.app_metadata === "object"
      ? (payload.app_metadata as Record<string, unknown>)
      : null
  const roleCandidate =
    (typeof appMeta?.role === "string" && appMeta.role) ||
    (typeof payload.role === "string" && payload.role !== "authenticated" ? payload.role : "viewer")
  const username =
    (typeof payload.email === "string" && payload.email) ||
    (typeof payload.username === "string" && payload.username) ||
    (typeof payload.sub === "string" && payload.sub) ||
    "user"
  return { username, role: roleCandidate || "viewer" }
}

function tokenExpiresWithinMs(token: string, windowMs: number): boolean {
  const payload = decodeJwtPayload(token)
  if (!payload || typeof payload.exp !== "number") return true
  return Date.now() + windowMs >= payload.exp * 1000
}

function isTokenExpired(token: string): boolean {
  const payload = decodeJwtPayload(token)
  if (!payload || typeof payload.exp !== "number") return true
  return Date.now() >= payload.exp * 1000
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const router = useRouter()
  const pathname = usePathname()
  const [token, setTokenState] = useState<string | null>(null)
  const [user, setUser] = useState<AuthUser | null>(null)
  const [isHydrated, setIsHydrated] = useState(false)

  useEffect(() => {
    let active = true

    async function hydrateAuth() {
      try {
        const storedToken = localStorage.getItem("nteis_token")
        const storedUserRaw = localStorage.getItem("nteis_user")

        if (storedToken && !isTokenExpired(storedToken)) {
          let parsedUser: AuthUser | null = null
          if (storedUserRaw) {
            try {
              parsedUser = JSON.parse(storedUserRaw) as AuthUser
            } catch {
              parsedUser = null
            }
          }
          const initialUser = parsedUser || deriveUserFromToken(storedToken)
          if (!active) return
          setTokenState(storedToken)
          if (initialUser) {
            setUser(initialUser)
            localStorage.setItem("nteis_user", JSON.stringify(initialUser))
          }

          // Sync authoritative role/username from /api/v1/auth/me (e.g. DB user_profiles role)
          try {
            const meRes = await fetch("/api/v1/auth/me", {
              headers: { Authorization: `Bearer ${storedToken}` },
              cache: "no-store",
            })
            if (meRes.ok && active) {
              const meData = (await meRes.json()) as { username?: string; role?: string }
              if (meData.username && meData.role) {
                const synced = { username: meData.username, role: meData.role }
                setUser(synced)
                localStorage.setItem("nteis_user", JSON.stringify(synced))
              }
            } else if (meRes.status === 401 && active) {
              localStorage.removeItem("nteis_token")
              localStorage.removeItem("nteis_user")
              setTokenState(null)
              setUser(null)
            }
          } catch {
            // Keep locally verified JWT claims if transient network error occurs
          }
        } else {
          // Attempt transparent session recovery using HttpOnly refresh cookie if present
          let refreshed = false
          if (storedToken) {
            try {
              const refRes = await fetch("/api/v1/auth/refresh", {
                method: "POST",
                cache: "no-store",
              })
              if (refRes.ok && active) {
                const refData = (await refRes.json()) as {
                  access_token?: string
                  user?: AuthUser
                }
                if (refData.access_token && refData.user) {
                  localStorage.setItem("nteis_token", refData.access_token)
                  localStorage.setItem("nteis_user", JSON.stringify(refData.user))
                  setTokenState(refData.access_token)
                  setUser(refData.user)
                  refreshed = true
                }
              }
            } catch {
              // Fall through cleanly to signed-out state
            }
          }
          if (!refreshed && active) {
            localStorage.removeItem("nteis_token")
            localStorage.removeItem("nteis_user")
          }
        }
      } catch {
        localStorage.removeItem("nteis_token")
        localStorage.removeItem("nteis_user")
      } finally {
        if (active) setIsHydrated(true)
      }
    }

    hydrateAuth()
    return () => {
      active = false
    }
  }, [])

  const login = useCallback((t: string, u: AuthUser) => {
    localStorage.setItem("nteis_token", t)
    localStorage.setItem("nteis_user", JSON.stringify(u))
    setTokenState(t)
    setUser(u)
  }, [])

  const logout = useCallback(() => {
    const activeToken = localStorage.getItem("nteis_token")
    localStorage.removeItem("nteis_token")
    localStorage.removeItem("nteis_user")
    setTokenState(null)
    setUser(null)
    if (typeof window !== "undefined") {
      fetch("/api/v1/auth/logout", {
        method: "POST",
        headers: activeToken ? { Authorization: `Bearer ${activeToken}` } : undefined,
        keepalive: true,
      }).catch(() => undefined)
    }
  }, [])

  useEffect(() => {
    if (!token || !tokenExpiresWithinMs(token, 4 * 60 * 1000)) return
    let active = true
    fetch("/api/v1/auth/refresh", { method: "POST", cache: "no-store" })
      .then(async (res) => {
        if (!res.ok || !active) return
        const data = (await res.json()) as { access_token?: string; user?: AuthUser }
        if (data.access_token && data.user && active) {
          localStorage.setItem("nteis_token", data.access_token)
          localStorage.setItem("nteis_user", JSON.stringify(data.user))
          setTokenState(data.access_token)
          setUser(data.user)
        }
      })
      .catch(() => undefined)
    return () => {
      active = false
    }
  }, [token])

  useEffect(() => {
    const handleStorage = (e: StorageEvent) => {
      if (e.key === "nteis_token") {
        const nextToken = e.newValue
        if (!nextToken || isTokenExpired(nextToken)) {
          setTokenState(null)
          setUser(null)
        } else {
          setTokenState(nextToken)
          const derived = deriveUserFromToken(nextToken)
          if (derived) setUser(derived)
        }
      }
      if (e.key === "nteis_user" && e.newValue) {
        try {
          setUser(JSON.parse(e.newValue) as AuthUser)
        } catch {
          // Ignore malformed storage payload
        }
      }
    }
    const handleTokenRefreshed = (e: Event) => {
      const detail = (e as CustomEvent<{ token: string; user: AuthUser }>).detail
      if (detail?.token) {
        setTokenState(detail.token)
        if (detail.user) setUser(detail.user)
      }
    }
    const handleUnauthorized = () => {
      setTokenState(null)
      setUser(null)
      if (pathname !== "/login") {
        router.replace("/login")
      }
    }
    window.addEventListener("storage", handleStorage)
    window.addEventListener("nteis:token-refreshed", handleTokenRefreshed)
    window.addEventListener("nteis:unauthorized", handleUnauthorized)
    return () => {
      window.removeEventListener("storage", handleStorage)
      window.removeEventListener("nteis:token-refreshed", handleTokenRefreshed)
      window.removeEventListener("nteis:unauthorized", handleUnauthorized)
    }
  }, [pathname, router])

  const setToken = useCallback((t: string | null) => {
    if (t && !isTokenExpired(t)) {
      localStorage.setItem("nteis_token", t)
      setTokenState(t)
    } else {
      localStorage.removeItem("nteis_token")
      localStorage.removeItem("nteis_user")
      setTokenState(null)
      setUser(null)
    }
  }, [])

  return (
    <AuthContext.Provider
      value={{
        token,
        user,
        isAuthenticated: !!token,
        isHydrated,
        login,
        logout,
        setToken,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) {
    throw new Error("useAuth must be used within an AuthProvider")
  }
  return ctx
}
