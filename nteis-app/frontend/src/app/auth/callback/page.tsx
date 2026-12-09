"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { useAuth } from "@/contexts/auth-context"
import { useExperience } from "@/contexts/experience-context"
import {
  getMe,
  resendConfirmation,
  updatePassword,
  verifyEmailOtp,
} from "@/lib/api"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"

type CallbackResolution =
  | {
      kind: "authenticated"
      token: string
      user: { username: string; role: string }
      isRecovery: boolean
      toastMessage: string
    }
  | {
      kind: "error"
      message: string
    }

const callbackResolutionCache = new Map<string, Promise<CallbackResolution>>()

async function resolveAuthCallbackOnce(
  rawSearch: string,
  rawHashWithPrefix: string,
): Promise<CallbackResolution> {
  const searchParams = new URLSearchParams(rawSearch)
  const rawHash = rawHashWithPrefix.startsWith("#")
    ? rawHashWithPrefix.slice(1)
    : rawHashWithPrefix
  const hashParams = new URLSearchParams(rawHash)

  const errorDesc =
    hashParams.get("error_description") ||
    searchParams.get("error_description") ||
    hashParams.get("error") ||
    searchParams.get("error")

  if (errorDesc) {
    const decoded = errorDesc.replace(/\+/g, " ")
    const expired =
      decoded.toLowerCase().includes("expired") ||
      decoded.toLowerCase().includes("invalid")
    return {
      kind: "error",
      message: expired
        ? "This link expired, was replaced by a newer email, or was pre-scanned by your inbox. Try signing in directly or request a fresh confirmation email."
        : decoded,
    }
  }

  const tokenHash = searchParams.get("token_hash")
  const pkceCode = searchParams.get("code")
  const queryType = (
    searchParams.get("type") ||
    hashParams.get("type") ||
    "signup"
  ).toLowerCase()
  const hashToken = hashParams.get("access_token")

  try {
    if (tokenHash) {
      const verified = await verifyEmailOtp({
        token_hash: tokenHash,
        type: queryType,
      })
      localStorage.setItem("nteis_token", verified.access_token)
      const userInfo = {
        username: verified.user?.username || "user",
        role: verified.user?.role || "viewer",
      }
      return {
        kind: "authenticated",
        token: verified.access_token,
        user: userInfo,
        isRecovery: queryType === "recovery",
        toastMessage: `Signed in as ${userInfo.username}.`,
      }
    }

    if (hashToken) {
      localStorage.setItem("nteis_token", hashToken)
      const me = await getMe()
      const userInfo = { username: me.username, role: me.role }
      return {
        kind: "authenticated",
        token: hashToken,
        user: userInfo,
        isRecovery: queryType === "recovery",
        toastMessage: `Signed in as ${me.username}.`,
      }
    }

    if (pkceCode) {
      return {
        kind: "error",
        message:
          "Verification link completed with PKCE code; click Back to sign in with your email and password.",
      }
    }

    return {
      kind: "error",
      message: "No active verification token was found in this link.",
    }
  } catch (err: unknown) {
    localStorage.removeItem("nteis_token")
    const detail =
      (err as { response?: { data?: { detail?: string } } })?.response?.data
        ?.detail || "This verification link may have expired or already been used."
    return { kind: "error", message: detail }
  }
}

