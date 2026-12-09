import { randomUUID } from "node:crypto"
import { NextRequest, NextResponse } from "next/server"
import {
  deterministicQuickUserId,
  getSupabaseConfig,
  isQuickEmailLoginEnabled,
  querySupabaseRest,
  recordAuditEvent,
  redactSensitiveText,
  resolveUserProfile,
  signQuickEmailJwt,
  VerifiedUser,
  verifyQuickEmailJwt,
  verifySupabaseJwt,
} from "@/lib/serverless/auth"
import {
  ALERT_BOUNDARY_NOTICE,
  ALLOWED_SYNTHETIC_DATASETS,
  buildQuickShowcaseAlerts,
  buildQuickShowcaseAuditLogs,
  buildQuickShowcaseRecords,
  calculateEmission,
  calculateEvGrid,
  DEFAULT_ALERT_RULES,
  DEMO_STATA_FILENAME,
  EMISSION_BOUNDARY_NOTICE,
  getDemoStataInfo,
  getDemoStataPreview,
  getIndiaNetworkGeojson,
  getIndiaStateDetail,
  getIndiaStatesGeojson,
  INDICATOR_REGISTRY,
  listFallbackFactors,
  METHODOLOGY_VERSION,
  REPORT_LIMITATIONS,
  summarizeRecords,
  TRANSPORT_HUBS,
} from "@/lib/serverless/domain"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/
const MAX_QUICK_USERS = 100
const MAX_QUICK_ITEMS_PER_USER = 100
const quickRecordsByUser = new Map<string, Array<Record<string, unknown>>>()
const quickAlertsByUser = new Map<string, Array<Record<string, unknown>>>()
const quickAuditByUser = new Map<string, Array<Record<string, unknown>>>()

function appendQuickEntry(
  store: Map<string, Array<Record<string, unknown>>>,
  userId: string,
  entry: Record<string, unknown>,
): void {
  if (!store.has(userId) && store.size >= MAX_QUICK_USERS) {
    const oldest = store.keys().next().value
    if (oldest) store.delete(oldest)
  }
  const current = store.get(userId) || []
  store.set(userId, [entry, ...current].slice(0, MAX_QUICK_ITEMS_PER_USER))
}

function resolveSafeCallbackUrl(req: NextRequest, candidate?: unknown): string {
  const proto = (req.headers.get("x-forwarded-proto") || req.nextUrl.protocol.replace(":", "") || "https").trim()
  const host = (req.headers.get("x-forwarded-host") || req.headers.get("host") || req.nextUrl.host).trim()
  const reqOrigin = host ? `${proto}://${host}`.replace(/\/+$/, "") : req.nextUrl.origin
  const raw = typeof candidate === "string" ? candidate.trim() : ""
  if (!raw) return `${reqOrigin}/auth/callback`
  try {
    const parsed = new URL(raw)
    const h = parsed.hostname.toLowerCase()
    if (
      (parsed.protocol === "https:" || parsed.protocol === "http:") &&
      (parsed.origin === reqOrigin || h.endsWith(".vercel.app") || h === "localhost" || h === "127.0.0.1")
    ) {
      return parsed.toString()
    }
  } catch {
    // Fallback to safe request origin callback
  }
  return `${reqOrigin}/auth/callback`
}

const REFRESH_COOKIE_NAME = "nteis_refresh"

function isSecureRequest(req: NextRequest): boolean {
  const proto = (req.headers.get("x-forwarded-proto") || req.nextUrl.protocol || "").toLowerCase()
  return proto.includes("https")
}

function setRefreshCookie(res: NextResponse, req: NextRequest, refreshToken?: unknown): void {
  if (typeof refreshToken !== "string" || !refreshToken.trim()) return
  res.cookies.set(REFRESH_COOKIE_NAME, refreshToken.trim(), {
    httpOnly: true,
    sameSite: "lax",
    secure: isSecureRequest(req),
    path: "/api/v1/auth",
    maxAge: 60 * 60 * 24 * 7,
  })
}

function clearRefreshCookie(res: NextResponse, req: NextRequest): void {
  res.cookies.set(REFRESH_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: isSecureRequest(req),
    path: "/api/v1/auth",
    maxAge: 0,
  })
}

function emitRequestLog(
  correlationId: string,
  method: string,
  pathname: string,
  status: number,
  startedAt: number,
  actorSub?: string,
  note?: string,
): void {
  const latencyMs = Math.round((performance.now() - startedAt) * 100) / 100
  const payload = JSON.stringify({
    event: status === 401 || status === 403 || status === 429 ? "security_boundary" : "http_request",
    correlation_id: correlationId,
    method,
    path: pathname,
    status_code: status,
    latency_ms: latencyMs,
    ...(actorSub ? { actor_sub: actorSub } : {}),
    ...(note ? { note: redactSensitiveText(note).slice(0, 180) } : {}),
  })
  if (status >= 500) {
    console.error(payload)
  } else if (status === 401 || status === 403 || status === 429) {
    console.warn(payload)
  } else {
    console.info(payload)
  }
}

function withHeaders(
  res: NextResponse,
  correlationId: string,
  pathname: string,
): NextResponse {
  res.headers.set("X-Correlation-ID", correlationId)
  res.headers.set("X-Content-Type-Options", "nosniff")
  res.headers.set("X-Frame-Options", "DENY")
  res.headers.set("Referrer-Policy", "strict-origin-when-cross-origin")
  if (pathname.startsWith("/api/v1/auth")) {
    res.headers.set("Cache-Control", "no-store")
  }
  return res
}

function jsonResp(
  body: unknown,
  status: number,
  correlationId: string,
  pathname: string,
): NextResponse {
  return withHeaders(
    NextResponse.json(body, { status }),
    correlationId,
    pathname,
  )
}

function extractBearer(req: NextRequest): string | null {
  const auth = req.headers.get("authorization") || ""
  if (!auth.toLowerCase().startsWith("bearer ")) return null
  return auth.slice(7).trim() || null
}

async function requireAuth(
  req: NextRequest,
): Promise<{ user: VerifiedUser; token: string } | null> {
  const token = extractBearer(req)
  if (!token) return null
  const verified = await verifySupabaseJwt(token)
  if (verified) {
    const user = await resolveUserProfile(verified, token)
    if (!user) return null
    return { user, token }
  }
  const quickUser = verifyQuickEmailJwt(token, "quick_email")
  if (quickUser) {
    return { user: quickUser, token }
  }
  return null
}

function hasRole(user: VerifiedUser, required: "analyst" | "auditor"): boolean {
  return user.role === required || user.role === "administrator"
}

function csvCell(v: unknown): string {
  const s = String(v ?? "")
  const safe =
    s.startsWith("=") || s.startsWith("+") || s.startsWith("-") || s.startsWith("@")
      ? `'${s}`
      : s
  if (safe.includes(",") || safe.includes('"') || safe.includes("\n")) {
    return `"${safe.replaceAll('"', '""')}"`
  }
  return safe
}

async function fetchUserRecords(
  user: VerifiedUser,
  token: string,
  mode?: string | null,
  pollutant?: string | null,
  reportingPeriod?: string | null,
  limit = 100,
  offset = 0,
): Promise<Array<Record<string, unknown>>> {
  if (user.provider === "quick_email") {
    const custom = quickRecordsByUser.get(user.sub) || []
    const baseline = buildQuickShowcaseRecords(user.sub, user.username)
    const all = [...custom, ...baseline]
    const m = mode?.trim().toLowerCase()
    const p = pollutant?.trim().toLowerCase()
    const rp = reportingPeriod?.trim()
    return all
      .filter((r) => (!m || String(r.transport_mode || "").toLowerCase() === m))
      .filter((r) => (!p || String(r.pollutant || "").toLowerCase() === p))
      .filter((r) => (!rp || String(r.reporting_period || "") === rp))
      .slice(offset, offset + limit)
  }
  const params = new URLSearchParams({
    select:
      "id,owner_user_id,transport_mode,vehicle_category,fuel_category,distance_km,fuel_consumed_l,pollutant,emission_value,emission_unit,provenance_class,methodology_version,emission_factor_id,emission_factor_version,reporting_period,calculation_timestamp,source_dataset,quality_validation_status,notes",
    order: "created_at.desc",
    limit: String(limit),
    offset: String(offset),
  })
  if (mode) params.set("transport_mode", `eq.${mode.trim().toLowerCase()}`)
  if (pollutant) params.set("pollutant", `ilike.${pollutant.trim()}`)
  if (reportingPeriod) params.set("reporting_period", `eq.${reportingPeriod.trim()}`)

  const resp = await querySupabaseRest(`emission_records?${params.toString()}`, token)
  if (!resp || !resp.ok) return []
  const data = (await resp.json()) as unknown
  return Array.isArray(data) ? (data as Array<Record<string, unknown>>) : []
}

