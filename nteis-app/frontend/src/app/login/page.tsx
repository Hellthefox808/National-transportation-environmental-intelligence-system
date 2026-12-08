"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { useAuth } from "@/contexts/auth-context"
import { useExperience } from "@/contexts/experience-context"
import {
  AuthProvidersStatus,
  getAuthProviders,
  getMe,
  healthCheck,
  login,
  loginSupabase,
  signupAccount,
} from "@/lib/api"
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

type AuthTab = "signin" | "signup"
type AuthChannel = "supabase" | "local"

export default function LoginPage() {
  const [tab, setTab] = useState<AuthTab>("signin")
  const [channel, setChannel] = useState<AuthChannel>(
    process.env.NEXT_PUBLIC_SUPABASE_URL ? "supabase" : "local",
  )
  const [providers, setProviders] = useState<AuthProvidersStatus | null>(null)
  const [prototypeAuthEnabled, setPrototypeAuthEnabled] = useState<boolean | null>(null)

  // Sign-in state
  const [identifier, setIdentifier] = useState("")
  const [password, setPassword] = useState("")

  // Sign-up state
  const [fullName, setFullName] = useState("")
  const [signupUsername, setSignupUsername] = useState("")
  const [signupEmail, setSignupEmail] = useState("")
  const [signupPassword, setSignupPassword] = useState("")
  const [confirmPassword, setConfirmPassword] = useState("")

  const [error, setError] = useState("")
  const [infoNotice, setInfoNotice] = useState("")
  const [isLoading, setIsLoading] = useState(false)

  const { login: setAuth } = useAuth()
  const { theme, toggleTheme, beginProcessing, endProcessing, notify } =
    useExperience()
  const router = useRouter()

  useEffect(() => {
    Promise.allSettled([getAuthProviders(), healthCheck()]).then(([provRes, healthRes]) => {
      if (provRes.status === "fulfilled") {
        setProviders(provRes.value)
        setPrototypeAuthEnabled(provRes.value.prototype_mode)
        if (
          provRes.value.supabase_configured &&
          !provRes.value.local_signup_enabled
        ) {
          setChannel("supabase")
        }
      } else if (healthRes.status === "fulfilled") {
        setPrototypeAuthEnabled(Boolean(healthRes.value.prototype_mode))
      }
    })
  }, [])

  const extractDetail = (err: unknown, fallback: string): string => {
    const respDetail = (
      err as { response?: { data?: { detail?: unknown } } }
    )?.response?.data?.detail
    if (typeof respDetail === "string" && respDetail.trim()) return respDetail
    return fallback
  }

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault()
    setError("")
    setInfoNotice("")
    setIsLoading(true)
    beginProcessing()

    try {
      const trimmedId = identifier.trim()
      if (channel === "supabase") {
        const res = await loginSupabase({ email: trimmedId, password })
        localStorage.setItem("nteis_token", res.access_token)
        let username = res.user?.username || trimmedId
        let role = res.user?.role || "viewer"
        try {
          const me = await getMe()
          username = me.username
          role = me.role
        } catch {
          // Use verified login response if profile re-fetch fails
        }
        setAuth(res.access_token, { username, role })
        notify({
          tone: "success",
          title: "Supabase Session Authenticated",
          message: `Signed in via Supabase JWKS as ${username} (${role}).`,
        })
        router.push("/dashboard")
      } else {
        const data = await login(trimmedId, password)
        localStorage.setItem("nteis_token", data.access_token)
        let resolvedUsername = trimmedId
        let resolvedRole = trimmedId === "analyst" ? "analyst" : "viewer"
        try {
          const me = await getMe()
          resolvedUsername = me.username
          resolvedRole = me.role
        } catch {
          // Fallback to issued claim context
        }
        setAuth(data.access_token, {
          username: resolvedUsername,
          role: resolvedRole,
        })
        notify({
          tone: "success",
          title: "Session Authenticated",
          message: `Signed in as ${resolvedUsername} (${resolvedRole}).`,
        })
        router.push("/dashboard")
      }
    } catch (err: unknown) {
      const detail = extractDetail(
        err,
        "Login failed. Please verify credentials and backend availability.",
      )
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

  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault()
    setError("")
    setInfoNotice("")

    if (signupPassword !== confirmPassword) {
      setError("Passwords do not match.")
      return
    }
    if (signupPassword.length < 12) {
      setError(
        "Password must be at least 12 characters with lowercase, uppercase, and digits.",
      )
      return
    }

    setIsLoading(true)
    beginProcessing()
    try {
      const res = await signupAccount({
        email: signupEmail.trim(),
        password: signupPassword,
        username: signupUsername.trim() || undefined,
        full_name: fullName.trim() || undefined,
        provider: channel,
      })

      if (res.requires_email_confirmation || !res.access_token) {
        setInfoNotice(res.message)
        notify({
          tone: "info",
          title: "Confirmation Required",
          message: res.message,
        })
        setTab("signin")
        setChannel("supabase")
        setIdentifier(signupEmail.trim())
        return
      }

      localStorage.setItem("nteis_token", res.access_token)
      const me = await getMe().catch(() => ({
        username: res.user.username || res.user.email,
        role: res.user.role || "viewer",
      }))
      setAuth(res.access_token, {
        username: me.username,
        role: me.role,
      })
      notify({
        tone: "success",
        title: "Account Created",
        message: `${res.message} Signed in as ${me.username}.`,
      })
      router.push("/dashboard")
    } catch (err: unknown) {
      const detail = extractDetail(
        err,
        "Account creation failed. Verify password strength and provider settings.",
      )
      setError(detail)
      notify({
        tone: "error",
        title: "Sign Up Failed",
        message: detail,
      })
    } finally {
      endProcessing()
      setIsLoading(false)
    }
  }

  const supabaseEnvConfigured = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL)
  const supabaseEnabled = providers
    ? providers.supabase_configured
    : supabaseEnvConfigured
  const localEnabled =
    prototypeAuthEnabled !== null ? prototypeAuthEnabled : !supabaseEnvConfigured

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
            <div className="flex items-center justify-between gap-2">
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
              <Badge variant="warning">Synthetic Prototype v0.2</Badge>
            </div>
            <CardTitle className="text-2xl font-semibold tracking-tight pt-2">
              {tab === "signin" ? "Sign in to NTEIS" : "Create NTEIS Account"}
            </CardTitle>
            <CardDescription>
              National Transportation Environmental Intelligence System
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-5">
            <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-black/[0.04] dark:bg-white/[0.06]">
              <button
                type="button"
                onClick={() => {
                  setTab("signin")
                  setError("")
                }}
                className={`py-2 rounded-lg text-xs font-semibold transition-colors ${
                  tab === "signin"
                    ? "material-crystal text-spatial-ink shadow-sm"
                    : "text-spatial-secondary hover:text-spatial-ink"
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setTab("signup")
                  setError("")
                }}
                className={`py-2 rounded-lg text-xs font-semibold transition-colors ${
                  tab === "signup"
                    ? "material-crystal text-spatial-ink shadow-sm"
                    : "text-spatial-secondary hover:text-spatial-ink"
                }`}
              >
                Create Account
              </button>
            </div>

            <div className="space-y-1.5">
              <p className="text-[11px] font-medium uppercase tracking-wider text-spatial-muted">
                Authentication Backend
              </p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={!supabaseEnabled}
                  onClick={() => setChannel("supabase")}
                  className={`px-3 py-2 rounded-xl border text-xs font-medium transition-colors text-left ${
                    channel === "supabase"
                      ? "border-spatial-accent bg-spatial-accent/10 text-spatial-ink"
                      : "border-black/10 dark:border-white/10 text-spatial-secondary"
                  } ${!supabaseEnabled ? "opacity-50 cursor-not-allowed" : ""}`}
                >
                  <span className="block font-semibold">Supabase Auth</span>
                  <span className="block text-[10px] text-spatial-muted">
                    {supabaseEnabled ? "JWKS Verified" : "Not Configured"}
                  </span>
                </button>
                <button
                  type="button"
                  disabled={!localEnabled}
                  onClick={() => setChannel("local")}
                  className={`px-3 py-2 rounded-xl border text-xs font-medium transition-colors text-left ${
                    channel === "local"
                      ? "border-spatial-accent bg-spatial-accent/10 text-spatial-ink"
                      : "border-black/10 dark:border-white/10 text-spatial-secondary"
                  } ${!localEnabled ? "opacity-50 cursor-not-allowed" : ""}`}
                >
                  <span className="block font-semibold">Local DB Auth</span>
                  <span className="block text-[10px] text-spatial-muted">
                    {localEnabled ? "SQLite / PG Prototype" : "Disabled in Prod"}
                  </span>
                </button>
              </div>
            </div>

            {infoNotice && (
              <div
                role="status"
                className="rounded-xl border border-teal-500/30 bg-teal-500/10 px-4 py-3 text-xs text-teal-900 dark:text-teal-200"
              >
                {infoNotice}
              </div>
            )}

            {tab === "signin" ? (
              !supabaseEnabled && !localEnabled ? (
                <div
                  role="note"
                  className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs text-amber-900 dark:text-amber-200 space-y-2"
                >
                  <p className="font-semibold">Authentication Unconfigured</p>
                  <p>
                    Prototype auth is disabled and Supabase keys are unset in backend
                    configuration.
                  </p>
                </div>
              ) : (
                <form onSubmit={handleSignIn} className="space-y-4">
                  <Input
                    label={channel === "supabase" ? "Email Address" : "Username or Email"}
                    type={channel === "supabase" ? "email" : "text"}
                    placeholder={
                      channel === "supabase"
                        ? "you@example.com"
                        : "Enter username or email"
                    }
                    autoComplete={channel === "supabase" ? "email" : "username"}
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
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
                    {channel === "supabase" ? "Sign in with Supabase" : "Sign in"}
                  </Button>
                </form>
              )
            ) : (
              <form onSubmit={handleSignUp} className="space-y-3.5">
                <Input
                  label="Full Name (optional)"
                  placeholder="Ravi Ranjan Singh"
                  autoComplete="name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                />
                {channel === "local" && (
                  <Input
                    label="Username"
                    placeholder="e.g. sbu_researcher"
                    autoComplete="username"
                    value={signupUsername}
                    onChange={(e) => setSignupUsername(e.target.value)}
                    required
                  />
                )}
                <Input
                  label="Email Address"
                  type="email"
                  placeholder="researcher@example.edu"
                  autoComplete="email"
                  value={signupEmail}
                  onChange={(e) => setSignupEmail(e.target.value)}
                  required
                />
                <Input
                  label="Password (min 12 chars, upper + lower + digit)"
                  type="password"
                  placeholder="••••••••••••"
                  autoComplete="new-password"
                  value={signupPassword}
                  onChange={(e) => setSignupPassword(e.target.value)}
                  required
                />
                <Input
                  label="Confirm Password"
                  type="password"
                  placeholder="••••••••••••"
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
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
                  {channel === "supabase"
                    ? "Sign up with Supabase Auth"
                    : "Create Local DB Account"}
                </Button>
              </form>
            )}
          </CardContent>
        </div>

        <CardFooter className="flex flex-col gap-1.5 border-t border-black/5 dark:border-white/10 bg-black/[0.02] dark:bg-white/[0.02] px-6 py-4">
          <p className="text-xs text-spatial-secondary text-center">
            {channel === "supabase"
              ? "Supabase Auth issues ES256 JWTs verified via server JWKS (default role: viewer)."
              : "Built-in prototype usernames: admin (Administrator) or analyst (Analyst); passphrases are in repository setup."}
          </p>
          <p className="text-[11px] text-spatial-muted text-center">
            PROTOTYPE v0.2 — Synthetic Data Only. Not a Government of India system.
          </p>
        </CardFooter>
      </Card>
    </main>
  )
}
