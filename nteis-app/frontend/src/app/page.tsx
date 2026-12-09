"use client"

import { useEffect } from "react"
import { useRouter } from "next/navigation"
import { useAuth } from "@/contexts/auth-context"

export default function RootPage() {
  const { isAuthenticated, isHydrated } = useAuth()
  const router = useRouter()

  useEffect(() => {
    if (!isHydrated) return

    // Preserve Supabase email verification / recovery parameters if redirected to `/`
    const rawHash = window.location.hash || ""
    const rawSearch = window.location.search || ""
    const hasAuthRedirect =
      rawHash.includes("access_token=") ||
      rawHash.includes("error=") ||
      rawHash.includes("error_description=") ||
      rawSearch.includes("token_hash=") ||
      rawSearch.includes("code=") ||
      rawSearch.includes("error=") ||
      rawSearch.includes("error_description=")

    if (hasAuthRedirect) {
      router.replace(`/auth/callback${rawSearch}${rawHash}`)
      return
    }

    if (isAuthenticated) {
      router.replace("/dashboard")
    } else {
      router.replace("/login")
    }
  }, [isAuthenticated, isHydrated, router])

  return (
    <main className="min-h-screen flex items-center justify-center p-6">
      <div className="rounded-2xl material-frosted px-6 py-4 text-sm text-spatial-secondary">
        Initializing NTEIS spatial workspace…
      </div>
    </main>
  )
}
