import type { Env } from './env'

const FEEDBACK_RATE_LIMIT = 10 // per hour per IP
const PROJECT_RATE_LIMIT = 30 // per hour per IP
const AI_RATE_LIMIT = 60 // per hour per IP
const EVENTS_RATE_LIMIT = 120 // per hour per IP
export type ConversionRateClass = 'create' | 'action'

export function normalizeCorrelationId(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const correlationId = value.trim()
  return /^[A-Za-z0-9][A-Za-z0-9_-]{7,79}$/.test(correlationId) ? correlationId : null
}

export function rateLimitFor(pathname: string): { window: number; max: number } | null {
  if (pathname === '/feedback') return { window: 3600, max: FEEDBACK_RATE_LIMIT }
  if (pathname === '/project') return { window: 3600, max: PROJECT_RATE_LIMIT }
  if (pathname === '/ai/explain') return { window: 3600, max: AI_RATE_LIMIT }
  if (pathname === '/events') return { window: 3600, max: EVENTS_RATE_LIMIT }
  return null
}

export async function checkRate(
  env: Env,
  request: Request,
  window: number,
  max: number
): Promise<boolean> {
  const ip = clientIp(request) || 'unknown'
  const bucket = `${ip}:${Math.floor(Date.now() / (window * 1000))}`
  const key = `rl:${rateLimitForPath(request.url)}:${await sha1(bucket)}`
  const cur = Number(await env.FEEDBACK.get(key)) || 0
  if (cur >= max) return false
  await env.FEEDBACK.put(key, String(cur + 1), { expirationTtl: window + 10 })
  return true
}

export function clientIp(request: Request): string | null {
  const cf = (request as Request & { cf?: Record<string, unknown> }).cf
  if (cf && typeof cf === 'object' && typeof cf.ip === 'string') return cf.ip
  return request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || null
}

function conversionClientIp(request: Request): string | null {
  const value = request.headers.get('cf-connecting-ip')?.trim()
  return value && value.length <= 128 ? value : null
}

export function conversionRateClass(pathname: string, method: string): ConversionRateClass | null {
  if (pathname === '/v1/conversions' && method === 'POST') return 'create'
  const conversion = /^\/v1\/conversions\/[a-f0-9-]+(?:\/(?:upload-complete|inspection|submit|cancel|retry|receipt|downloads\/[a-f0-9-]+))?$/i
  const download = /^\/v1\/downloads\/[a-f0-9]{64}$/i
  if (!conversion.test(pathname) && !download.test(pathname)) return null
  if (pathname.endsWith('/inspection') || pathname.endsWith('/upload-complete') || pathname.endsWith('/submit')) return 'create'
  return 'action'
}

async function conversionRateKey(request: Request): Promise<string | null> {
  // Admission runs before ownership validation, so attacker-supplied bearer
  // values must never create new buckets. Cloudflare supplies this header.
  const identity = conversionClientIp(request)
  if (!identity) return null
  return sha256(identity)
}

/** Cloudflare Rate Limiting provides bounded, non-KV admission for conversion routes. */
export async function checkConversionRate(env: Env, request: Request, pathname: string, method: string): Promise<{ allowed: boolean; kind: ConversionRateClass } | null> {
  const kind = conversionRateClass(pathname, method)
  if (!kind) return null
  const key = await conversionRateKey(request)
  if (!key) return { allowed: false, kind }
  const binding = kind === 'create' ? env.CONVERSION_CREATE_RATE_LIMIT : env.CONVERSION_ACTION_RATE_LIMIT
  try {
    return { allowed: (await binding.limit({ key })).success, kind }
  } catch {
    return { allowed: false, kind }
  }
}

export function requestOrigin(request: Request): string | null {
  return request.headers.get('origin')
}

function rateLimitForPath(rawUrl: string): string {
  try {
    return new URL(rawUrl).pathname.replace('/', '_')
  } catch {
    return '_'
  }
}

async function sha1(input: string): Promise<string> {
  const data = new TextEncoder().encode(input)
  const hash = await crypto.subtle.digest('SHA-1', data)
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

async function sha256(input: string): Promise<string> {
  const data = new TextEncoder().encode(input)
  const hash = await crypto.subtle.digest('SHA-256', data)
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('')
}
