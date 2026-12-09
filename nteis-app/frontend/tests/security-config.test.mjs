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

test("next.config.js disables X-Powered-By and routes /api/v1/* safely", async () => {
  const nextConfig = require(path.join(frontendRoot, "next.config.js"))
  assert.equal(nextConfig.poweredByHeader, false)
  assert.equal(nextConfig.output, "standalone")
  const prevVercel = process.env.VERCEL
  const prevBackend = process.env.BACKEND_INTERNAL_URL
  const prevOrigin = process.env.BACKEND_API_ORIGIN
  delete process.env.VERCEL
  delete process.env.BACKEND_INTERNAL_URL
  delete process.env.BACKEND_API_ORIGIN
  try {
    // Default local & Vercel setups delegate /api/v1/* to App Router handler (proxy + Supabase fallback)
    const defaultRewrites = await nextConfig.rewrites()
    assert.deepEqual(defaultRewrites, [])

    process.env.BACKEND_INTERNAL_URL = "http://localhost:8000"
    const internalRewrites = await nextConfig.rewrites()
    assert.deepEqual(internalRewrites, [])

    process.env.BACKEND_API_ORIGIN = "https://api.example.test/"
    const explicitOriginRewrites = await nextConfig.rewrites()
    assert.ok(
      explicitOriginRewrites.some(
        (r) =>
          r.source === "/api/v1/:path*" &&
          r.destination === "https://api.example.test/api/v1/:path*",
      ),
    )

    delete process.env.BACKEND_API_ORIGIN
    process.env.VERCEL = "1"
    const vercelFallbackRewrites = await nextConfig.rewrites()
    assert.deepEqual(vercelFallbackRewrites, [])
  } finally {
    if (prevVercel === undefined) delete process.env.VERCEL
    else process.env.VERCEL = prevVercel
    if (prevBackend === undefined) delete process.env.BACKEND_INTERNAL_URL
    else process.env.BACKEND_INTERNAL_URL = prevBackend
    if (prevOrigin === undefined) delete process.env.BACKEND_API_ORIGIN
    else process.env.BACKEND_API_ORIGIN = prevOrigin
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
    "/auth/quick-email",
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
  assert.equal(routeSource.includes("tryProxyToBackend"), true)
  assert.equal(routeSource.includes("verifyQuickEmailJwt"), true)
})

test("serverless quick-email JWT signs, verifies, separates access/refresh, and honors disable flag", () => {
  const ts = require("typescript")
  const vm = require("node:vm")
  const authPath = path.join(frontendRoot, "src", "lib", "serverless", "auth.ts")
  const transpiled = ts.transpileModule(fs.readFileSync(authPath, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText

  const mod = { exports: {} }
  vm.runInNewContext(transpiled, {
    require,
    module: mod,
    exports: mod.exports,
    process,
    Buffer,
    TextEncoder,
    TextDecoder,
    fetch,
    Headers,
    Date,
    Math,
    Number,
    String,
    Array,
    Set,
    Map,
    Error,
    JSON,
  })

  const {
    isQuickEmailLoginEnabled,
    signQuickEmailJwt,
    verifyQuickEmailJwt,
  } = mod.exports

  const prevFlag = process.env.QUICK_EMAIL_LOGIN
  delete process.env.QUICK_EMAIL_LOGIN
  try {
    assert.equal(isQuickEmailLoginEnabled(), true)
    const accessTok = signQuickEmailJwt("Anyone@Example.COM", "access")
    const refreshTok = signQuickEmailJwt("Anyone@Example.COM", "refresh")

    const verified = verifyQuickEmailJwt(accessTok, "quick_email")
    assert.ok(verified)
    assert.equal(verified.username, "anyone@example.com")
    assert.equal(verified.role, "analyst")
    assert.equal(verified.provider, "quick_email")

    // Token-type separation & tamper protection
    assert.equal(verifyQuickEmailJwt(refreshTok, "quick_email"), null)
    assert.ok(verifyQuickEmailJwt(refreshTok, "quick_refresh"))
    assert.equal(verifyQuickEmailJwt(`${accessTok}tamper`, "quick_email"), null)

    process.env.QUICK_EMAIL_LOGIN = "false"
    assert.equal(isQuickEmailLoginEnabled(), false)
    assert.equal(verifyQuickEmailJwt(accessTok, "quick_email"), null)
  } finally {
    if (prevFlag === undefined) delete process.env.QUICK_EMAIL_LOGIN
    else process.env.QUICK_EMAIL_LOGIN = prevFlag
  }
})

test("serverless showcase baseline builds deterministic multi-modal records and alerts", () => {
  const ts = require("typescript")
  const vm = require("node:vm")
  const domainPath = path.join(frontendRoot, "src", "lib", "serverless", "domain.ts")
  const indiaStatesJson = JSON.parse(
    fs.readFileSync(path.join(frontendRoot, "src", "data", "india_states.json"), "utf8"),
  )
  const transpiled = ts.transpileModule(fs.readFileSync(domainPath, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText

  const mod = { exports: {} }
  vm.runInNewContext(transpiled, {
    require: (id) => (id === "@/data/india_states.json" ? indiaStatesJson : require(id)),
    module: mod,
    exports: mod.exports,
    process,
    Buffer,
    Date,
    Math,
    Number,
    String,
    Array,
    Set,
    Map,
    Error,
    JSON,
  })

  const {
    buildQuickShowcaseRecords,
    buildQuickShowcaseAlerts,
    buildQuickShowcaseAuditLogs,
    DEMO_STATA_FILENAME,
    getDemoStataInfo,
    getDemoStataPreview,
    summarizeRecords,
  } = mod.exports

  const records = buildQuickShowcaseRecords("00000000-0000-4000-8000-000000000099", "demo@example.com")
  assert.equal(records.length, 12)
  assert.equal(new Set(records.map((r) => r.transport_mode)).size, 3)
  assert.equal(records.every((r) => r.provenance_class === "ESTIMATED"), true)

  const summary = summarizeRecords(records)
  assert.equal(summary.total_records, 12)
  assert.equal(summary.by_mode.length, 3)

  const alerts = buildQuickShowcaseAlerts("demo@example.com")
  assert.equal(alerts.length, 2)

  const audits = buildQuickShowcaseAuditLogs("00000000-0000-4000-8000-000000000099", "demo@example.com")
  assert.equal(audits.length, 2)

  assert.equal(DEMO_STATA_FILENAME, "nteis_synthetic_transport_2026.dta")
  const stataInfo = getDemoStataInfo()
  assert.equal(stataInfo.variable_count, 8)
  const stataPrev = getDemoStataPreview(4)
  assert.equal(stataPrev.row_count, 4)
})
