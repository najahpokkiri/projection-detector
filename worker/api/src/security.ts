import type { Env } from './env'

const FEEDBACK_RATE_LIMIT = 10 // per hour per IP
const PROJECT_RATE_LIMIT = 30 // per hour per IP
const AI_RATE_LIMIT = 60 // per hour per IP
const EVENTS_RATE_LIMIT = 120 // per hour per IP
const CONVERSION_CREATE_RATE_LIMIT = 10 // per hour per IP
const CONVERSION_ACTION_RATE_LIMIT = 120 // per hour per IP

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
  if (pathname === '/v1/conversions') return { window: 3600, max: CONVERSION_CREATE_RATE_LIMIT }
  if (/^\/v1\/conversions\/[a-f0-9-]+\/(?:upload-complete|submit|downloads\/[a-f0-9-]+)$/i.test(pathname)) return { window: 3600, max: CONVERSION_ACTION_RATE_LIMIT }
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
