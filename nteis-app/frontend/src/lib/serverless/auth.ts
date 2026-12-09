import { createHash, createHmac, timingSafeEqual, webcrypto } from "node:crypto"

export interface VerifiedUser {
  id: string
  sub: string
  username: string
  role: "viewer" | "analyst" | "auditor" | "administrator"
  provider: "supabase_jwks" | "quick_email"
}

const URI_CREDENTIAL_RE = /([a-zA-Z][a-zA-Z0-9+.-]*:\/\/[^:\s/@]+:)([^@\s/]+)(@)/g
const BEARER_TOKEN_RE = /(Bearer\s+)[A-Za-z0-9._-]+/gi
const SECRET_PREFIX_RE = /\b(sbp_|sb_secret_|ghp_|AKIA)[A-Za-z0-9_-]{8,}\b/g

export function redactSensitiveText(value: string): string {
  if (!value) return value
  return value
    .replace(URI_CREDENTIAL_RE, "$1[REDACTED]$3")
    .replace(BEARER_TOKEN_RE, "$1[REDACTED]")
    .replace(SECRET_PREFIX_RE, "$1[REDACTED]")
}

const ALLOWED_ROLES = new Set(["viewer", "analyst", "auditor", "administrator"])
const JWKS_TTL_MS = 300_000
const QUICK_JWT_ISS = "nteis-quick"
const QUICK_JWT_AUD = "nteis-quick"
const QUICK_ACCESS_TTL_SEC = 4 * 60 * 60
const QUICK_REFRESH_TTL_SEC = 7 * 24 * 60 * 60

export function isQuickEmailLoginEnabled(): boolean {
  const raw = (
    process.env.QUICK_EMAIL_LOGIN ??
    process.env.NEXT_PUBLIC_QUICK_EMAIL_LOGIN ??
    "true"
  )
    .trim()
    .toLowerCase()
  return raw !== "false" && raw !== "0" && raw !== "off" && raw !== "no"
}

function getQuickEmailSigningSecret(): string {
  const explicit = (
    process.env.NTEIS_QUICK_AUTH_SECRET ||
    process.env.AUTH_SESSION_SECRET ||
    ""
  ).trim()
  if (explicit) return explicit
  const cfg = getSupabaseConfig()
  const seed = `${process.env.VERCEL_PROJECT_ID || "local"}:${cfg.url || "nteis"}:${cfg.publishableKey || "proto"}:nteis-quick-v1`
  return createHash("sha256").update(seed).digest("hex")
}