async function probeSupabaseAuthHealth(): Promise<string> {
  const cfg = getSupabaseConfig()
  if (!cfg.configured) return "unconfigured"
  try {
    const resp = await fetch(`${cfg.url}/auth/v1/health`, {
      headers: { apikey: cfg.publishableKey },
      cache: "no-store",
    })
    return resp.ok ? "healthy" : "degraded"
  } catch {
    return "unreachable"
  }
}

const BACKEND_OFFLINE_COOLDOWN_MS = 10_000
let backendOfflineUntil = 0

function resolveBackendProxyOrigin(req: NextRequest): string | null {
  const raw = (process.env.BACKEND_INTERNAL_URL || process.env.BACKEND_API_ORIGIN || "").trim()
  if (!raw) return null
  try {
    const parsed = new URL(raw)
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null
    const reqHost = (req.headers.get("host") || req.nextUrl.host || "").trim().toLowerCase()
    // Guard against accidental self-proxy loops
    if (reqHost && parsed.host.toLowerCase() === reqHost) return null
    if (req.headers.get("x-nteis-proxied") === "1") return null
    return `${parsed.protocol}//${parsed.host}${parsed.pathname.replace(/\/+$/, "")}`
  } catch {
    return null
  }
}

async function tryProxyToBackend(
  req: NextRequest,
  subPath: string,
  fullPath: string,
  method: string,
  cid: string,
): Promise<NextResponse | null> {
  const origin = resolveBackendProxyOrigin(req)
  if (!origin) return null

  const bypassCooldown = subPath === "/health" || subPath === "/health/ready"
  if (!bypassCooldown && Date.now() < backendOfflineUntil) {
    return null
  }

  const targetUrl = `${origin}/api/v1${subPath}${req.nextUrl.search}`
  const forwardHeaders = new Headers()
  for (const name of [
    "authorization",
    "content-type",
    "accept",
    "cookie",
    "origin",
    "user-agent",
    "x-forwarded-for",
    "x-forwarded-proto",
    "x-forwarded-host",
  ]) {
    const val = req.headers.get(name)
    if (val) forwardHeaders.set(name, val)
  }
  forwardHeaders.set("x-correlation-id", cid)
  forwardHeaders.set("x-nteis-proxied", "1")

  const timeoutMs =
    origin.includes("localhost") || origin.includes("127.0.0.1") ? 1800 : 10_000

  let bodyBuf: ArrayBuffer | undefined
  if (method !== "GET" && method !== "HEAD" && method !== "OPTIONS") {
    try {
      bodyBuf = await req.clone().arrayBuffer()
    } catch {
      bodyBuf = undefined
    }
  }

  try {
    const upstream = await fetch(targetUrl, {
      method,
      headers: forwardHeaders,
      body: bodyBuf && bodyBuf.byteLength > 0 ? bodyBuf : undefined,
      redirect: "manual",
      cache: "no-store",
      signal: AbortSignal.timeout(timeoutMs),
    })
    backendOfflineUntil = 0

    const outHeaders = new Headers()
    for (const name of [
      "content-type",
      "content-disposition",
      "cache-control",
      "www-authenticate",
      "x-correlation-id",
    ]) {
      const val = upstream.headers.get(name)
      if (val) outHeaders.set(name, val)
    }

    const setCookies =
      typeof upstream.headers.getSetCookie === "function"
        ? upstream.headers.getSetCookie()
        : []
    if (setCookies.length > 0) {
      for (const cookie of setCookies) {
        outHeaders.append("set-cookie", cookie)
      }
    } else {
      const rawSetCookie = upstream.headers.get("set-cookie")
      if (rawSetCookie) outHeaders.append("set-cookie", rawSetCookie)
    }

    const payload = await upstream.arrayBuffer()
    const res = new NextResponse(payload, {
      status: upstream.status,
      headers: outHeaders,
    })
    return withHeaders(res, cid, fullPath)
  } catch {
    backendOfflineUntil = Date.now() + BACKEND_OFFLINE_COOLDOWN_MS
    return null
  }
}

async function handleRequest(
  req: NextRequest,
  context: { params: Promise<{ path: string[] }> },
): Promise<NextResponse> {
  const startedAt = performance.now()
  const cid = req.headers.get("x-correlation-id") || randomUUID()
  const { path: segments } = await context.params
  const subPath = `/${(segments || []).join("/")}`
  const fullPath = `/api/v1${subPath}`
  const method = req.method.toUpperCase()
  const state: { actorSub?: string; logged: boolean } = { logged: false }

  try {
    if (method !== "OPTIONS") {
      const proxied = await tryProxyToBackend(req, subPath, fullPath, method, cid)
      if (proxied) {
        emitRequestLog(cid, method, fullPath, proxied.status, startedAt, undefined, "fastapi_proxy")
        return proxied
      }
    }
    const res = await dispatchRoute(req, subPath, fullPath, method, cid, startedAt, state)
    if (!state.logged && method !== "OPTIONS") {
      emitRequestLog(cid, method, fullPath, res.status, startedAt, state.actorSub)
    }
    return res
  } catch (err: unknown) {
    const errMsg = err instanceof Error ? err.message : "Unhandled serverless error"
    emitRequestLog(cid, method, fullPath, 500, startedAt, state.actorSub, errMsg)
    return jsonResp({ detail: "Internal server error." }, 500, cid, fullPath)
  }
}

