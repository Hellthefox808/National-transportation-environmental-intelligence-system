"use client"

export default function GlobalError({
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  return (
    <html lang="en">
      <body className="min-h-screen flex items-center justify-center bg-[#f4f4f1] text-[#121519] p-6">
        <div className="max-w-md w-full rounded-2xl bg-white p-8 shadow-lg border border-black/10 text-center space-y-4">
          <h1 className="text-xl font-semibold">NTEIS Application Error</h1>
          <p className="text-sm text-slate-600">
            A critical application error occurred. Reload to reinitialize the workspace.
          </p>
          <button
            type="button"
            onClick={reset}
            className="min-h-[44px] px-5 rounded-xl bg-[#0f766e] text-white text-sm font-medium"
          >
            Reload Workspace
          </button>
        </div>
      </body>
    </html>
  )
}
