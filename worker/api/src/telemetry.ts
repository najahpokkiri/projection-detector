import type { Env } from './env'

/** Only structured, non-identifying denial facts may cross a Worker boundary. */
export function recordSecurityDenial(route: string, stage: string, code: string, sizeClass = 'none', cap = '', correlationId = ''): void {
  console.warn('pf_security_denial', { route, stage, code, size_class: sizeClass, cap, correlation_id: correlationId })
}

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
  if (pathname === '/v1/conversions') return 'conversion_create'
  if (/^\/v1\/conversions\/[a-f0-9-]+\/upload-complete$/i.test(pathname)) return 'conversion_upload_complete'
  if (/^\/v1\/conversions\/[a-f0-9-]+\/inspection$/i.test(pathname)) return 'conversion_inspection'
  if (/^\/v1\/conversions\/[a-f0-9-]+\/submit$/i.test(pathname)) return 'conversion_submit'
  if (/^\/v1\/conversions\/[a-f0-9-]+\/receipt$/i.test(pathname)) return 'conversion_receipt'
  if (/^\/v1\/conversions\/[a-f0-9-]+\/downloads\/[a-f0-9-]+$/i.test(pathname)) return 'conversion_download_issue'
  if (/^\/v1\/conversions\/[a-f0-9-]+$/i.test(pathname)) return 'conversion_status'
  if (/^\/v1\/downloads\/[a-f0-9]{64}$/i.test(pathname)) return 'conversion_download_consume'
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
