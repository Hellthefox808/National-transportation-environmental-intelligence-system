import { webcrypto } from "node:crypto"

export interface VerifiedUser {
  id: string
  sub: string
  username: string
  role: "viewer" | "analyst" | "auditor" | "administrator"
  provider: "supabase_jwks"
}

const ALLOWED_ROLES = new Set(["viewer", "analyst", "auditor", "administrator"])
const JWKS_TTL_MS = 300_000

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
