"use client"

export default function GlobalError({
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  return (
    <html lang="en">
      <body className="min-h-screen flex items-center justify-center bg-[#f3f6f5] text-[#0f1419] dark:bg-[#070c13] dark:text-[#f1f5f9] p-6 font-sans antialiased">
        <div className="max-w-md w-full rounded-2xl bg-white/85 dark:bg-[#1b212b]/90 backdrop-blur-xl p-8 shadow-2xl border border-black/10 dark:border-white/15 text-center space-y-4">
          <p className="text-xs font-mono uppercase tracking-wider text-teal-700 dark:text-teal-400">
            NTEIS Spatial Recovery
          </p>
          <h1 className="text-xl font-semibold tracking-tight">
            Workspace Error Detected
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            A critical rendering error occurred. Reload to reinitialize the NTEIS spatial workspace.
          </p>
          <button
            type="button"
            onClick={reset}
            className="inline-flex items-center justify-center min-h-[44px] px-5 rounded-xl bg-[#0f766e] hover:bg-[#0d5e58] dark:bg-[#14b8a6] dark:text-[#081214] text-white text-sm font-medium transition-colors"
          >
            Reload Workspace
          </button>
        </div>
      </body>
    </html>
  )
}
