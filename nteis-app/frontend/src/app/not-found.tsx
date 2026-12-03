import Link from "next/link"
import { Card } from "@/components/ui/card"

export default function NotFoundPage() {
  return (
    <main className="min-h-screen flex items-center justify-center p-6">
      <Card material="crystal" className="max-w-md w-full text-center space-y-4">
        <p className="text-xs font-mono uppercase tracking-wider text-spatial-muted">
          404 · Route Not Found
        </p>
        <h1 className="text-2xl font-semibold text-spatial-ink">
          Page Unavailable
        </h1>
        <p className="text-sm text-spatial-secondary">
          The requested NTEIS spatial route does not exist.
        </p>
        <div className="pt-2">
          <Link
            href="/dashboard"
            className="inline-flex items-center justify-center min-h-[44px] px-5 rounded-xl bg-[#0F766E] text-white text-sm font-medium"
          >
            Go to Dashboard
          </Link>
        </div>
      </Card>
    </main>
  )
}