export function deterministicQuickUserId(email: string): string {
  const hex = createHash("sha256")
    .update(`nteis-quick-email:${email.trim().toLowerCase()}`)
    .digest("hex")
  const part3 = `4${hex.slice(13, 16)}`
  const variantNibble = ((parseInt(hex[16], 16) & 0x3) | 0x8).toString(16)
  const part4 = `${variantNibble}${hex.slice(17, 20)}`
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${part3}-${part4}-${hex.slice(20, 32)}`
}

function encodeBase64UrlJson(value: Record<string, unknown>): string {
  return Buffer.from(JSON.stringify(value), "utf8").toString("base64url")
}

export function signQuickEmailJwt(
  email: string,
  kind: "access" | "refresh" = "access",
): string {
  const cleanEmail = email.trim().toLowerCase()
  const sub = deterministicQuickUserId(cleanEmail)
  const now = Math.floor(Date.now() / 1000)
  const ttl = kind === "access" ? QUICK_ACCESS_TTL_SEC : QUICK_REFRESH_TTL_SEC
  const headerB64 = encodeBase64UrlJson({ alg: "HS256", typ: "JWT" })
  const payloadB64 = encodeBase64UrlJson({
    iss: QUICK_JWT_ISS,
    aud: QUICK_JWT_AUD,
    typ: kind === "access" ? "quick_email" : "quick_refresh",
    provider: "quick_email",
    sub,
    email: cleanEmail,
    username: cleanEmail,
    role: "analyst",
    iat: now,
    exp: now + ttl,
  })
  const signingInput = `${headerB64}.${payloadB64}`
  const sigB64 = createHmac("sha256", getQuickEmailSigningSecret())
    .update(signingInput)
    .digest("base64url")
  return `${signingInput}.${sigB64}`
}

export function verifyQuickEmailJwt(
  token: string,
  expectedTyp: "quick_email" | "quick_refresh" = "quick_email",
): VerifiedUser | null {
  if (!isQuickEmailLoginEnabled()) return null
  const parts = token.split(".")
  if (parts.length !== 3) return null

  const header = decodeJsonSegment<{ alg?: string }>(parts[0])
  const payload = decodeJsonSegment<Record<string, unknown>>(parts[1])
  if (!header || !payload) return null
  if (String(header.alg || "").toUpperCase() !== "HS256") return null
  if (payload.iss !== QUICK_JWT_ISS || payload.aud !== QUICK_JWT_AUD) return null
  if (payload.typ !== expectedTyp) return null

  const exp = Number(payload.exp || 0)
  if (!Number.isFinite(exp) || Date.now() >= exp * 1000) return null

  const sub = String(payload.sub || "").trim()
  if (!sub) return null

  const signingInput = `${parts[0]}.${parts[1]}`
  const expectedSig = createHmac("sha256", getQuickEmailSigningSecret())
    .update(signingInput)
    .digest()
  let actualSig: Uint8Array
  try {
    actualSig = decodeBase64Url(parts[2])
  } catch {
    return null
  }
  if (actualSig.length !== expectedSig.length) return null
  if (!timingSafeEqual(Buffer.from(actualSig), expectedSig)) return null

  const roleCandidate = String(payload.role || "analyst").trim().toLowerCase()
  const role: VerifiedUser["role"] = ALLOWED_ROLES.has(roleCandidate)
    ? (roleCandidate as VerifiedUser["role"])
    : "analyst"

  return {
    id: sub,
    sub,
    username: String(payload.email || payload.username || sub),
    role,
    provider: "quick_email",
  }
}

interface CachedJwks {
  fetchedAt: number
  keys: JsonWebKeyWithKid[]
}

interface JsonWebKeyWithKid extends JsonWebKey {
  kid?: string
  alg?: string
}

const jwksCache = new Map<string, CachedJwks>()

export function getSupabaseConfig() {
  const url = (
    process.env.SUPABASE_URL ||
    process.env.NEXT_PUBLIC_SUPABASE_URL ||
    ""
  )
    .trim()
    .replace(/\/+$/, "")
  const publishableKey = (
    process.env.SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    ""
  ).trim()
  const jwksUrl = (
    process.env.AUTH_JWKS_URL ||
    (url ? `${url}/auth/v1/.well-known/jwks.json` : "")
  ).trim()

  return {
    configured: Boolean(url && publishableKey),
    url,
    publishableKey,
    jwksUrl,
  }
}

function decodeBase64Url(input: string): Uint8Array {
  const padded = input.replace(/-/g, "+").replace(/_/g, "/")
  const padLen = (4 - (padded.length % 4)) % 4
  const b64 = padded + "=".repeat(padLen)
  return new Uint8Array(Buffer.from(b64, "base64"))
}

function decodeJsonSegment<T>(segment: string): T | null {
  try {
    const raw = Buffer.from(decodeBase64Url(segment)).toString("utf8")
    return JSON.parse(raw) as T
  } catch {
    return null
  }
}

async function fetchJwks(
  jwksUrl: string,
  forceRefresh = false,
): Promise<JsonWebKeyWithKid[]> {
  const now = Date.now()
  const cached = jwksCache.get(jwksUrl)
  if (!forceRefresh && cached && now - cached.fetchedAt < JWKS_TTL_MS) {
    return cached.keys
  }
  const resp = await fetch(jwksUrl, { cache: "no-store" })
  if (!resp.ok) {
    throw new Error(`JWKS HTTP ${resp.status}`)
  }
  const data = (await resp.json()) as { keys?: JsonWebKeyWithKid[] }
  const keys = Array.isArray(data.keys) ? data.keys : []
  jwksCache.set(jwksUrl, { fetchedAt: now, keys })
  return keys
}

function resolveRole(claims: Record<string, unknown>): VerifiedUser["role"] {
  const appMeta = claims.app_metadata
  if (appMeta && typeof appMeta === "object") {
    const candidate = String((appMeta as Record<string, unknown>).role || "")
      .trim()
      .toLowerCase()
    if (ALLOWED_ROLES.has(candidate)) {
      return candidate as VerifiedUser["role"]
    }
  }
  return "viewer"
}

export async function verifySupabaseJwt(token: string): Promise<VerifiedUser | null> {
  const cfg = getSupabaseConfig()
  if (!cfg.jwksUrl) return null

  const parts = token.split(".")
  if (parts.length !== 3) return null

  const header = decodeJsonSegment<{ alg?: string; kid?: string }>(parts[0])
  const payload = decodeJsonSegment<Record<string, unknown>>(parts[1])
  if (!header || !payload) return null

  const alg = String(header.alg || "").toUpperCase()
  if (alg !== "ES256" && alg !== "RS256") return null

  const exp = Number(payload.exp || 0)
  if (!Number.isFinite(exp) || Date.now() >= exp * 1000) return null

  const aud = payload.aud
  const audValid =
    aud === "authenticated" ||
    (Array.isArray(aud) && aud.includes("authenticated"))
  if (!audValid) return null

  const sub = String(payload.sub || "").trim()
  if (!sub) return null

  let keys: JsonWebKeyWithKid[]
  try {
    keys = await fetchJwks(cfg.jwksUrl)
  } catch {
    return null
  }

  const pickKey = (list: JsonWebKeyWithKid[]) =>
    header.kid
      ? list.find((k) => k.kid === header.kid)
      : list.length === 1
        ? list[0]
        : undefined

  let jwk = pickKey(keys)
  if (!jwk && header.kid) {
    try {
      keys = await fetchJwks(cfg.jwksUrl, true)
      jwk = pickKey(keys)
    } catch {
      return null
    }
  }
  if (!jwk) return null

  try {
    const subtle = webcrypto.subtle
    const importAlg =
      alg === "ES256"
        ? { name: "ECDSA", namedCurve: "P-256" }
        : { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }
    const verifyAlg =
      alg === "ES256"
        ? { name: "ECDSA", hash: "SHA-256" }
        : { name: "RSASSA-PKCS1-v1_5" }

    const cryptoKey = await subtle.importKey(
      "jwk",
      jwk as JsonWebKey,
      importAlg,
      false,
      ["verify"],
    )
    const signingInput = new TextEncoder().encode(`${parts[0]}.${parts[1]}`)
    const signature = decodeBase64Url(parts[2])
    const ok = await subtle.verify(verifyAlg, cryptoKey, signature, signingInput)
    if (!ok) return null

    return {
      id: sub,
      sub,
      username: String(payload.email || sub),
      role: resolveRole(payload),
      provider: "supabase_jwks",
    }
  } catch {
    return null
  }
}

export async function querySupabaseRest(
  tablePath: string,
  token: string,
  init: RequestInit = {},
): Promise<Response | null> {
  const cfg = getSupabaseConfig()
  if (!cfg.configured) return null
  const url = `${cfg.url}/rest/v1/${tablePath}`
  const headers = new Headers(init.headers)
  headers.set("apikey", cfg.publishableKey)
  headers.set("Authorization", `Bearer ${token}`)
  if (!headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json")
  }
  try {
    return await fetch(url, { ...init, headers, cache: "no-store" })
  } catch {
    return null
  }
}

export async function resolveUserProfile(
  verified: VerifiedUser,
  token: string,
): Promise<VerifiedUser | null> {
  const resp = await querySupabaseRest(
    `user_profiles?id=eq.${encodeURIComponent(verified.sub)}&select=role,username,is_active&limit=1`,
    token,
  )
  if (!resp || !resp.ok) return verified
  const rows = (await resp.json().catch(() => [])) as Array<{
    role?: string
    username?: string | null
    is_active?: boolean
  }>
  if (!Array.isArray(rows) || rows.length === 0) return verified
  const row = rows[0]
  if (row.is_active === false) {
    return null
  }
  const dbRole = String(row.role || "").trim().toLowerCase()
  const resolvedRole =
    verified.role === "viewer" && ALLOWED_ROLES.has(dbRole)
      ? (dbRole as VerifiedUser["role"])
      : verified.role
  const resolvedUsername =
    row.username && row.username.trim() ? row.username.trim() : verified.username
  return {
    ...verified,
    username: resolvedUsername,
    role: resolvedRole,
  }
}

export type AllowedAuditAction =
  | "auth.supabase_login"
  | "auth.supabase_verify"
  | "auth.password_updated"
  | "auth.token_refreshed"
  | "auth.logout"
  | "emission_record.create"
  | "alert_event.triggered"
  | "report.exported"

export async function recordAuditEvent(
  token: string,
  user: VerifiedUser,
  entry: {
    action: AllowedAuditAction
    resourceType: string
    resourceId?: string | null
    details?: Record<string, unknown>
    userAgent?: string | null
  },
): Promise<void> {
  try {
    const resp = await querySupabaseRest("audit_logs", token, {
      method: "POST",
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify({
        actor_user_id: user.sub,
        actor_id: user.username.slice(0, 100),
        action: entry.action,
        resource_type: entry.resourceType.slice(0, 50),
        resource_id: entry.resourceId ? entry.resourceId.slice(0, 100) : null,
        details: entry.details ?? {},
        user_agent: entry.userAgent ? redactSensitiveText(entry.userAgent).slice(0, 240) : null,
      }),
    })
    if (resp && !resp.ok) {
      console.warn(
        JSON.stringify({
          event: "audit_insert_failed",
          action: entry.action,
          status: resp.status,
        }),
      )
    }
  } catch (err) {
    console.warn(
      JSON.stringify({
        event: "audit_insert_error",
        action: entry.action,
        error: redactSensitiveText(err instanceof Error ? err.message : "unknown"),
      }),
    )
  }
}
