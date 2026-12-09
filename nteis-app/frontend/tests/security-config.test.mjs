import assert from "node:assert/strict"
import fs from "node:fs"
import { createRequire } from "node:module"
import path from "node:path"
import test from "node:test"
import { fileURLToPath } from "node:url"

const require = createRequire(import.meta.url)
const frontendRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")

test("vercel.json enforces security headers and MapLibre-compatible CSP", () => {
  const vercel = JSON.parse(
    fs.readFileSync(path.join(frontendRoot, "vercel.json"), "utf8"),
  )
  assert.equal(vercel.framework, "nextjs")

  const globalHeaders = Object.fromEntries(
    vercel.headers[0].headers.map((h) => [h.key, h.value]),
  )
  assert.equal(globalHeaders["X-Content-Type-Options"], "nosniff")
  assert.equal(globalHeaders["X-Frame-Options"], "DENY")
  assert.equal(globalHeaders["X-DNS-Prefetch-Control"], "off")

  const csp = globalHeaders["Content-Security-Policy"]
  assert.ok(csp, "Content-Security-Policy must be defined")
  assert.match(csp, /object-src 'none'/)
  assert.match(csp, /frame-ancestors 'none'/)
  assert.match(csp, /worker-src 'self' blob:/)
  assert.match(csp, /basemaps\.cartocdn\.com/)
})

test("next.config.js disables X-Powered-By and proxies /api/v1/* safely", async () => {
  const nextConfig = require(path.join(frontendRoot, "next.config.js"))
  assert.equal(nextConfig.poweredByHeader, false)
  assert.equal(nextConfig.output, "standalone")
  const prevVercel = process.env.VERCEL
  const prevBackend = process.env.BACKEND_INTERNAL_URL
  delete process.env.VERCEL
  delete process.env.BACKEND_INTERNAL_URL
  try {
    const localRewrites = await nextConfig.rewrites()
    assert.ok(
      localRewrites.some(
        (r) => r.source === "/api/v1/:path*" && r.destination.endsWith("/api/v1/:path*"),
      ),
    )

    process.env.VERCEL = "1"
    const vercelFallbackRewrites = await nextConfig.rewrites()
    assert.deepEqual(vercelFallbackRewrites, [])
  } finally {
    if (prevVercel === undefined) delete process.env.VERCEL
    else process.env.VERCEL = prevVercel
    if (prevBackend === undefined) delete process.env.BACKEND_INTERNAL_URL
    else process.env.BACKEND_INTERNAL_URL = prevBackend
  }
})

test("frontend sources never leak server-only secret names or use imperative window.location nav", () => {
  const srcDir = path.join(frontendRoot, "src")
  const forbidden = [
    "SUPABASE_SECRET_KEY",
    "SUPABASE_SERVICE_ROLE",
    "MONGODB_URI",
    "admin_dev_change_me",
    "analyst_dev_change_me",
  ]

  function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) {
        walk(full)
      } else if (/\.(ts|tsx|js|jsx)$/.test(entry.name)) {
        const content = fs.readFileSync(full, "utf8")
        for (const token of forbidden) {
          assert.equal(content.includes(token), false, `${token} found in ${full}`)
        }
        assert.equal(
          /window\.location\.(href|assign)\s*=/.test(content),
          false,
          `Imperative window.location assignment found in ${full}`,
        )
      }
    }
  }

  walk(srcDir)
})

test("auth callback page and serverless verification/recovery routes are wired safely", () => {
  const callbackPage = path.join(frontendRoot, "src", "app", "auth", "callback", "page.tsx")
  assert.equal(fs.existsSync(callbackPage), true, "Missing /auth/callback page")

  const routeSource = fs.readFileSync(
    path.join(frontendRoot, "src", "app", "api", "v1", "[...path]", "route.ts"),
    "utf8",
  )
  for (const endpoint of [
    "/auth/resend",
    "/auth/recover",
    "/auth/verify",
    "/auth/update-password",
    "/auth/refresh",
    "/auth/logout",
    "/audit/logs",
    "/audit/my-logs",
  ]) {
    assert.equal(routeSource.includes(endpoint), true, `Missing serverless endpoint ${endpoint}`)
  }
  assert.equal(routeSource.includes("resolveSafeCallbackUrl"), true)
  assert.equal(routeSource.includes("recordAuditEvent"), true)
  assert.equal(routeSource.includes("resolveUserProfile"), true)
})
