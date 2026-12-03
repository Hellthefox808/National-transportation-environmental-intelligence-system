"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { useAuth } from "@/contexts/auth-context"
import { useExperience } from "@/contexts/experience-context"
import { getMe, login } from "@/lib/api"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"

export default function LoginPage() {
  const [username, setUsername] = useState("")
  const [password, setPassword] = useState("")
  const [error, setError] = useState("")
  const [isLoading, setIsLoading] = useState(false)
  const { login: setAuth } = useAuth()
  const { theme, toggleTheme, beginProcessing, endProcessing, notify } =
    useExperience()
  const router = useRouter()

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError("")
    setIsLoading(true)
    beginProcessing()
    try {
      const data = await login(username.trim(), password)
      localStorage.setItem("nteis_token", data.access_token)
      let resolvedRole = username.trim() === "analyst" ? "analyst" : "administrator"
      try {
        const me = await getMe()
        resolvedRole = me.role
      } catch {
        // Fallback if profile lookup fails after token issuance
      }
      setAuth(data.access_token, {
        username: username.trim(),
        role: resolvedRole,
      })
      notify({
        tone: "success",
        title: "Session Authenticated",
        message: `Signed in as ${username.trim()} (${resolvedRole}).`,
      })
      router.push("/dashboard")
    } catch (err: unknown) {
      const detail =
        (err as { response?: { data?: { detail?: string } } })?.response?.data
          ?.detail || "Login failed. Please verify credentials and backend availability."
      setError(detail)
      notify({
        tone: "error",
        title: "Authentication Failed",
        message: detail,
      })
    } finally {
      endProcessing()
      setIsLoading(false)
    }
  }

  return (
    <main className="min-h-screen flex flex-col items-center justify-center p-4 sm:p-6">
      <div className="fixed top-4 right-4 z-30">
        <button
          type="button"
          onClick={toggleTheme}
          aria-label={`Switch to ${theme === "light" ? "dark" : "light"} spatial theme`}
          className="px-3.5 min-h-[40px] rounded-xl material-ambient text-xs font-medium text-spatial-secondary hover:text-spatial-ink transition-colors"
        >
          {theme === "light" ? "Light Spatial" : "Dark Spatial"}
        </button>
      </div>

      <Card
        material="crystal"
        hover
        tilt
        padded={false}
        className="w-full max-w-md overflow-hidden"
      >
        <div className="p-6 sm:p-8">
          <CardHeader className="space-y-2 pb-5">
            <div className="flex items-center justify-between">
              <div className="w-10 h-10 rounded-xl material-ambient flex items-center justify-center text-spatial-accent">
                <svg
                  aria-hidden="true"
                  className="w-5 h-5"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M12 2L3 7v10l9 5 9-5V7l-9-5z" />
                  <path d="M12 22V12" />
                  <path d="M21 7l-9 5-9-5" />
                </svg>
              </div>
              <Badge variant="warning">Synthetic Prototype v0.1</Badge>
            </div>
            <CardTitle className="text-2xl font-semibold tracking-tight pt-2">
              Sign in to NTEIS
            </CardTitle>
            <CardDescription>
              National Transportation Environmental Intelligence System
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-5">
            <form onSubmit={handleSubmit} className="space-y-4">
              <Input
                label="Username"
                placeholder="admin"
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                required
              />
              <Input
                label="Password"
                type="password"
                placeholder="••••••••"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
              {error && (
                <div
                  role="alert"
                  className="rounded-xl bg-red-500/10 border border-red-500/25 px-4 py-3 text-sm text-red-700 dark:text-red-300"
                >
                  {error}
                </div>
              )}
              <Button type="submit" className="w-full" isLoading={isLoading}>
                Sign in
              </Button>
            </form>

            <div className="pt-2">
              <p className="text-xs font-medium text-spatial-muted mb-2">
                Quick-fill prototype credentials
              </p>
              <div className="grid grid-cols-2 gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setUsername("admin")
                    setPassword("admin_dev_change_me")
                  }}
                >
                  Fill Admin
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setUsername("analyst")
                    setPassword("analyst_dev_change_me")
                  }}
                >
                  Fill Analyst
                </Button>
              </div>
            </div>
          </CardContent>
        </div>

        <CardFooter className="flex flex-col gap-1.5 border-t border-black/5 dark:border-white/10 bg-black/[0.02] dark:bg-white/[0.02] px-6 py-4">
          <p className="text-xs text-spatial-secondary text-center font-mono">
            admin / admin_dev_change_me · analyst / analyst_dev_change_me
          </p>
          <p className="text-[11px] text-spatial-muted text-center">
            PROTOTYPE v0.1 — Synthetic Data Only. Not a Government of India system.
          </p>
        </CardFooter>
      </Card>
    </main>
  )
}
