import type { Env } from './env'

const JSON_HEADERS: Record<string, string> = { 'content-type': 'application/json; charset=utf-8' }

export function handlePreflight(request: Request, env: Env): Response {
  const origin = request.headers.get('origin') || ''
  const headers: Record<string, string> = {
    'access-control-allow-methods': 'GET, POST, OPTIONS',
    'access-control-allow-headers': 'content-type, authorization, idempotency-key, if-none-match',
    'access-control-max-age': '86400',
    vary: 'origin',
  }
  const allowed = allowedOrigin(origin, env)
  if (!allowed) return new Response(null, { status: 403, headers })
  headers['access-control-allow-origin'] = origin
  headers['access-control-allow-credentials'] = 'true'
  return new Response(null, { status: 204, headers })
}

export function json(
  body: unknown,
  status: number,
  env: Env,
  request: Request,
  extraHeaders: Record<string, string> = {}
): Response {
  const origin = request.headers.get('origin') || ''
  const headers: Record<string, string> = { ...JSON_HEADERS, ...extraHeaders }
  if (allowedOrigin(origin, env)) {
    headers['access-control-allow-origin'] = origin
    headers['access-control-allow-credentials'] = 'true'
    headers['vary'] = 'origin'
  }
  return new Response(JSON.stringify(body), { status, headers })
}

export function allowedOrigin(origin: string, env: Env): boolean {
  if (!origin) return false
  const list = (env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
  return list.includes(origin)
}

export function isPublicProjectRead(pathname: string): boolean {
  return pathname.startsWith('/p/')
}
