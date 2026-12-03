"use client"

import { useEffect } from "react"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"

export default function ErrorBoundary({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  useEffect(() => {
    console.error("NTEIS route error:", error)
  }, [error])

  return (
    <main className="min-h-screen flex items-center justify-center p-6">
      <Card material="crystal" className="max-w-md w-full text-center space-y-4">
        <h1 className="text-xl font-semibold text-spatial-ink">
          Workspace Recovery Needed
        </h1>
        <p className="text-sm text-spatial-secondary">
          An unexpected rendering error occurred. Your session and synthetic prototype data remain intact.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <Button onClick={reset}>Retry View</Button>
          <Link
            href="/dashboard"
            className="inline-flex items-center justify-center min-h-[44px] px-4 rounded-xl material-ambient text-sm font-medium text-spatial-ink"
          >
            Return to Dashboard
          </Link>
        </div>
      </Card>
    </main>
  )
}
