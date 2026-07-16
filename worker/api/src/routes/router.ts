import { handleAiExplain } from '../domains/ai'
import { handleEvent, handleEventStats } from '../domains/events'
import { handleFeedback, handleFeedbackStats } from '../domains/feedback'
import { handleGetProject, handleProject } from '../domains/projects'
import { handleConversion, handleDownloadConsume } from '../domains/conversions'
import type { Env } from '../env'
import { allowedOrigin, handlePreflight, isPublicProjectRead, json } from '../http'
import { checkConversionRate, checkRate, rateLimitFor } from '../security'
import { recordSecurityDenial, routeName } from '../telemetry'

export async function dispatch(
  request: Request,
  env: Env,
  ctx: ExecutionContext,
  url: URL,
  method: string
): Promise<Response> {
  const origin = request.headers.get('origin') || ''
  if (origin && !isPublicProjectRead(url.pathname) && !allowedOrigin(origin, env)) {
    return json({ ok: false, error: 'origin_denied' }, 403, env, request)
  }
  if (method === 'OPTIONS') return handlePreflight(request, env)
  if (url.pathname === '/health' && method === 'GET') {
    return json({ ok: true, ts: Date.now(), model: env.DEFAULT_AI_MODEL }, 200, env, request)
  }

  if (method === 'POST') {
    const limit = rateLimitFor(url.pathname)
    if (limit && !(await checkRate(env, request, limit.window, limit.max))) {
      return json(
        { ok: false, error: 'rate_limited', retry_after: limit.window },
        429,
        env,
        request
      )
    }
  }

  if (url.pathname.startsWith('/v1/conversions') || url.pathname.startsWith('/v1/downloads/')) {
    const rate = await checkConversionRate(env, request, url.pathname, method)
    if (rate && !rate.allowed) {
      const correlationId = crypto.randomUUID()
      recordSecurityDenial(routeName(url.pathname), 'rate', 'PF302_RATE_LIMITED', 'none', rate.kind, correlationId)
      return json({ version: '1.0', code: 'PF302_RATE_LIMITED', stage: 'create', retryable: true, userAction: 'retry', correlationId }, 429, env, request, { 'cache-control': 'no-store', 'retry-after': '60' })
    }
  }

  if (url.pathname === '/feedback' && method === 'POST') return handleFeedback(request, env, ctx)
  if (url.pathname === '/feedback/stats' && method === 'GET')
    return handleFeedbackStats(request, env)
  if (url.pathname === '/events' && method === 'POST') return handleEvent(request, env)
  if (url.pathname === '/events/stats' && method === 'GET') return handleEventStats(request, env)
  if (url.pathname === '/project' && method === 'POST') return handleProject(request, env, ctx)
  if (url.pathname.startsWith('/p/') && method === 'GET') return handleGetProject(request, env, url)
  if (url.pathname === '/ai/explain' && method === 'POST') return handleAiExplain(request, env)
  if (url.pathname.startsWith('/v1/conversions')) return handleConversion(request, env, url, method)
  if (url.pathname.startsWith('/v1/downloads/') && method === 'GET') return handleDownloadConsume(request, env, url)
  return json({ ok: false, error: 'not_found', path: url.pathname }, 404, env, request)
}
