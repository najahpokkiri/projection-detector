import type { Env } from './env'

export function routeName(pathname: string): string {
  if (pathname.startsWith('/p/')) return 'project_get'
  const known: Record<string, string> = {
    '/health': 'health',
    '/feedback': 'feedback',
    '/feedback/stats': 'feedback_stats',
    '/events': 'events',
    '/events/stats': 'events_stats',
    '/project': 'project_create',
    '/ai/explain': 'ai_explain',
  }
  if (known[pathname]) return known[pathname]
  if (/\.(env|git|php)|wp-|wordpress/i.test(pathname)) return 'scanner_probe'
  return 'not_found'
}

export function recordApiRequest(
  env: Env,
  request: Request,
  pathname: string,
  method: string,
  response: Response,
  durationMs: number
): void {
  const status = response.status
  const duplicate = response.headers.get('x-pf-event-duplicate') === 'true'
  if (duplicate) return

  const cf = (request as Request & { cf?: Record<string, unknown> }).cf ?? {}
  const route = routeName(pathname)
  const country = typeof cf.country === 'string' ? cf.country : ''
  const colo = typeof cf.colo === 'string' ? cf.colo : ''
  const statusClass = `${Math.floor(status / 100)}xx`
  const correlationId = response.headers.get('x-pf-correlation-id') || ''
  const synthetic = response.headers.get('x-pf-synthetic') === 'true'
  env.ANALYTICS.writeDataPoint({
    indexes: [route],
    blobs: [method, route, statusClass, country, colo, correlationId, synthetic ? 'synthetic' : ''],
    doubles: [status, Math.round(durationMs * 100) / 100, 1],
  })
  console.log('api_request', {
    route,
    method,
    status,
    duration_ms: Math.round(durationMs * 100) / 100,
    country,
    colo,
    ray_id: request.headers.get('cf-ray') ?? '',
    correlation_id: correlationId,
    synthetic,
  })
}