async function dispatchRoute(
  req: NextRequest,
  subPath: string,
  fullPath: string,
  method: string,
  cid: string,
  startedAt: number,
  state: { actorSub?: string; logged: boolean },
): Promise<NextResponse> {
  const supa = getSupabaseConfig()
  const userAgent = req.headers.get("user-agent")

  const reply = (res: NextResponse, note?: string): NextResponse => {
    state.logged = true
    emitRequestLog(cid, method, fullPath, res.status, startedAt, state.actorSub, note)
    return res
  }

  if (method === "OPTIONS") {
    return withHeaders(new NextResponse(null, { status: 204 }), cid, fullPath)
  }

  // ---- Public Health & Provider Discovery ----
  if (method === "GET" && subPath === "/health") {
    return jsonResp(
      {
        status: "ok",
        service: "NTEIS API (Vercel Serverless)",
        version: "0.2.0",
        prototype_mode: true,
        synthetic_data_only: true,
        live_gov_db_access: false,
        integrations: {
          database: supa.configured ? "supabase_postgrest" : "unconfigured",
          supabase: supa.configured ? "configured" : "unconfigured",
          mongodb: "disabled",
        },
      },
      200,
      cid,
      fullPath,
    )
  }

  if (method === "GET" && subPath === "/health/ready") {
    const authHealth = await probeSupabaseAuthHealth()
    const ready = supa.configured && authHealth === "healthy"
    return jsonResp(
      {
        status: ready ? "ready" : "degraded",
        service: "NTEIS API (Vercel Serverless)",
        version: "0.2.0",
        prototype_mode: true,
        synthetic_data_only: true,
        live_gov_db_access: false,
        integrations: {
          database: ready ? "connected" : "degraded",
          supabase: supa.configured ? authHealth : "unconfigured",
          mongodb: "disabled",
        },
      },
      ready ? 200 : 503,
      cid,
      fullPath,
    )
  }

  if (method === "GET" && subPath === "/auth/providers") {
    return jsonResp(
      {
        prototype_mode: false,
        supabase_configured: supa.configured,
        supabase_url: supa.url || null,
        local_signup_enabled: false,
        quick_email_login: isQuickEmailLoginEnabled(),
        password_policy: {
          min_length: 12,
          requires_upper_lower_digit: true,
        },
      },
      200,
      cid,
      fullPath,
    )
  }

  if (method === "POST" && subPath === "/auth/quick-email") {
    if (!isQuickEmailLoginEnabled()) {
      return reply(
        jsonResp({ detail: "Quick email login is disabled." }, 403, cid, fullPath),
        "quick_email_disabled",
      )
    }
    let body: Record<string, unknown> = {}
    try {
      body = (await req.json()) as Record<string, unknown>
    } catch {
      return reply(jsonResp({ detail: "Invalid JSON body." }, 400, cid, fullPath))
    }
    const email = String(body.email || "").trim().toLowerCase()
    if (!EMAIL_RE.test(email)) {
      return reply(jsonResp({ detail: "Valid email address is required." }, 400, cid, fullPath))
    }
    const userId = deterministicQuickUserId(email)
    const accessToken = signQuickEmailJwt(email, "access")
    const refreshToken = signQuickEmailJwt(email, "refresh")
    state.actorSub = userId
    appendQuickEntry(quickAuditByUser, userId, {
      id: randomUUID(),
      actor_user_id: userId,
      actor_id: email.slice(0, 100),
      action: "auth.quick_email_login",
      resource_type: "user_profile",
      resource_id: userId,
      details: { role: "analyst", provider: "quick_email" },
      created_at: new Date().toISOString(),
    })
    const okRes = jsonResp(
      {
        access_token: accessToken,
        token_type: "bearer",
        expires_in: 14400,
        auth_provider: "quick_email",
        user: {
          id: userId,
          sub: userId,
          username: email,
          email,
          role: "analyst",
          provider: "quick_email",
        },
      },
      200,
      cid,
      fullPath,
    )
    setRefreshCookie(okRes, req, refreshToken)
    return reply(okRes)
  }

  // ---- Auth Routes (Hosted Supabase Auth + JWKS) ----
  if (method === "POST" && subPath === "/auth/token") {
    return jsonResp(
      {
        detail:
          "Prototype local login is disabled on Vercel cloud deployments. Sign in using Supabase Auth.",
      },
      403,
      cid,
      fullPath,
    )
  }

  if (method === "POST" && subPath === "/auth/signup") {
    if (!supa.configured) {
      return jsonResp(
        { detail: "Supabase Auth is not configured on this Vercel deployment." },
        503,
        cid,
        fullPath,
      )
    }
    let body: Record<string, unknown> = {}
    try {
      body = (await req.json()) as Record<string, unknown>
    } catch {
      return jsonResp({ detail: "Invalid JSON body." }, 400, cid, fullPath)
    }

    const email = String(body.email || "").trim().toLowerCase()
    const password = String(body.password || "")
    const fullName = body.full_name ? String(body.full_name).trim() : undefined
    const username = body.username ? String(body.username).trim() : undefined

    if (!EMAIL_RE.test(email)) {
      return jsonResp({ detail: "Valid email address is required." }, 400, cid, fullPath)
    }
    const strong =
      password.length >= 12 &&
      /[a-z]/.test(password) &&
      /[A-Z]/.test(password) &&
      /[0-9]/.test(password)
    if (!strong) {
      return jsonResp(
        {
          detail:
            "Password must be at least 12 characters and include lowercase, uppercase, and numeric characters.",
        },
        400,
        cid,
        fullPath,
      )
    }

    const callbackUrl = resolveSafeCallbackUrl(req, body.redirect_to)
    let resp: Response
    try {
      resp = await fetch(
        `${supa.url}/auth/v1/signup?redirect_to=${encodeURIComponent(callbackUrl)}`,
        {
          method: "POST",
          headers: {
            apikey: supa.publishableKey,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            email,
            password,
            data: { full_name: fullName, username },
          }),
          cache: "no-store",
        },
      )
    } catch {
      return reply(
        jsonResp(
          { detail: "Supabase Auth is unreachable right now. Check network connectivity and retry." },
          503,
          cid,
          fullPath,
        ),
        "signup_supabase_unreachable",
      )
    }
    const supaJson = (await resp.json().catch(() => ({}))) as Record<string, unknown>
    if (!resp.ok) {
      const errCode = String(supaJson.error_code || "")
      const msg = String(
        supaJson.msg ||
          supaJson.error_description ||
          supaJson.message ||
          "Supabase signup rejected.",
      )
      if (resp.status >= 500) {
        return reply(
          jsonResp({ detail: "Supabase Auth service is temporarily unavailable." }, 503, cid, fullPath),
          `signup_upstream_${resp.status}`,
        )
      }
      if (resp.status === 429 || errCode.includes("rate_limit") || msg.toLowerCase().includes("rate limit")) {
        return jsonResp(
          {
            detail:
              "Email rate limit reached on Supabase Auth free tier (~2 emails/hour). Wait a few minutes, or disable 'Confirm email' / configure Custom SMTP in Supabase Auth Settings.",
          },
          429,
          cid,
          fullPath,
        )
      }
      return jsonResp(
        { detail: msg },
        msg.toLowerCase().includes("already") ? 409 : 400,
        cid,
        fullPath,
      )
    }

    const accessToken =
      typeof supaJson.access_token === "string" ? supaJson.access_token : null
    const supaUser = (supaJson.user as Record<string, unknown>) || supaJson
    const emptyIdentities =
      Array.isArray(supaUser.identities) && supaUser.identities.length === 0
    let resolvedUser = {
      id: (supaUser.id as string | null) || null,
      email,
      username: username || email,
      full_name: fullName || null,
      role: "viewer",
    }
    if (accessToken) {
      const verifiedRaw = await verifySupabaseJwt(accessToken)
      const verified = verifiedRaw ? await resolveUserProfile(verifiedRaw, accessToken) : null
      if (verified) {
        state.actorSub = verified.sub
        resolvedUser = {
          id: verified.id,
          email,
          username: verified.username || username || email,
          full_name: fullName || null,
          role: verified.role,
        }
        await recordAuditEvent(accessToken, verified, {
          action: "auth.supabase_login",
          resourceType: "user_profile",
          resourceId: verified.sub,
          details: { role: verified.role, event: "autoconfirm_signup" },
          userAgent,
        })
      }
    }
    const signupRes = jsonResp(
      {
        access_token: accessToken,
        token_type: "bearer",
        requires_email_confirmation: !accessToken,
        already_registered: emptyIdentities,
        auth_provider: "supabase",
        user: resolvedUser,
        message: accessToken
          ? "Account created in Supabase Auth."
          : emptyIdentities
            ? "This email already has a pending or registered account — re-submitting Create Account does NOT overwrite your original password. Confirm using the newest email link (at the bottom of your inbox thread) and sign in with your original password, or use Forgot password?."
            : "Account created in Supabase Auth. Open your newest confirmation email (older links expire) before signing in.",
      },
      201,
      cid,
      fullPath,
    )
    if (accessToken) {
      setRefreshCookie(signupRes, req, supaJson.refresh_token)
    }
    return reply(signupRes)
  }

  if (method === "POST" && subPath === "/auth/resend") {
    if (!supa.configured) {
      return jsonResp(
        { detail: "Supabase Auth is not configured on this Vercel deployment." },
        503,
        cid,
        fullPath,
      )
    }
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>
    const email = String(body.email || "").trim().toLowerCase()
    if (!EMAIL_RE.test(email)) {
      return jsonResp({ detail: "Valid email address is required." }, 400, cid, fullPath)
    }
    const callbackUrl = resolveSafeCallbackUrl(req, body.redirect_to)
    let resp: Response
    try {
      resp = await fetch(
        `${supa.url}/auth/v1/resend?redirect_to=${encodeURIComponent(callbackUrl)}`,
        {
          method: "POST",
          headers: {
            apikey: supa.publishableKey,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ type: "signup", email }),
          cache: "no-store",
        },
      )
    } catch {
      return reply(
        jsonResp({ detail: "Supabase Auth is unreachable right now." }, 503, cid, fullPath),
        "resend_supabase_unreachable",
      )
    }
    if (!resp.ok) {
      const supaJson = (await resp.json().catch(() => ({}))) as Record<string, unknown>
      const errCode = String(supaJson.error_code || "")
      const msg = String(
        supaJson.msg || supaJson.error_description || supaJson.message || "Unable to resend link.",
      )
      if (resp.status >= 500) {
        return reply(
          jsonResp({ detail: "Supabase Auth service is temporarily unavailable." }, 503, cid, fullPath),
          `resend_upstream_${resp.status}`,
        )
      }
      if (resp.status === 429 || errCode.includes("rate_limit") || msg.toLowerCase().includes("rate limit")) {
        return jsonResp(
          {
            detail:
              "Email rate limit reached (~2 emails/hour on Supabase free tier). Wait a few minutes or disable 'Confirm email' in Supabase Auth Providers.",
          },
          429,
          cid,
          fullPath,
        )
      }
      return jsonResp({ detail: msg }, 400, cid, fullPath)
    }
    return jsonResp(
      {
        sent: true,
        message: "If an unconfirmed account exists for this email, a fresh confirmation link was sent.",
      },
      200,
      cid,
      fullPath,
    )
  }

  if (method === "POST" && subPath === "/auth/recover") {
    if (!supa.configured) {
      return jsonResp(
        { detail: "Supabase Auth is not configured on this Vercel deployment." },
        503,
        cid,
        fullPath,
      )
    }
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>
    const email = String(body.email || "").trim().toLowerCase()
    if (!EMAIL_RE.test(email)) {
      return jsonResp({ detail: "Valid email address is required." }, 400, cid, fullPath)
    }
    const callbackUrl = resolveSafeCallbackUrl(req, body.redirect_to)
    let resp: Response
    try {
      resp = await fetch(
        `${supa.url}/auth/v1/recover?redirect_to=${encodeURIComponent(callbackUrl)}`,
        {
          method: "POST",
          headers: {
            apikey: supa.publishableKey,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ email }),
          cache: "no-store",
        },
      )
    } catch {
      return reply(
        jsonResp({ detail: "Supabase Auth is unreachable right now." }, 503, cid, fullPath),
        "recover_supabase_unreachable",
      )
    }
    if (!resp.ok) {
      const supaJson = (await resp.json().catch(() => ({}))) as Record<string, unknown>
      const errCode = String(supaJson.error_code || "")
      const msg = String(
        supaJson.msg || supaJson.error_description || supaJson.message || "",
      )
      if (resp.status === 429 || errCode.includes("rate_limit") || msg.toLowerCase().includes("rate limit")) {
        return reply(
          jsonResp(
            {
              detail:
                "Too many reset requests (~2 emails/hour on Supabase free tier). Wait before trying again.",
            },
            429,
            cid,
            fullPath,
          ),
          "supabase_recover_rate_limited",
        )
      }
      if (resp.status >= 500) {
        return reply(
          jsonResp(
            { detail: "Supabase Auth service is temporarily unavailable." },
            503,
            cid,
            fullPath,
          ),
          `supabase_recover_upstream_${resp.status}`,
        )
      }
    }
    return reply(
      jsonResp(
        {
          sent: true,
          message: "If an account matches this email, a password reset link has been sent.",
        },
        200,
        cid,
        fullPath,
      ),
    )
  }

  if (method === "POST" && subPath === "/auth/verify") {
    if (!supa.configured) {
      return reply(
        jsonResp(
          { detail: "Supabase Auth is not configured on this Vercel deployment." },
          503,
          cid,
          fullPath,
        ),
      )
    }
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>
    const tokenHash = String(body.token_hash || "").trim()
    const otpType = String(body.type || "signup").trim().toLowerCase()
    if (!tokenHash || tokenHash.length < 8) {
      return reply(jsonResp({ detail: "Valid verification token is required." }, 400, cid, fullPath))
    }
    if (!["signup", "email", "recovery", "magiclink"].includes(otpType)) {
      return reply(jsonResp({ detail: "Unsupported verification type." }, 400, cid, fullPath))
    }
    let resp: Response
    try {
      resp = await fetch(`${supa.url}/auth/v1/verify`, {
        method: "POST",
        headers: {
          apikey: supa.publishableKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ token_hash: tokenHash, type: otpType }),
        cache: "no-store",
      })
    } catch {
      return reply(
        jsonResp({ detail: "Supabase Auth is unreachable right now." }, 503, cid, fullPath),
        "verify_supabase_unreachable",
      )
    }
    const supaJson = (await resp.json().catch(() => ({}))) as Record<string, unknown>
    if (!resp.ok) {
      if (resp.status >= 500) {
        return reply(
          jsonResp({ detail: "Supabase Auth service is temporarily unavailable." }, 503, cid, fullPath),
          `verify_upstream_${resp.status}`,
        )
      }
      const msg = String(
        supaJson.error_description ||
          supaJson.msg ||
          supaJson.message ||
          "Verification link is invalid or expired.",
      )
      return reply(jsonResp({ detail: msg }, 400, cid, fullPath), `verify_failed:${String(supaJson.error_code || resp.status)}`)
    }
    const accessToken = String(supaJson.access_token || "")
    const verifiedRaw = accessToken ? await verifySupabaseJwt(accessToken) : null
    const verified = verifiedRaw ? await resolveUserProfile(verifiedRaw, accessToken) : null
    if (!verified) {
      return reply(
        jsonResp(
          { detail: "Failed to verify Supabase confirmation token." },
          401,
          cid,
          fullPath,
        ),
      )
    }
    state.actorSub = verified.sub
    await recordAuditEvent(accessToken, verified, {
      action: "auth.supabase_verify",
      resourceType: "user_profile",
      resourceId: verified.sub,
      details: { type: otpType, role: verified.role },
      userAgent,
    })
    const okRes = jsonResp(
      {
        access_token: accessToken,
        token_type: "bearer",
        expires_in: supaJson.expires_in ?? null,
        auth_provider: "supabase",
        type: otpType,
        user: verified,
      },
      200,
      cid,
      fullPath,
    )
    setRefreshCookie(okRes, req, supaJson.refresh_token)
    return reply(okRes)
  }

  if (method === "POST" && subPath === "/auth/supabase/login") {
    if (!supa.configured) {
      return reply(
        jsonResp(
          { detail: "Supabase Auth is not configured on this Vercel deployment." },
          503,
          cid,
          fullPath,
        ),
      )
    }
    let body: Record<string, unknown> = {}
    try {
      body = (await req.json()) as Record<string, unknown>
    } catch {
      return reply(jsonResp({ detail: "Invalid JSON body." }, 400, cid, fullPath))
    }
    const email = String(body.email || "").trim().toLowerCase()
    const password = String(body.password || "")
    if (!EMAIL_RE.test(email) || !password) {
      return reply(jsonResp({ detail: "Valid email and password are required." }, 400, cid, fullPath))
    }
    let resp: Response
    try {
      resp = await fetch(`${supa.url}/auth/v1/token?grant_type=password`, {
        method: "POST",
        headers: {
          apikey: supa.publishableKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ email, password }),
        cache: "no-store",
      })
    } catch {
      return reply(
        jsonResp({ detail: "Supabase Auth service unreachable." }, 503, cid, fullPath),
        "login_supabase_unreachable",
      )
    }
    const supaJson = (await resp.json().catch(() => ({}))) as Record<string, unknown>
    if (!resp.ok) {
      if (resp.status >= 500) {
        return reply(
          jsonResp({ detail: "Supabase Auth service is temporarily unavailable." }, 503, cid, fullPath),
          `login_upstream_${resp.status}`,
        )
      }
      const errCode = String(supaJson.error_code || "")
      const msg = String(supaJson.error_description || supaJson.msg || "Invalid credentials")
      if (errCode === "email_not_confirmed" || msg.toLowerCase().includes("confirm")) {
        return reply(
          jsonResp(
            { detail: "Please confirm your email address before signing in." },
            403,
            cid,
            fullPath,
          ),
          "login_email_not_confirmed",
        )
      }
      if (resp.status === 429 || errCode.includes("rate_limit")) {
        return reply(
          jsonResp(
            { detail: "Too many sign-in attempts. Please wait a moment and try again." },
            429,
            cid,
            fullPath,
          ),
          "login_rate_limited",
        )
      }
      return reply(
        jsonResp({ detail: "Incorrect email or password." }, 401, cid, fullPath),
        `login_rejected:${errCode || resp.status}`,
      )
    }

    const token = String(supaJson.access_token || "")
    const verifiedRaw = await verifySupabaseJwt(token)
    const verified = verifiedRaw ? await resolveUserProfile(verifiedRaw, token) : null
    if (!verified) {
      return reply(
        jsonResp(
          { detail: "Failed to verify Supabase token via JWKS or account is inactive." },
          401,
          cid,
          fullPath,
        ),
        "login_jwks_or_inactive",
      )
    }
    state.actorSub = verified.sub
    await recordAuditEvent(token, verified, {
      action: "auth.supabase_login",
      resourceType: "user_profile",
      resourceId: verified.sub,
      details: { role: verified.role, provider: verified.provider },
      userAgent,
    })
    const okRes = jsonResp(
      {
        access_token: token,
        token_type: "bearer",
        expires_in: supaJson.expires_in ?? null,
        auth_provider: "supabase",
        user: verified,
      },
      200,
      cid,
      fullPath,
    )
    setRefreshCookie(okRes, req, supaJson.refresh_token)
    return reply(okRes)
  }

  if (method === "POST" && subPath === "/auth/refresh") {
    const refreshToken = req.cookies.get(REFRESH_COOKIE_NAME)?.value
    if (refreshToken && isQuickEmailLoginEnabled()) {
      const quickUser = verifyQuickEmailJwt(refreshToken, "quick_refresh")
      if (quickUser) {
        const nextAccess = signQuickEmailJwt(quickUser.username, "access")
        const nextRefresh = signQuickEmailJwt(quickUser.username, "refresh")
        state.actorSub = quickUser.sub
        appendQuickEntry(quickAuditByUser, quickUser.sub, {
          id: randomUUID(),
          actor_user_id: quickUser.sub,
          actor_id: quickUser.username.slice(0, 100),
          action: "auth.token_refreshed",
          resource_type: "user_profile",
          resource_id: quickUser.sub,
          details: { role: quickUser.role, provider: "quick_email" },
          created_at: new Date().toISOString(),
        })
        const quickRes = jsonResp(
          {
            access_token: nextAccess,
            token_type: "bearer",
            expires_in: 14400,
            auth_provider: "quick_email",
            user: quickUser,
          },
          200,
          cid,
          fullPath,
        )
        setRefreshCookie(quickRes, req, nextRefresh)
        return reply(quickRes)
      }
    }
    if (!supa.configured || !refreshToken) {
      const unauth = jsonResp(
        { detail: "Session expired. Please sign in again." },
        401,
        cid,
        fullPath,
      )
      clearRefreshCookie(unauth, req)
      return reply(unauth, "refresh_missing_cookie")
    }
    let resp: Response
    try {
      resp = await fetch(`${supa.url}/auth/v1/token?grant_type=refresh_token`, {
        method: "POST",
        headers: {
          apikey: supa.publishableKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ refresh_token: refreshToken }),
        cache: "no-store",
      })
    } catch {
      return reply(
        jsonResp({ detail: "Authentication service unreachable." }, 503, cid, fullPath),
        "refresh_supabase_unreachable",
      )
    }
    if (resp.status >= 500) {
      return reply(
        jsonResp({ detail: "Authentication service temporarily unavailable." }, 503, cid, fullPath),
        `refresh_upstream_${resp.status}`,
      )
    }
    const supaJson = (await resp.json().catch(() => ({}))) as Record<string, unknown>
    const token = typeof supaJson.access_token === "string" ? supaJson.access_token : ""
    const verifiedRaw = resp.ok && token ? await verifySupabaseJwt(token) : null
    const verified = verifiedRaw ? await resolveUserProfile(verifiedRaw, token) : null
    if (!verified) {
      const unauth = jsonResp(
        { detail: "Session expired. Please sign in again." },
        401,
        cid,
        fullPath,
      )
      clearRefreshCookie(unauth, req)
      return reply(unauth, "refresh_rejected")
    }
    state.actorSub = verified.sub
    await recordAuditEvent(token, verified, {
      action: "auth.token_refreshed",
      resourceType: "user_profile",
      resourceId: verified.sub,
      details: { role: verified.role },
      userAgent,
    })
    const okRes = jsonResp(
      {
        access_token: token,
        token_type: "bearer",
        expires_in: supaJson.expires_in ?? null,
        auth_provider: "supabase",
        user: verified,
      },
      200,
      cid,
      fullPath,
    )
    setRefreshCookie(okRes, req, supaJson.refresh_token)
    return reply(okRes)
  }

  if (method === "POST" && subPath === "/auth/logout") {
    const authOpt = await requireAuth(req)
    if (authOpt) {
      state.actorSub = authOpt.user.sub
      if (authOpt.user.provider === "quick_email") {
        appendQuickEntry(quickAuditByUser, authOpt.user.sub, {
          id: randomUUID(),
          actor_user_id: authOpt.user.sub,
          actor_id: authOpt.user.username.slice(0, 100),
          action: "auth.logout",
          resource_type: "user_profile",
          resource_id: authOpt.user.sub,
          details: { provider: "quick_email" },
          created_at: new Date().toISOString(),
        })
      } else {
        await recordAuditEvent(authOpt.token, authOpt.user, {
          action: "auth.logout",
          resourceType: "user_profile",
          resourceId: authOpt.user.sub,
          details: { provider: authOpt.user.provider },
          userAgent,
        })
      }
    }
    const res = jsonResp({ logged_out: true }, 200, cid, fullPath)
    clearRefreshCookie(res, req)
    return reply(res)
  }

  // ---- Authenticated Routes Below ----
  const auth = await requireAuth(req)
  if (!auth) {
    return reply(
      jsonResp(
        { detail: "Invalid authentication credentials or expired session." },
        401,
        cid,
        fullPath,
      ),
      "auth_bearer_rejected",
    )
  }
  const { user, token } = auth
  state.actorSub = user.sub

  if (method === "GET" && subPath === "/auth/me") {
    return jsonResp(
      {
        id: user.id,
        username: user.username,
        role: user.role,
        provider: user.provider,
        prototype_mode: false,
      },
      200,
      cid,
      fullPath,
    )
  }

  if (method === "POST" && subPath === "/auth/update-password") {
    if (!supa.configured) {
      return jsonResp(
        { detail: "Supabase Auth is not configured on this Vercel deployment." },
        503,
        cid,
        fullPath,
      )
    }
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>
    const nextPassword = String(body.password || "")
    const strong =
      nextPassword.length >= 12 &&
      /[a-z]/.test(nextPassword) &&
      /[A-Z]/.test(nextPassword) &&
      /[0-9]/.test(nextPassword)
    if (!strong) {
      return jsonResp(
        {
          detail:
            "Password must be at least 12 characters and include lowercase, uppercase, and numeric characters.",
        },
        400,
        cid,
        fullPath,
      )
    }
    let resp: Response
    try {
      resp = await fetch(`${supa.url}/auth/v1/user`, {
        method: "PUT",
        headers: {
          apikey: supa.publishableKey,
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ password: nextPassword }),
        cache: "no-store",
      })
    } catch {
      return reply(
        jsonResp({ detail: "Supabase Auth is unreachable right now." }, 503, cid, fullPath),
        "password_update_unreachable",
      )
    }
    if (!resp.ok) {
      if (resp.status >= 500) {
        return reply(
          jsonResp({ detail: "Supabase Auth service is temporarily unavailable." }, 503, cid, fullPath),
          `password_update_upstream_${resp.status}`,
        )
      }
      const supaJson = (await resp.json().catch(() => ({}))) as Record<string, unknown>
      const msg = String(
        supaJson.msg || supaJson.error_description || "Unable to update password.",
      )
      return reply(jsonResp({ detail: msg }, 400, cid, fullPath), "password_update_failed")
    }
    await recordAuditEvent(token, user, {
      action: "auth.password_updated",
      resourceType: "user_profile",
      resourceId: user.sub,
      details: { provider: "supabase" },
      userAgent,
    })
    return reply(jsonResp({ updated: true, message: "Password updated successfully." }, 200, cid, fullPath))
  }

  // ---- Emissions ----
  if (method === "POST" && subPath === "/emissions/calculate") {
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>
    const sourceDataset = String(body.source_dataset || "")
    if (!ALLOWED_SYNTHETIC_DATASETS.has(sourceDataset)) {
      return jsonResp(
        { detail: "Prototype only accepts synthetic datasets." },
        400,
        cid,
        fullPath,
      )
    }
    const distance = Number(body.distance_km)
    try {
      const calc = calculateEmission({
        transport_mode: String(body.transport_mode || ""),
        vehicle_category: body.vehicle_category ? String(body.vehicle_category) : undefined,
        fuel_category: body.fuel_category ? String(body.fuel_category) : undefined,
        distance_km: distance,
        is_international: Boolean(body.is_international),
        pollutant: String(body.pollutant || ""),
      })
      return jsonResp(
        { calculation: calc, boundary_notice: EMISSION_BOUNDARY_NOTICE },
        200,
        cid,
        fullPath,
      )
    } catch (err: unknown) {
      return jsonResp(
        { detail: err instanceof Error ? err.message : "Invalid calculation input." },
        400,
        cid,
        fullPath,
      )
    }
  }

  if (method === "POST" && subPath === "/emissions/calculate/ev-grid") {
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>
    const sourceDataset = String(body.source_dataset || "synthetic")
    if (!ALLOWED_SYNTHETIC_DATASETS.has(sourceDataset)) {
      return jsonResp(
        { detail: "Prototype only accepts synthetic datasets." },
        400,
        cid,
        fullPath,
      )
    }
    try {
      const calc = calculateEvGrid({
        electricity_kwh: Number(body.electricity_kwh),
        grid_emission_factor_g_per_kwh: Number(body.grid_emission_factor_g_per_kwh),
      })
      return jsonResp(
        {
          calculation: calc,
          reporting_period: String(body.reporting_period || "2026-12"),
          boundary_notice: EMISSION_BOUNDARY_NOTICE,
        },
        200,
        cid,
        fullPath,
      )
    } catch (err: unknown) {
      return jsonResp(
        { detail: err instanceof Error ? err.message : "Invalid EV grid input." },
        400,
        cid,
        fullPath,
      )
    }
  }

  if (method === "GET" && subPath === "/emissions/factors") {
    const mode = req.nextUrl.searchParams.get("mode")
    const pollutant = req.nextUrl.searchParams.get("pollutant")
    const limit = Math.min(500, Math.max(1, Number(req.nextUrl.searchParams.get("limit") || 100)))
    const offset = Math.max(0, Number(req.nextUrl.searchParams.get("offset") || 0))

    const params = new URLSearchParams({
      select:
        "id,transport_mode,vehicle_category,fuel_category,pollutant,value,unit,methodology_version,emission_factor_version,source,effective_from,effective_to",
      is_active: "eq.true",
      order: "transport_mode.asc,pollutant.asc",
      limit: String(limit),
      offset: String(offset),
    })
    if (mode) params.set("transport_mode", `eq.${mode.trim().toLowerCase()}`)
    if (pollutant) params.set("pollutant", `ilike.${pollutant.trim()}`)

    const restResp =
      user.provider === "quick_email"
        ? null
        : await querySupabaseRest(`emission_factors?${params.toString()}`, token)
    if (restResp && restResp.ok) {
      const rows = (await restResp.json()) as unknown[]
      if (Array.isArray(rows) && rows.length > 0) {
        return jsonResp(rows, 200, cid, fullPath)
      }
    }
    const fallback = listFallbackFactors(mode, pollutant).slice(offset, offset + limit)
    return jsonResp(fallback, 200, cid, fullPath)
  }

  if (method === "GET" && subPath === "/emissions/records") {
    const mode = req.nextUrl.searchParams.get("mode")
    const pollutant = req.nextUrl.searchParams.get("pollutant")
    const period = req.nextUrl.searchParams.get("reporting_period")
    const limit = Math.min(200, Math.max(1, Number(req.nextUrl.searchParams.get("limit") || 100)))
    const offset = Math.max(0, Number(req.nextUrl.searchParams.get("offset") || 0))
    const rows = await fetchUserRecords(user, token, mode, pollutant, period, limit, offset)
    return jsonResp(rows, 200, cid, fullPath)
  }

  if (method === "POST" && subPath === "/emissions/records") {
    if (!hasRole(user, "analyst")) {
      return jsonResp({ detail: "Insufficient permissions (analyst required)." }, 403, cid, fullPath)
    }
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>
    if (String(body.source_dataset || "") !== "synthetic") {
      return jsonResp(
        { detail: "Supabase RLS requires source_dataset='synthetic' for persisted prototype records." },
        400,
        cid,
        fullPath,
      )
    }
    let calc: ReturnType<typeof calculateEmission>
    try {
      calc = calculateEmission({
        transport_mode: String(body.transport_mode || ""),
        vehicle_category: body.vehicle_category ? String(body.vehicle_category) : undefined,
        fuel_category: body.fuel_category ? String(body.fuel_category) : undefined,
        distance_km: Number(body.distance_km),
        is_international: Boolean(body.is_international),
        pollutant: String(body.pollutant || ""),
      })
    } catch (err: unknown) {
      return jsonResp(
        { detail: err instanceof Error ? err.message : "Invalid input." },
        400,
        cid,
        fullPath,
      )
    }

    const rowPayload = {
      owner_user_id: user.sub,
      transport_mode: String(body.transport_mode),
      vehicle_category: body.vehicle_category ? String(body.vehicle_category) : null,
      fuel_category: body.fuel_category ? String(body.fuel_category) : null,
      distance_km: Number(body.distance_km),
      pollutant: String(body.pollutant),
      emission_value: calc.emission_value,
      emission_unit: calc.emission_unit,
      provenance_class: calc.provenance_class,
      methodology_version: calc.methodology_version,
      emission_factor_version: METHODOLOGY_VERSION,
      reporting_period: String(body.reporting_period || "2026-12"),
      source_dataset: "synthetic",
      quality_validation_status: "validated",
      notes: calc.notes || null,
      metadata: {
        synthetic: true,
        inputs: calc.calculation_inputs,
        actor: user.username,
      },
    }
    if (user.provider === "quick_email") {
      const nowIso = new Date().toISOString()
      const savedQuick = {
        id: randomUUID(),
        ...rowPayload,
        emission_factor_id: null,
        calculation_timestamp: nowIso,
        created_at: nowIso,
      }
      appendQuickEntry(quickRecordsByUser, user.sub, savedQuick)
      appendQuickEntry(quickAuditByUser, user.sub, {
        id: randomUUID(),
        actor_user_id: user.sub,
        actor_id: user.username.slice(0, 100),
        action: "emission_record.create",
        resource_type: "emission_record",
        resource_id: String(savedQuick.id),
        details: {
          transport_mode: rowPayload.transport_mode,
          pollutant: rowPayload.pollutant,
          provenance_class: rowPayload.provenance_class,
          source_dataset: rowPayload.source_dataset,
        },
        created_at: nowIso,
      })
      return reply(
        jsonResp(
          { record: savedQuick, boundary_notice: EMISSION_BOUNDARY_NOTICE },
          201,
          cid,
          fullPath,
        ),
      )
    }
    const ins = await querySupabaseRest("emission_records", token, {
      method: "POST",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify(rowPayload),
    })
    if (!ins || !ins.ok) {
      return jsonResp(
        { detail: "Failed to persist emission record to Supabase (check RLS and role)." },
        503,
        cid,
        fullPath,
      )
    }
    const inserted = (await ins.json()) as Array<Record<string, unknown>>
    const saved = inserted[0] || rowPayload
    await recordAuditEvent(token, user, {
      action: "emission_record.create",
      resourceType: "emission_record",
      resourceId: saved.id ? String(saved.id) : null,
      details: {
        transport_mode: rowPayload.transport_mode,
        pollutant: rowPayload.pollutant,
        provenance_class: rowPayload.provenance_class,
        source_dataset: rowPayload.source_dataset,
      },
      userAgent,
    })
    return reply(jsonResp(
      { record: saved, boundary_notice: EMISSION_BOUNDARY_NOTICE },
      201,
      cid,
      fullPath,
    ))
  }

  if (method === "GET" && subPath === "/emissions/records/summary") {
    const mode = req.nextUrl.searchParams.get("mode")
    const rows = await fetchUserRecords(user, token, mode, null, null, 500, 0)
    return jsonResp(summarizeRecords(rows), 200, cid, fullPath)
  }

  if (method === "POST" && subPath === "/emissions/synthetic/generate") {
    if (!hasRole(user, "analyst")) {
      return jsonResp({ detail: "Insufficient permissions." }, 403, cid, fullPath)
    }
    const sampleBatch = buildQuickShowcaseRecords(user.sub, user.username)
    let persistedCount = 0
    if (user.provider === "quick_email") {
      const nowIso = new Date().toISOString()
      for (const item of sampleBatch) {
        appendQuickEntry(quickRecordsByUser, user.sub, {
          ...item,
          id: randomUUID(),
          calculation_timestamp: nowIso,
        })
      }
      persistedCount = sampleBatch.length
    } else {
      for (const item of sampleBatch.slice(0, 3)) {
        const ins = await querySupabaseRest("emission_records", token, {
          method: "POST",
          headers: { Prefer: "return=minimal" },
          body: JSON.stringify({
            owner_user_id: user.sub,
            transport_mode: item.transport_mode,
            vehicle_category: item.vehicle_category,
            fuel_category: item.fuel_category,
            distance_km: item.distance_km,
            pollutant: item.pollutant,
            emission_value: item.emission_value,
            emission_unit: item.emission_unit,
            provenance_class: item.provenance_class,
            methodology_version: item.methodology_version,
            emission_factor_version: item.emission_factor_version,
            reporting_period: item.reporting_period,
            source_dataset: "synthetic",
            quality_validation_status: "validated",
            notes: item.notes,
            metadata: item.metadata,
          }),
        })
        if (ins && ins.ok) persistedCount += 1
      }
    }
    return jsonResp(
      {
        generated: true,
        record_count: sampleBatch.length,
        persisted_count: persistedCount,
        breakdown: { road: 6, aviation: 3, maritime: 3 },
        boundary_notice:
          "All data is SYNTHETIC — simulated for prototype demonstration. No live government database access.",
      },
      200,
      cid,
      fullPath,
    )
  }

  // ---- Indicators, Alerts, Reports & Audit ----
  if (method === "GET" && subPath === "/indicators") {
    const domain = req.nextUrl.searchParams.get("domain")?.trim().toLowerCase()
    const valid = new Set(["all", "road", "aviation", "maritime"])
    if (domain && !valid.has(domain)) {
      return jsonResp(
        { detail: `Unsupported domain '${domain}'.` },
        400,
        cid,
        fullPath,
      )
    }
    const list =
      !domain || domain === "all"
        ? INDICATOR_REGISTRY
        : INDICATOR_REGISTRY.filter((i) => i.transport_domain === domain)
    return jsonResp(list, 200, cid, fullPath)
  }

  if (method === "GET" && subPath === "/alerts/rules") {
    const mode = req.nextUrl.searchParams.get("mode")?.trim().toLowerCase()
    const restResp =
      user.provider === "quick_email"
        ? null
        : await querySupabaseRest(
            `alert_rules?select=*&is_active=eq.true${mode ? `&transport_mode=eq.${encodeURIComponent(mode)}` : ""}`,
            token,
          )
    if (restResp && restResp.ok) {
      const dbRules = (await restResp.json()) as unknown[]
      if (Array.isArray(dbRules) && dbRules.length > 0) {
        return jsonResp(dbRules, 200, cid, fullPath)
      }
    }
    const fallback = mode
      ? DEFAULT_ALERT_RULES.filter((r) => r.transport_mode === mode)
      : DEFAULT_ALERT_RULES
    return jsonResp(fallback, 200, cid, fullPath)
  }

  if (method === "POST" && subPath === "/alerts/evaluate") {
    if (!hasRole(user, "analyst")) {
      return jsonResp({ detail: "Insufficient permissions." }, 403, cid, fullPath)
    }
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>
    const mode = String(body.transport_mode || "").trim().toLowerCase()
    const pollutant = String(body.pollutant || "").trim()
    const observed = Number(body.observed_value)
    const unit = String(body.unit || "g").trim()
    const dbResp =
      user.provider === "quick_email"
        ? null
        : await querySupabaseRest(
            `alert_rules?select=*&is_active=eq.true${mode ? `&transport_mode=eq.${encodeURIComponent(mode)}` : ""}`,
            token,
          )
    const dbRules =
      dbResp && dbResp.ok
        ? ((await dbResp.json().catch(() => [])) as Array<Record<string, unknown>>)
        : []
    const activeRuleSource =
      Array.isArray(dbRules) && dbRules.length > 0
        ? dbRules.map((r) => ({
            rule_code: String(r.rule_code || ""),
            transport_mode: String(r.transport_mode || ""),
            pollutant: String(r.pollutant || ""),
            threshold_value: Number(r.threshold_value || 0),
            unit: String(r.unit || "g"),
            severity: String(r.severity || "info"),
            is_active: Boolean(r.is_active ?? true),
          }))
        : DEFAULT_ALERT_RULES
    const matching = activeRuleSource.filter(
      (r) =>
        r.is_active &&
        r.transport_mode.toLowerCase() === mode &&
        r.pollutant.toLowerCase() === pollutant.toLowerCase(),
    )
    const triggered = matching
      .filter((r) => r.unit.toLowerCase() === unit.toLowerCase() && observed > r.threshold_value)
      .map((r) => ({
        id: randomUUID(),
        rule_code: r.rule_code,
        transport_mode: mode,
        pollutant,
        observed_value: observed,
        threshold_value: r.threshold_value,
        unit,
        severity: r.severity,
        provenance_class: "ESTIMATED",
        synthetic: true,
        message: `[${r.rule_code}] Synthetic ${mode} ${pollutant} estimate ${observed} ${unit} exceeded informational threshold ${r.threshold_value} ${r.unit}.`,
        triggered_by: user.username,
        created_at: new Date().toISOString(),
      }))

    for (const ev of triggered) {
      if (user.provider === "quick_email") {
        appendQuickEntry(quickAlertsByUser, user.sub, ev)
        appendQuickEntry(quickAuditByUser, user.sub, {
          id: randomUUID(),
          actor_user_id: user.sub,
          actor_id: user.username.slice(0, 100),
          action: "alert_event.triggered",
          resource_type: "alert_rule",
          resource_id: ev.rule_code,
          details: { observed_value: observed, unit },
          created_at: ev.created_at,
        })
        continue
      }
      await querySupabaseRest("alert_events", token, {
        method: "POST",
        headers: { Prefer: "return=minimal" },
        body: JSON.stringify({
          id: ev.id,
          rule_code: ev.rule_code,
          transport_mode: ev.transport_mode,
          pollutant: ev.pollutant,
          observed_value: ev.observed_value,
          threshold_value: ev.threshold_value,
          unit: ev.unit,
          severity: ev.severity,
          provenance_class: ev.provenance_class,
          synthetic: true,
          message: ev.message,
          triggered_by: user.username.slice(0, 100),
        }),
      })
      await recordAuditEvent(token, user, {
        action: "alert_event.triggered",
        resourceType: "alert_rule",
        resourceId: ev.rule_code,
        details: { observed_value: observed, unit },
        userAgent,
      })
    }

    return reply(jsonResp(
      {
        evaluated_rules: matching.length,
        triggered_count: triggered.length,
        triggered_events: triggered,
        boundary_notice: ALERT_BOUNDARY_NOTICE,
      },
      200,
      cid,
      fullPath,
    ))
  }

  if (method === "GET" && subPath === "/alerts/events") {
    if (user.provider === "quick_email") {
      const custom = quickAlertsByUser.get(user.sub) || []
      const baseline = buildQuickShowcaseAlerts(user.username)
      return jsonResp([...custom, ...baseline], 200, cid, fullPath)
    }
    const resp = await querySupabaseRest(
      "alert_events?select=*&order=created_at.desc&limit=50",
      token,
    )
    const rows = resp && resp.ok ? ((await resp.json()) as unknown[]) : []
    return jsonResp(Array.isArray(rows) ? rows : [], 200, cid, fullPath)
  }

  if (method === "GET" && subPath === "/reports/summary") {
    const mode = req.nextUrl.searchParams.get("mode")
    const rows = await fetchUserRecords(user, token, mode, null, null, 500, 0)
    return jsonResp(
      {
        report_title: "NTEIS Transportation Environmental Intelligence Evidence Report",
        generated_at: new Date().toISOString(),
        generated_by: user.username,
        prototype_mode: true,
        synthetic_data_only: true,
        methodology_version: METHODOLOGY_VERSION,
        summary: summarizeRecords(rows),
        limitations: REPORT_LIMITATIONS,
      },
      200,
      cid,
      fullPath,
    )
  }

  if (method === "GET" && subPath === "/reports/export") {
    const format = req.nextUrl.searchParams.get("format") || "csv"
    const mode = req.nextUrl.searchParams.get("mode")
    const rows = await fetchUserRecords(user, token, mode, null, null, 500, 0)
    if (user.provider === "quick_email") {
      appendQuickEntry(quickAuditByUser, user.sub, {
        id: randomUUID(),
        actor_user_id: user.sub,
        actor_id: user.username.slice(0, 100),
        action: "report.exported",
        resource_type: "report",
        resource_id: format,
        details: { format, mode: mode || "all", row_count: rows.length },
        created_at: new Date().toISOString(),
      })
    } else {
      await recordAuditEvent(token, user, {
        action: "report.exported",
        resourceType: "report",
        resourceId: format,
        details: { format, mode: mode || "all", row_count: rows.length },
        userAgent,
      })
    }
    if (format === "json") {
      return jsonResp(
        {
          exported_at: new Date().toISOString(),
          synthetic_data_only: true,
          record_count: rows.length,
          limitations: REPORT_LIMITATIONS,
          records: rows,
        },
        200,
        cid,
        fullPath,
      )
    }
    const header = [
      "id",
      "transport_mode",
      "vehicle_category",
      "fuel_category",
      "distance_km",
      "pollutant",
      "emission_value",
      "emission_unit",
      "provenance_class",
      "methodology_version",
      "reporting_period",
      "source_dataset",
      "quality_validation_status",
      "notes",
    ]
    const csvLines = [
      header.join(","),
      ...rows.map((r) => header.map((k) => csvCell(r[k])).join(",")),
    ]
    const res = new NextResponse(csvLines.join("\n"), {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="nteis_synthetic_evidence_report.csv"',
      },
    })
    return withHeaders(res, cid, fullPath)
  }

  if (method === "GET" && subPath === "/audit/logs") {
    if (!hasRole(user, "auditor")) {
      return reply(
        jsonResp({ detail: "Insufficient permissions (auditor required)." }, 403, cid, fullPath),
        "audit_logs_forbidden",
      )
    }
    const limit = Math.min(200, Math.max(1, Number(req.nextUrl.searchParams.get("limit") || 50)))
    const offset = Math.max(0, Number(req.nextUrl.searchParams.get("offset") || 0))
    const actionFilter = req.nextUrl.searchParams.get("action")?.trim()
    const params = new URLSearchParams({
      select: "id,actor_user_id,actor_id,action,resource_type,resource_id,details,ip_address,created_at",
      order: "created_at.desc",
      limit: String(limit),
      offset: String(offset),
    })
    if (actionFilter) params.set("action", `eq.${actionFilter}`)
    const restResp = await querySupabaseRest(`audit_logs?${params.toString()}`, token)
    if (!restResp || !restResp.ok) {
      return reply(
        jsonResp({ detail: "Database unavailable for audit log lookup." }, 503, cid, fullPath),
        "audit_logs_db_unavailable",
      )
    }
    const rows = (await restResp.json().catch(() => [])) as unknown[]
    return reply(jsonResp(Array.isArray(rows) ? rows : [], 200, cid, fullPath))
  }

  if (method === "GET" && subPath === "/audit/my-logs") {
    const limit = Math.min(200, Math.max(1, Number(req.nextUrl.searchParams.get("limit") || 50)))
    const offset = Math.max(0, Number(req.nextUrl.searchParams.get("offset") || 0))
    if (user.provider === "quick_email") {
      const custom = quickAuditByUser.get(user.sub) || []
      const baseline = buildQuickShowcaseAuditLogs(user.sub, user.username)
      const rows = [...custom, ...baseline].slice(offset, offset + limit)
      return reply(jsonResp(rows, 200, cid, fullPath))
    }
    const params = new URLSearchParams({
      select: "id,actor_user_id,actor_id,action,resource_type,resource_id,details,created_at",
      actor_user_id: `eq.${user.sub}`,
      order: "created_at.desc",
      limit: String(limit),
      offset: String(offset),
    })
    const restResp = await querySupabaseRest(`audit_logs?${params.toString()}`, token)
    const rows = restResp && restResp.ok ? ((await restResp.json().catch(() => [])) as unknown[]) : []
    return reply(jsonResp(Array.isArray(rows) ? rows : [], 200, cid, fullPath))
  }

  // ---- India 3D Geospatial ----
  if (method === "GET" && subPath === "/geospatial/india/states") {
    const mode = req.nextUrl.searchParams.get("mode") || "all"
    const region = req.nextUrl.searchParams.get("region")
    if (!["all", "road", "aviation", "maritime"].includes(mode.toLowerCase())) {
      return jsonResp({ detail: `Unsupported mode '${mode}'.` }, 400, cid, fullPath)
    }
    return jsonResp(getIndiaStatesGeojson(mode, region), 200, cid, fullPath)
  }

  if (method === "GET" && subPath === "/geospatial/india/network") {
    const mode = req.nextUrl.searchParams.get("mode") || "all"
    if (!["all", "road", "aviation", "maritime"].includes(mode.toLowerCase())) {
      return jsonResp({ detail: `Unsupported mode '${mode}'.` }, 400, cid, fullPath)
    }
    return jsonResp(getIndiaNetworkGeojson(mode), 200, cid, fullPath)
  }

  if (method === "GET" && subPath === "/geospatial/india/anchors") {
    const mode = (req.nextUrl.searchParams.get("mode") || "all").trim().toLowerCase()
    const restResp =
      user.provider === "quick_email"
        ? null
        : await querySupabaseRest(
            `spatial_corridor_anchors?select=anchor_code,state_name,region,transport_mode,latitude,longitude,intensity_kt,provenance_class,synthetic${mode !== "all" ? `&transport_mode=eq.${encodeURIComponent(mode)}` : ""}&order=anchor_code.asc&limit=200`,
            token,
          )
    if (restResp && restResp.ok) {
      const anchors = (await restResp.json()) as unknown[]
      if (Array.isArray(anchors) && anchors.length > 0) {
        return jsonResp(
          {
            source: "database",
            anchors,
            boundary_notice: "PROTOTYPE v0.2 — Synthetic Geospatial Estimates Only.",
          },
          200,
          cid,
          fullPath,
        )
      }
    }
    const fallback = TRANSPORT_HUBS.filter((h) => mode === "all" || h.mode === mode).map((h) => ({
      anchor_code: h.id,
      state_name: h.state,
      transport_mode: h.mode,
      latitude: h.lat,
      longitude: h.lon,
      intensity_kt: h.intensity_kt,
      provenance_class: "ESTIMATED",
      synthetic: true,
    }))
    return jsonResp(
      {
        source: "prototype_registry_fallback",
        anchors: fallback,
        boundary_notice: "PROTOTYPE v0.1 — Synthetic Geospatial Estimates Only.",
      },
      200,
      cid,
      fullPath,
    )
  }

  if (method === "GET" && subPath.startsWith("/geospatial/india/states/")) {
    const stateName = decodeURIComponent(subPath.replace("/geospatial/india/states/", ""))
    const detail = getIndiaStateDetail(stateName)
    if (!detail) {
      return jsonResp({ detail: `State or UT not found: ${stateName}` }, 404, cid, fullPath)
    }
    return jsonResp(detail, 200, cid, fullPath)
  }

  if (method === "GET" && subPath === "/stata/files") {
    return jsonResp([DEMO_STATA_FILENAME], 200, cid, fullPath)
  }

  if (method === "GET" && subPath.startsWith("/stata/files/") && subPath.endsWith("/info")) {
    const filename = decodeURIComponent(
      subPath.slice("/stata/files/".length, -"/info".length),
    )
    if (filename !== DEMO_STATA_FILENAME) {
      return jsonResp({ detail: `Stata file not found: ${filename}` }, 404, cid, fullPath)
    }
    return jsonResp(getDemoStataInfo(), 200, cid, fullPath)
  }

  if (method === "GET" && subPath.startsWith("/stata/files/") && subPath.endsWith("/preview")) {
    const filename = decodeURIComponent(
      subPath.slice("/stata/files/".length, -"/preview".length),
    )
    if (filename !== DEMO_STATA_FILENAME) {
      return jsonResp({ detail: `Stata file not found: ${filename}` }, 404, cid, fullPath)
    }
    const limit = Math.min(100, Math.max(1, Number(req.nextUrl.searchParams.get("limit") || 10)))
    return jsonResp(getDemoStataPreview(limit), 200, cid, fullPath)
  }

  if (subPath.startsWith("/stata/")) {
    return jsonResp(
      {
        detail:
          "Stata .dta binary uploads require attaching the Python FastAPI backend (BACKEND_INTERNAL_URL).",
      },
      501,
      cid,
      fullPath,
    )
  }

  return jsonResp({ detail: `Endpoint ${fullPath} not found.` }, 404, cid, fullPath)
}

export const GET = handleRequest
export const POST = handleRequest
export const PUT = handleRequest
export const DELETE = handleRequest
export const OPTIONS = handleRequest
