"use client"

import { useEffect, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { animate, createAnimatable, createScope, type Scope } from "animejs"
import { useAuth } from "@/contexts/auth-context"
import { useExperience } from "@/contexts/experience-context"
import {
  AuthProvidersStatus,
  getAuthProviders,
  getMe,
  healthCheck,
  login,
  loginSupabase,
  loginWithQuickEmail,
  recoverPassword,
  resendConfirmation,
  signupAccount,
} from "@/lib/api"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"

type AuthTab = "signin" | "signup" | "recover"
type AuthChannel = "supabase" | "local"

export default function LoginPage() {
  const [tab, setTab] = useState<AuthTab>("signin")
  const [channel, setChannel] = useState<AuthChannel>(
    process.env.NEXT_PUBLIC_SUPABASE_URL ? "supabase" : "local",
  )
  const [providers, setProviders] = useState<AuthProvidersStatus | null>(null)
  const [prototypeAuthEnabled, setPrototypeAuthEnabled] = useState<boolean | null>(null)
  const [quickEmailEnabled, setQuickEmailEnabled] = useState<boolean>(
    process.env.NEXT_PUBLIC_QUICK_EMAIL_LOGIN !== "false",
  )
  const [usePasswordMode, setUsePasswordMode] = useState<boolean>(
    process.env.NEXT_PUBLIC_QUICK_EMAIL_LOGIN === "false",
  )

  const [identifier, setIdentifier] = useState("")
  const [password, setPassword] = useState("")

  const [fullName, setFullName] = useState("")
  const [signupUsername, setSignupUsername] = useState("")
  const [signupEmail, setSignupEmail] = useState("")
  const [signupPassword, setSignupPassword] = useState("")
  const [confirmPassword, setConfirmPassword] = useState("")

  const [error, setError] = useState("")
  const [fieldError, setFieldError] = useState<"password" | "confirm" | "email" | null>(null)
  const [infoNotice, setInfoNotice] = useState("")
  const [pendingConfirmEmail, setPendingConfirmEmail] = useState("")
  const [resending, setResending] = useState(false)
  const [recoverEmail, setRecoverEmail] = useState("")
  const [isLoading, setIsLoading] = useState(false)

  const stageRef = useRef<HTMLDivElement | null>(null)
  const prismRef = useRef<HTMLDivElement | null>(null)
  const submitLockRef = useRef(false)

  const { login: setAuth, isAuthenticated, isHydrated } = useAuth()
  const { theme, toggleTheme, motionMode, beginProcessing, endProcessing, notify } =
    useExperience()
  const router = useRouter()

  useEffect(() => {
    const forwardIfAuthCallback = () => {
      const rawHash = window.location.hash || ""
      const rawSearch = window.location.search || ""
      if (
        rawHash.includes("access_token=") ||
        rawHash.includes("error=") ||
        rawHash.includes("error_description=") ||
        rawSearch.includes("token_hash=") ||
        rawSearch.includes("code=") ||
        rawSearch.includes("error=") ||
        rawSearch.includes("error_description=")
      ) {
        router.replace(`/auth/callback${rawSearch}${rawHash}`)
        return true
      }
      return false
    }

    if (forwardIfAuthCallback()) return
    window.addEventListener("hashchange", forwardIfAuthCallback)
    if (isHydrated && isAuthenticated) {
      router.replace("/dashboard")
    }
    return () => window.removeEventListener("hashchange", forwardIfAuthCallback)
  }, [isAuthenticated, isHydrated, router])

  useEffect(() => {
    Promise.allSettled([getAuthProviders(), healthCheck()]).then(([provRes, healthRes]) => {
      if (provRes.status === "fulfilled") {
        setProviders(provRes.value)
        setPrototypeAuthEnabled(provRes.value.prototype_mode)
        const quickAllowed = Boolean(provRes.value.quick_email_login)
        setQuickEmailEnabled(quickAllowed)
        if (!quickAllowed) {
          setUsePasswordMode(true)
        }
        if (provRes.value.supabase_configured && !provRes.value.local_signup_enabled) {
          setChannel("supabase")
        } else if (!provRes.value.supabase_configured && provRes.value.prototype_mode) {
          setChannel("local")
        }
      } else if (healthRes.status === "fulfilled") {
        setPrototypeAuthEnabled(Boolean(healthRes.value.prototype_mode))
      }
    })
  }, [])

  useEffect(() => {
    if (!stageRef.current || motionMode === "reduced") return
    const scope: Scope = createScope({ root: stageRef }).add(() => {
      animate(".login-reveal", {
        y: [10, 0],
        scale: [0.992, 1],
        duration: 480,
        ease: "outExpo",
      })

      animate(".login-orbit-a", {
        rotateZ: [0, 360],
        duration: 24000,
        ease: "linear",
        loop: true,
      })

      animate(".login-orbit-b", {
        rotateZ: [360, 0],
        duration: 18000,
        ease: "linear",
        loop: true,
      })

      if (prismRef.current) {
        const prismRig = createAnimatable(prismRef.current, {
          rotateX: { unit: "deg", duration: 420, ease: "outCubic" },
          rotateY: { unit: "deg", duration: 420, ease: "outCubic" },
        })

        const onPointerMove = (e: PointerEvent) => {
          if (e.pointerType !== "mouse" || window.innerWidth < 1024) return
          const nx = e.clientX / window.innerWidth - 0.5
          const ny = e.clientY / window.innerHeight - 0.5
          prismRig.rotateY(nx * 22)
          prismRig.rotateX(-ny * 18)
        }

        window.addEventListener("pointermove", onPointerMove, { passive: true })
        return () => window.removeEventListener("pointermove", onPointerMove)
      }
      return undefined
    })

    return () => scope.revert()
  }, [motionMode])

  const extractDetail = (err: unknown, fallback: string): string => {
    const axiosErr = err as {
      response?: { status?: number; data?: { detail?: unknown } }
      message?: string
    }
    const respDetail = axiosErr?.response?.data?.detail
    if (typeof respDetail === "string" && respDetail.trim()) return respDetail
    if (Array.isArray(respDetail) && respDetail.length > 0) {
      const firstMsg = (respDetail[0] as { msg?: unknown })?.msg
      if (typeof firstMsg === "string" && firstMsg.trim()) return firstMsg
    }
    const status = axiosErr?.response?.status
    if (typeof status === "number" && status >= 500) {
      return "Authentication service unavailable right now. Ensure the local backend or Supabase Auth is reachable and try again."
    }
    if (axiosErr?.message && !axiosErr.response) {
      return "Unable to reach the authentication server. Check that the dev server is running and try again."
    }
    return fallback
  }

  const handleQuickEmailSignIn = async (e?: React.FormEvent, overrideEmail?: string) => {
    if (e) e.preventDefault()
    if (submitLockRef.current) return
    const cleanEmail = (overrideEmail ?? identifier).trim().toLowerCase()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setFieldError("email")
      setError("Please enter a valid email address.")
      return
    }
    submitLockRef.current = true
    setError("")
    setFieldError(null)
    setInfoNotice("")
    setPendingConfirmEmail("")
    setIsLoading(true)
    beginProcessing()

    try {
      const res = await loginWithQuickEmail(cleanEmail)
      localStorage.setItem("nteis_token", res.access_token)
      let username = res.user?.username || cleanEmail
      let role = res.user?.role || "analyst"
      try {
        const me = await getMe()
        username = me.username
        role = me.role
      } catch (meErr: unknown) {
        const meStatus = (meErr as { response?: { status?: number } })?.response?.status
        if (meStatus === 401 || meStatus === 403) {
          localStorage.removeItem("nteis_token")
          throw meErr
        }
      }
      setAuth(res.access_token, { username, role })
      notify({
        tone: "success",
        title: "Welcome to NTEIS",
        message: `Signed in as ${username}.`,
      })
      router.push("/dashboard")
    } catch (err: unknown) {
      const detail = extractDetail(
        err,
        "Unable to sign in with this email right now.",
      )
      setError(detail)
      notify({
        tone: "error",
        title: "Sign in failed",
        message: detail,
      })
    } finally {
      submitLockRef.current = false
      endProcessing()
      setIsLoading(false)
    }
  }

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault()
    if (submitLockRef.current) return
    submitLockRef.current = true
    setError("")
    setFieldError(null)
    setInfoNotice("")
    setPendingConfirmEmail("")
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
        } catch (meErr: unknown) {
          const meStatus = (meErr as { response?: { status?: number } })?.response?.status
          if (meStatus === 401 || meStatus === 403) {
            localStorage.removeItem("nteis_token")
            throw meErr
          }
          // Use verified login response if profile re-fetch hit a transient error
        }
        setAuth(res.access_token, { username, role })
        notify({
          tone: "success",
          title: "Welcome to NTEIS",
          message: `Signed in as ${username}.`,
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
        } catch (meErr: unknown) {
          const meStatus = (meErr as { response?: { status?: number } })?.response?.status
          if (meStatus === 401 || meStatus === 403) {
            localStorage.removeItem("nteis_token")
            throw meErr
          }
          // Fallback to issued claim context
        }
        setAuth(data.access_token, {
          username: resolvedUsername,
          role: resolvedRole,
        })
        notify({
          tone: "success",
          title: "Welcome to NTEIS",
          message: `Signed in as ${resolvedUsername}.`,
        })
        router.push("/dashboard")
      }
    } catch (err: unknown) {
      const detail = extractDetail(
        err,
        "Check your email and password and try again.",
      )
      setError(detail)
      if (detail.toLowerCase().includes("confirm") && channel === "supabase") {
        setPendingConfirmEmail(identifier.trim())
      }
      notify({
        tone: "error",
        title: "Sign in failed",
        message: detail,
      })
    } finally {
      submitLockRef.current = false
      endProcessing()
      setIsLoading(false)
    }
  }

  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault()
    if (submitLockRef.current) return
    setError("")
    setFieldError(null)
    setInfoNotice("")

    if (signupPassword !== confirmPassword) {
      setFieldError("confirm")
      setError("Passwords do not match.")
      return
    }
    const strongPw =
      signupPassword.length >= 12 &&
      /[a-z]/.test(signupPassword) &&
      /[A-Z]/.test(signupPassword) &&
      /[0-9]/.test(signupPassword)
    if (!strongPw) {
      setFieldError("password")
      setError(
        "Use at least 12 characters with uppercase, lowercase, and a number.",
      )
      return
    }

    submitLockRef.current = true
    setIsLoading(true)
    beginProcessing()
    try {
      const res = await signupAccount({
        email: signupEmail.trim(),
        password: signupPassword,
        username: signupUsername.trim() || undefined,
        full_name: fullName.trim() || undefined,
        provider: channel,
        redirect_to: `${window.location.origin}/auth/callback`,
      })

      if (res.requires_email_confirmation || !res.access_token) {
        const cleanEmail = signupEmail.trim()
        setPendingConfirmEmail(cleanEmail)
        setInfoNotice(res.message)
        notify({
          tone: "info",
          title: "Check your email",
          message: res.message,
        })
        setTab("signin")
        setUsePasswordMode(true)
        setChannel("supabase")
        setIdentifier(cleanEmail)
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
        title: "Account created",
        message: `Signed in as ${me.username}.`,
      })
      router.push("/dashboard")
    } catch (err: unknown) {
      const detail = extractDetail(
        err,
        "Could not create account. Verify your details and try again.",
      )
      setError(detail)
      notify({
        tone: "error",
        title: "Sign up failed",
        message: detail,
      })
    } finally {
      submitLockRef.current = false
      endProcessing()
      setIsLoading(false)
    }
  }

  const handleResendConfirmation = async () => {
    const emailTarget = (pendingConfirmEmail || identifier).trim()
    if (!emailTarget || submitLockRef.current) return
    submitLockRef.current = true
    setResending(true)
    setError("")
    try {
      const res = await resendConfirmation({
        email: emailTarget,
        redirect_to: `${window.location.origin}/auth/callback`,
      })
      setInfoNotice(res.message)
      notify({
        tone: "info",
        title: "Confirmation link resent",
        message: res.message,
      })
    } catch (err: unknown) {
      const detail = extractDetail(err, "Unable to resend confirmation email.")
      setError(detail)
    } finally {
      submitLockRef.current = false
      setResending(false)
    }
  }

  const handleRecoverSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (submitLockRef.current) return
    submitLockRef.current = true
    setError("")
    setFieldError(null)
    setInfoNotice("")
    setPendingConfirmEmail("")
    setIsLoading(true)
    beginProcessing()
    try {
      const res = await recoverPassword({
        email: recoverEmail.trim(),
        redirect_to: `${window.location.origin}/auth/callback`,
      })
      setInfoNotice(res.message)
      setTab("signin")
      setIdentifier(recoverEmail.trim())
      notify({
        tone: "info",
        title: "Reset email sent",
        message: res.message,
      })
    } catch (err: unknown) {
      const detail = extractDetail(err, "Unable to send password reset email.")
      setError(detail)
    } finally {
      submitLockRef.current = false
      endProcessing()
      setIsLoading(false)
    }
  }

  const supabaseEnvConfigured = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL)
  const supabaseEnabled = providers ? providers.supabase_configured : supabaseEnvConfigured
  const localEnabled =
    prototypeAuthEnabled !== null ? prototypeAuthEnabled : !supabaseEnvConfigured
  const canSwitchProviders = supabaseEnabled && localEnabled
  const isQuickSignInActive = quickEmailEnabled && !usePasswordMode
  const authUnavailable = !supabaseEnabled && !localEnabled && !quickEmailEnabled

  return (
    <main
      ref={stageRef}
      className="min-h-screen flex flex-col items-center justify-center p-4 sm:p-8"
    >
      <div className="fixed top-4 right-4 z-30">
        <button
          type="button"
          onClick={toggleTheme}
          aria-label={`Switch to ${theme === "light" ? "dark" : "light"} spatial theme`}
          className="inline-flex items-center gap-2 px-3.5 min-h-[40px] rounded-xl material-ambient text-xs font-medium text-spatial-secondary hover:text-spatial-ink transition-colors"
        >
          {theme === "light" ? (
            <svg aria-hidden="true" className="w-3.5 h-3.5 text-teal-700" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="12" cy="12" r="4" />
              <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
            </svg>
          ) : (
            <svg aria-hidden="true" className="w-3.5 h-3.5 text-teal-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
            </svg>
          )}
          <span>{theme === "light" ? "Light" : "Dark"}</span>
        </button>
      </div>

      <div className="login-reveal w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
        {/* Desktop Left Spatial Showcase */}
        <section
          aria-label="NTEIS Platform Overview"
          className="hidden lg:flex lg:col-span-6 flex-col items-start space-y-7 pr-4"
        >
          {/* Interactive 3D Anime.js Spatial Emblem */}
          <div className="spatial-perspective-stage py-2">
            <div
              ref={prismRef}
              aria-hidden="true"
              className="relative w-28 h-28 flex items-center justify-center will-change-transform"
              style={{ transformStyle: "preserve-3d" }}
            >
              <div
                className="login-orbit-a absolute inset-0 rounded-full border border-teal-600/35 dark:border-teal-400/40 border-dashed"
                style={{ transform: "rotateX(64deg)" }}
              />
              <div
                className="login-orbit-b absolute inset-2.5 rounded-full border border-sky-600/35 dark:border-sky-400/40"
                style={{ transform: "rotateY(58deg)" }}
              />
              <div className="w-14 h-14 rounded-2xl material-crystal flex items-center justify-center text-spatial-accent shadow-lg">
                <svg
                  aria-hidden="true"
                  className="w-7 h-7"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.75"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M12 2L3 7v10l9 5 9-5V7l-9-5z" />
                  <path d="M12 22V12" />
                  <path d="M21 7l-9 5-9-5" />
                </svg>
              </div>
            </div>
          </div>

          <div className="space-y-3 max-w-md">
            <h1 className="text-3xl xl:text-4xl font-semibold tracking-tight text-spatial-ink leading-[1.15]">
              National Transportation Environmental Intelligence
            </h1>
            <p className="text-base text-spatial-secondary leading-relaxed">
              Analyze deterministic synthetic emissions across India&apos;s road corridors, aviation trunks, and maritime lanes in one 3D spatial workspace.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            {["Road & EV Grid", "Aviation", "Maritime", "India 3D Twin"].map((item) => (
              <span
                key={item}
                className="px-3 py-1.5 rounded-full material-ambient text-xs font-medium text-spatial-secondary"
              >
                {item}
              </span>
            ))}
          </div>
        </section>

        {/* Simple, Focused Auth Card */}
        <div className="lg:col-span-6 w-full max-w-md mx-auto">
          <div className="flex lg:hidden items-center justify-center gap-2.5 mb-5">
            <div className="w-9 h-9 rounded-xl material-crystal flex items-center justify-center text-spatial-accent">
              <svg aria-hidden="true" className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 2L3 7v10l9 5 9-5V7l-9-5z" />
                <path d="M12 22V12" />
                <path d="M21 7l-9 5-9-5" />
              </svg>
            </div>
            <span className="font-semibold text-base tracking-tight text-spatial-ink">
              NTEIS Spatial Workspace
            </span>
          </div>

          <Card
            material="crystal"
            hover
            tilt
            padded={false}
            className="w-full overflow-hidden"
          >
            <div className="p-6 sm:p-8">
              <CardHeader className="space-y-1 pb-5">
                <CardTitle className="text-2xl font-semibold tracking-tight">
                  {tab === "signin"
                    ? "Sign in"
                    : tab === "signup"
                      ? "Create account"
                      : "Reset password"}
                </CardTitle>
                <CardDescription>
                  {tab === "signin"
                    ? isQuickSignInActive
                      ? "Enter any email address to open the NTEIS workspace immediately."
                      : "Enter your credentials to open the NTEIS workspace."
                    : tab === "signup"
                      ? "Register to explore synthetic multi-modal analytics."
                      : "We will email you a secure password recovery link."}
                </CardDescription>
              </CardHeader>

              <CardContent className="space-y-5">
                {tab !== "recover" && (
                  <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-black/[0.04] dark:bg-white/[0.06]">
                    <button
                      type="button"
                      onClick={() => {
                        setTab("signin")
                        setError("")
                        setFieldError(null)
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
                        setFieldError(null)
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
                )}

                {infoNotice && (
                  <div
                    role="status"
                    className="rounded-xl border border-teal-500/30 bg-teal-500/10 px-4 py-3 text-xs text-teal-900 dark:text-teal-200 space-y-2"
                  >
                    <p>{infoNotice}</p>
                    {pendingConfirmEmail && channel === "supabase" && (
                      <button
                        type="button"
                        disabled={resending}
                        onClick={handleResendConfirmation}
                        className="font-semibold underline underline-offset-4 hover:opacity-80 disabled:opacity-50"
                      >
                        {resending ? "Sending..." : "Resend confirmation email"}
                      </button>
                    )}
                  </div>
                )}

                {authUnavailable ? (
                  <div
                    role="note"
                    className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs text-amber-900 dark:text-amber-200 space-y-1"
                  >
                    <p className="font-semibold">Authentication Unconfigured</p>
                    <p>Configure Supabase Auth keys or enable local development mode.</p>
                  </div>
                ) : tab === "recover" ? (
                  <form onSubmit={handleRecoverSubmit} className="space-y-4">
                    <Input
                      label="Account email"
                      type="email"
                      placeholder="name@example.com"
                      autoComplete="email"
                      value={recoverEmail}
                      onChange={(e) => setRecoverEmail(e.target.value)}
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
                      Send reset link
                    </Button>
                    <div className="text-center">
                      <button
                        type="button"
                        onClick={() => {
                          setTab("signin")
                          setError("")
                        }}
                        className="text-xs text-spatial-muted hover:text-spatial-ink underline-offset-4 hover:underline"
                      >
                        Back to sign in
                      </button>
                    </div>
                  </form>
                ) : tab === "signin" && isQuickSignInActive ? (
                  <form onSubmit={(e) => handleQuickEmailSignIn(e)} className="space-y-4">
                    <div
                      role="note"
                      className="rounded-xl border border-teal-500/30 bg-teal-500/10 px-4 py-3 text-xs text-teal-900 dark:text-teal-200"
                    >
                      Quick Email Access is enabled for now — sign in with any valid email address without a password or confirmation link.
                    </div>
                    <Input
                      label="Email"
                      type="email"
                      placeholder="name@example.com"
                      autoComplete="email"
                      aria-invalid={fieldError === "email" ? true : undefined}
                      value={identifier}
                      onChange={(e) => {
                        setIdentifier(e.target.value)
                        if (fieldError === "email") setFieldError(null)
                      }}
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
                      Continue with Email
                    </Button>
                    <div className="pt-1 text-center">
                      <button
                        type="button"
                        onClick={() => {
                          setUsePasswordMode(true)
                          setError("")
                          setFieldError(null)
                        }}
                        className="text-xs text-spatial-muted hover:text-spatial-ink underline-offset-4 hover:underline transition-colors"
                      >
                        Use password / Supabase login instead
                      </button>
                    </div>
                  </form>
                ) : tab === "signin" ? (
                  <form onSubmit={handleSignIn} className="space-y-4">
                    <Input
                      label={channel === "supabase" ? "Email" : "Username or email"}
                      type={channel === "supabase" ? "email" : "text"}
                      placeholder={
                        channel === "supabase"
                          ? "name@example.com"
                          : "Username or email"
                      }
                      autoComplete={channel === "supabase" ? "email" : "username"}
                      value={identifier}
                      onChange={(e) => setIdentifier(e.target.value)}
                      required
                    />
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <label
                          htmlFor="signin-password"
                          className="block text-sm font-medium text-spatial-secondary"
                        >
                          Password
                        </label>
                        {supabaseEnabled && channel === "supabase" && (
                          <button
                            type="button"
                            onClick={() => {
                              setRecoverEmail(identifier.includes("@") ? identifier : "")
                              setTab("recover")
                              setError("")
                            }}
                            className="text-xs text-spatial-muted hover:text-spatial-ink underline-offset-4 hover:underline"
                          >
                            Forgot password?
                          </button>
                        )}
                      </div>
                      <Input
                        id="signin-password"
                        type="password"
                        placeholder="Enter your password"
                        autoComplete="current-password"
                        aria-invalid={error ? true : undefined}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        required
                      />
                    </div>
                    {error && (
                      <div
                        role="alert"
                        className="rounded-xl bg-red-500/10 border border-red-500/25 px-4 py-3 text-sm text-red-700 dark:text-red-300 space-y-2"
                      >
                        <p>{error}</p>
                        {pendingConfirmEmail && channel === "supabase" && (
                          <button
                            type="button"
                            disabled={resending}
                            onClick={handleResendConfirmation}
                            className="block text-xs font-semibold underline underline-offset-4 hover:opacity-80 disabled:opacity-50"
                          >
                            {resending ? "Sending..." : "Resend confirmation email"}
                          </button>
                        )}
                        {!pendingConfirmEmail &&
                          channel === "supabase" &&
                          error.toLowerCase().includes("incorrect") && (
                            <div className="space-y-1.5 pt-0.5">
                              {quickEmailEnabled && identifier.includes("@") && (
                                <button
                                  type="button"
                                  disabled={isLoading}
                                  onClick={() => handleQuickEmailSignIn(undefined, identifier)}
                                  className="block text-xs font-semibold underline underline-offset-4 hover:opacity-80 disabled:opacity-50"
                                >
                                  Sign in directly with {identifier.trim()} (Quick Access)
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  setRecoverEmail(identifier.includes("@") ? identifier : "")
                                  setTab("recover")
                                  setError("")
                                }}
                                className="block text-xs font-semibold underline underline-offset-4 hover:opacity-80"
                              >
                                Forgot password? Send a password reset link instead
                              </button>
                              {identifier.includes("@") && (
                                <button
                                  type="button"
                                  disabled={resending}
                                  onClick={handleResendConfirmation}
                                  className="block text-xs font-semibold underline underline-offset-4 hover:opacity-80 disabled:opacity-50"
                                >
                                  {resending
                                    ? "Sending..."
                                    : "Account not confirmed yet? Resend confirmation email"}
                                </button>
                              )}
                            </div>
                          )}
                      </div>
                    )}
                    <Button type="submit" className="w-full" isLoading={isLoading}>
                      Sign in
                    </Button>
                    {quickEmailEnabled && (
                      <div className="pt-1 text-center">
                        <button
                          type="button"
                          onClick={() => {
                            setUsePasswordMode(false)
                            setError("")
                            setFieldError(null)
                          }}
                          className="text-xs text-spatial-muted hover:text-spatial-ink underline-offset-4 hover:underline transition-colors"
                        >
                          Use quick any-email login instead
                        </button>
                      </div>
                    )}
                  </form>
                ) : (
                  <form onSubmit={handleSignUp} className="space-y-3.5">
                    {quickEmailEnabled && (
                      <div
                        role="note"
                        className="rounded-xl border border-teal-500/30 bg-teal-500/10 px-4 py-2.5 text-xs text-teal-900 dark:text-teal-200 flex items-center justify-between gap-2"
                      >
                        <span>Quick Email Access is active — no account needed right now.</span>
                        <button
                          type="button"
                          onClick={() => {
                            setTab("signin")
                            setUsePasswordMode(false)
                            setError("")
                            setFieldError(null)
                          }}
                          className="font-semibold underline underline-offset-4 shrink-0 hover:opacity-80"
                        >
                          Quick Sign In
                        </button>
                      </div>
                    )}
                    <Input
                      label="Full name (optional)"
                      placeholder="Your name"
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
                      label="Email"
                      type="email"
                      placeholder="name@example.com"
                      autoComplete="email"
                      value={signupEmail}
                      onChange={(e) => setSignupEmail(e.target.value)}
                      required
                    />
                    <Input
                      label="Password"
                      type="password"
                      placeholder="Minimum 12 characters"
                      helperText="Include lowercase, uppercase, and a number."
                      autoComplete="new-password"
                      aria-invalid={fieldError === "password" ? true : undefined}
                      value={signupPassword}
                      onChange={(e) => {
                        setSignupPassword(e.target.value)
                        if (fieldError === "password") setFieldError(null)
                      }}
                      required
                    />
                    <Input
                      label="Confirm password"
                      type="password"
                      placeholder="Re-enter password"
                      autoComplete="new-password"
                      aria-invalid={fieldError === "confirm" ? true : undefined}
                      value={confirmPassword}
                      onChange={(e) => {
                        setConfirmPassword(e.target.value)
                        if (fieldError === "confirm") setFieldError(null)
                      }}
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
                      Create account
                    </Button>
                  </form>
                )}

                {canSwitchProviders && (!isQuickSignInActive || tab === "signup") && (
                  <div className="pt-1 text-center">
                    <button
                      type="button"
                      onClick={() => {
                        setChannel((prev) => (prev === "supabase" ? "local" : "supabase"))
                        setError("")
                      }}
                      className="text-xs text-spatial-muted hover:text-spatial-ink underline-offset-4 hover:underline transition-colors"
                    >
                      {channel === "supabase"
                        ? "Switch to local dev database"
                        : "Switch to cloud Supabase auth"}
                    </button>
                  </div>
                )}
              </CardContent>
            </div>

            <CardFooter className="justify-center border-t border-black/5 dark:border-white/10 bg-black/[0.02] dark:bg-white/[0.02] px-6 py-3.5">
              <p className="text-[11px] text-spatial-muted text-center">
                Prototype v0.2 · Synthetic data only · Not a Government of India system
              </p>
            </CardFooter>
          </Card>
        </div>
      </div>
    </main>
  )
}
