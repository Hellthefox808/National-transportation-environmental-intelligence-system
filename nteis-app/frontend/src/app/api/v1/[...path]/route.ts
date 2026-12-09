import { randomUUID } from "node:crypto"
import { NextRequest, NextResponse } from "next/server"
import {
  getSupabaseConfig,
  querySupabaseRest,
  recordAuditEvent,
  redactSensitiveText,
  resolveUserProfile,
  VerifiedUser,
  verifySupabaseJwt,
} from "@/lib/serverless/auth"
import {
  ALERT_BOUNDARY_NOTICE,
  ALLOWED_SYNTHETIC_DATASETS,
  calculateEmission,
  calculateEvGrid,
  DEFAULT_ALERT_RULES,
  EMISSION_BOUNDARY_NOTICE,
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
  if (!verified) return null
  const user = await resolveUserProfile(verified, token)
  if (!user) return null
  return { user, token }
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
  token: string,
  mode?: string | null,
  pollutant?: string | null,
  reportingPeriod?: string | null,
  limit = 100,
  offset = 0,
): Promise<Array<Record<string, unknown>>> {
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
    const resp = await fetch(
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
    const supaJson = (await resp.json().catch(() => ({}))) as Record<string, unknown>
    if (!resp.ok) {
      const errCode = String(supaJson.error_code || "")
      const msg = String(
        supaJson.msg ||
          supaJson.error_description ||
          supaJson.message ||
          "Supabase signup rejected.",
      )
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
    return jsonResp(
      {
        access_token: accessToken,
        token_type: "bearer",
        requires_email_confirmation: !accessToken,
        already_registered: emptyIdentities,
        auth_provider: "supabase",
        user: {
          id: supaUser.id || null,
          email,
          username: username || email,
          full_name: fullName || null,
          role: "viewer",
        },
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
    const resp = await fetch(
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
    if (!resp.ok) {
      const supaJson = (await resp.json().catch(() => ({}))) as Record<string, unknown>
      const errCode = String(supaJson.error_code || "")
      const msg = String(
        supaJson.msg || supaJson.error_description || supaJson.message || "Unable to resend link.",
      )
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
    const resp = await fetch(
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
    if (resp.status === 429) {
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
    const resp = await fetch(`${supa.url}/auth/v1/verify`, {
      method: "POST",
      headers: {
        apikey: supa.publishableKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ token_hash: tokenHash, type: otpType }),
      cache: "no-store",
    })
    const supaJson = (await resp.json().catch(() => ({}))) as Record<string, unknown>
    if (!resp.ok) {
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
    const resp = await fetch(`${supa.url}/auth/v1/token?grant_type=password`, {
      method: "POST",
      headers: {
        apikey: supa.publishableKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ email, password }),
      cache: "no-store",
    })
    const supaJson = (await resp.json().catch(() => ({}))) as Record<string, unknown>
    if (!resp.ok) {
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
    const resp = await fetch(`${supa.url}/auth/v1/token?grant_type=refresh_token`, {
      method: "POST",
      headers: {
        apikey: supa.publishableKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ refresh_token: refreshToken }),
      cache: "no-store",
    })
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
      await recordAuditEvent(authOpt.token, authOpt.user, {
        action: "auth.logout",
        resourceType: "user_profile",
        resourceId: authOpt.user.sub,
        details: { provider: authOpt.user.provider },
        userAgent,
      })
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
    const resp = await fetch(`${supa.url}/auth/v1/user`, {
      method: "PUT",
      headers: {
        apikey: supa.publishableKey,
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ password: nextPassword }),
      cache: "no-store",
    })
    if (!resp.ok) {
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

    const restResp = await querySupabaseRest(`emission_factors?${params.toString()}`, token)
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
    const rows = await fetchUserRecords(token, mode, pollutant, period, limit, offset)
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
    const rows = await fetchUserRecords(token, mode, null, null, 500, 0)
    return jsonResp(summarizeRecords(rows), 200, cid, fullPath)
  }

  if (method === "POST" && subPath === "/emissions/synthetic/generate") {
    if (!hasRole(user, "analyst")) {
      return jsonResp({ detail: "Insufficient permissions." }, 403, cid, fullPath)
    }
    return jsonResp(
      {
        generated: true,
        record_count: 15,
        breakdown: { road: 5, aviation: 5, maritime: 5 },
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
    const restResp = await querySupabaseRest(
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
    const dbResp = await querySupabaseRest(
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
    const resp = await querySupabaseRest(
      "alert_events?select=*&order=created_at.desc&limit=50",
      token,
    )
    const rows = resp && resp.ok ? ((await resp.json()) as unknown[]) : []
    return jsonResp(Array.isArray(rows) ? rows : [], 200, cid, fullPath)
  }

  if (method === "GET" && subPath === "/reports/summary") {
    const mode = req.nextUrl.searchParams.get("mode")
    const rows = await fetchUserRecords(token, mode, null, null, 500, 0)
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
    const rows = await fetchUserRecords(token, mode, null, null, 500, 0)
    await recordAuditEvent(token, user, {
      action: "report.exported",
      resourceType: "report",
      resourceId: format,
      details: { format, mode: mode || "all", row_count: rows.length },
      userAgent,
    })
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
    const restResp = await querySupabaseRest(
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

  if (subPath.startsWith("/stata/")) {
    return jsonResp(
      {
        detail:
          "Stata .dta binary parsing requires attaching the Python FastAPI backend (BACKEND_INTERNAL_URL).",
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
