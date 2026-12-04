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

function isTokenExpired(token: string): boolean {
  try {
    const parts = token.split(".")
    if (parts.length !== 3) return true
    const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/")
    const json = JSON.parse(atob(base64)) as { exp?: number }
    if (typeof json.exp !== "number") return true
    return Date.now() >= json.exp * 1000
  } catch {
    return true
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const router = useRouter()
  const pathname = usePathname()
  const [token, setTokenState] = useState<string | null>(null)
  const [user, setUser] = useState<AuthUser | null>(null)
  const [isHydrated, setIsHydrated] = useState(false)

  useEffect(() => {
    try {
      const storedToken = localStorage.getItem("nteis_token")
      const storedUser = localStorage.getItem("nteis_user")
      if (storedToken && !isTokenExpired(storedToken)) {
        setTokenState(storedToken)
        if (storedUser) {
          setUser(JSON.parse(storedUser))
        }
      } else {
        localStorage.removeItem("nteis_token")
        localStorage.removeItem("nteis_user")
      }
    } catch {
      localStorage.removeItem("nteis_token")
      localStorage.removeItem("nteis_user")
    } finally {
      setIsHydrated(true)
    }
  }, [])

  const login = useCallback((t: string, u: AuthUser) => {
    localStorage.setItem("nteis_token", t)
    localStorage.setItem("nteis_user", JSON.stringify(u))
    setTokenState(t)
    setUser(u)
  }, [])

  const logout = useCallback(() => {
    localStorage.removeItem("nteis_token")
    localStorage.removeItem("nteis_user")
    setTokenState(null)
    setUser(null)
  }, [])

  useEffect(() => {
    const handleUnauthorized = () => {
      setTokenState(null)
      setUser(null)
      if (pathname !== "/login") {
        router.replace("/login")
      }
    }
    window.addEventListener("nteis:unauthorized", handleUnauthorized)
    return () => window.removeEventListener("nteis:unauthorized", handleUnauthorized)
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