export default function AuthCallbackPage() {
  const router = useRouter()
  const { login: setAuth } = useAuth()
  const { notify } = useExperience()

  const [status, setStatus] = useState<"verifying" | "recovery" | "error">("verifying")
  const [message, setMessage] = useState("Verifying your confirmation link...")
  const [resendEmail, setResendEmail] = useState("")
  const [resendInfo, setResendInfo] = useState("")
  const [newPassword, setNewPassword] = useState("")
  const [confirmPassword, setConfirmPassword] = useState("")
  const [formError, setFormError] = useState("")
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    let active = true
    const rawSearch = window.location.search || ""
    const rawHash = window.location.hash || ""
    const cacheKey = `${rawSearch}|${rawHash}`

    // Strip sensitive tokens from browser address bar immediately while preserving
    // the deduplicated resolution promise across React StrictMode double-mounts.
    if (rawHash) {
      window.history.replaceState(
        {},
        document.title,
        window.location.pathname + rawSearch,
      )
    }

    let pending = callbackResolutionCache.get(cacheKey)
    if (!pending) {
      pending = resolveAuthCallbackOnce(rawSearch, rawHash)
      callbackResolutionCache.set(cacheKey, pending)
    }

    pending.then((result) => {
      if (!active) return
      if (result.kind === "error") {
        setStatus("error")
        setMessage(result.message)
        return
      }
      setAuth(result.token, result.user)
      if (result.isRecovery) {
        setStatus("recovery")
        setMessage("Reset link verified. Choose a new password.")
        return
      }
      notify({
        tone: "success",
        title: "Email confirmed",
        message: result.toastMessage,
      })
      router.replace("/dashboard")
    })

    return () => {
      active = false
    }
  }, [notify, router, setAuth])

  const handlePasswordUpdate = async (e: React.FormEvent) => {
    e.preventDefault()
    setFormError("")
    if (newPassword !== confirmPassword) {
      setFormError("Passwords do not match.")
      return
    }
    const strongPw =
      newPassword.length >= 12 &&
      /[a-z]/.test(newPassword) &&
      /[A-Z]/.test(newPassword) &&
      /[0-9]/.test(newPassword)
    if (!strongPw) {
      setFormError("Use at least 12 characters with uppercase, lowercase, and a number.")
      return
    }
    setSubmitting(true)
    try {
      await updatePassword(newPassword)
      notify({
        tone: "success",
        title: "Password updated",
        message: "You are now signed in to NTEIS.",
      })
      router.replace("/dashboard")
    } catch (err: unknown) {
      const detail =
        (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail ||
        "Could not update password."
      setFormError(detail)
    } finally {
      setSubmitting(false)
    }
  }

  const handleResend = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!resendEmail.trim()) return
    setSubmitting(true)
    setResendInfo("")
    try {
      const res = await resendConfirmation({
        email: resendEmail.trim(),
        redirect_to: `${window.location.origin}/auth/callback`,
      })
      setResendInfo(res.message)
    } catch (err: unknown) {
      const detail =
        (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail ||
        "Could not resend email right now."
      setResendInfo(detail)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <main className="min-h-screen flex items-center justify-center p-4 sm:p-6">
      <Card material="crystal" hover tilt className="w-full max-w-md">
        <CardHeader className="space-y-1 pb-4">
          <CardTitle className="text-xl font-semibold">
            {status === "verifying"
              ? "Confirming account"
              : status === "recovery"
                ? "Set new password"
                : "Verification issue"}
          </CardTitle>
          <CardDescription>{message}</CardDescription>
        </CardHeader>

        <CardContent className="space-y-4">
          {status === "verifying" && (
            <div className="flex items-center gap-3 py-4 text-sm text-spatial-secondary">
              <span className="h-4 w-4 rounded-full border-2 border-spatial-accent border-t-transparent animate-spin" />
              <span>Checking your Supabase Auth token...</span>
            </div>
          )}

          {status === "recovery" && (
            <form onSubmit={handlePasswordUpdate} className="space-y-4">
              <Input
                label="New password"
                type="password"
                placeholder="Minimum 12 characters"
                helperText="Include uppercase, lowercase, and a number."
                autoComplete="new-password"
                aria-invalid={formError ? true : undefined}
                value={newPassword}
                onChange={(e) => {
                  setNewPassword(e.target.value)
                  if (formError) setFormError("")
                }}
                required
              />
              <Input
                label="Confirm new password"
                type="password"
                placeholder="Re-enter password"
                autoComplete="new-password"
                aria-invalid={formError ? true : undefined}
                value={confirmPassword}
                onChange={(e) => {
                  setConfirmPassword(e.target.value)
                  if (formError) setFormError("")
                }}
                required
              />
              {formError && (
                <div
                  role="alert"
                  className="rounded-xl bg-red-500/10 border border-red-500/25 px-4 py-3 text-sm text-red-700 dark:text-red-300"
                >
                  {formError}
                </div>
              )}
              <Button type="submit" className="w-full" isLoading={submitting}>
                Save new password
              </Button>
            </form>
          )}

          {status === "error" && (
            <div className="space-y-4">
              <form onSubmit={handleResend} className="space-y-3">
                <Input
                  label="Need a fresh confirmation link?"
                  type="email"
                  placeholder="name@example.com"
                  value={resendEmail}
                  onChange={(e) => setResendEmail(e.target.value)}
                  required
                />
                {resendInfo && (
                  <p className="text-xs text-teal-800 dark:text-teal-200">{resendInfo}</p>
                )}
                <Button type="submit" variant="outline" className="w-full" isLoading={submitting}>
                  Resend confirmation email
                </Button>
              </form>
              <Button
                type="button"
                className="w-full"
                onClick={() => router.replace("/login")}
              >
                Back to sign in
              </Button>
            </div>
          )}
        </CardContent>
      </Card>
    </main>
  )
}
