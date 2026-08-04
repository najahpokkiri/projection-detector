/** Projection Finder API Worker entrypoint. Route and domain behavior lives in dedicated modules. */
import type { Env } from './env'
import { json } from './http'
import { dispatch } from './routes/router'
import { recordApiRequest, routeName } from './telemetry'

export type { Env } from './env'

const TELEMETRY_RETENTION_MONTHS = 12

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const startedAt = performance.now()
    const url = new URL(request.url)
    const method = request.method.toUpperCase()
    let response: Response

    try {
      response = await dispatch(request, env, ctx, url, method)
    } catch {
      console.error('api_error', { route: routeName(url.pathname), method, code: 'INTERNAL_ERROR' })
      response = url.pathname.startsWith('/v1/conversions') || url.pathname.startsWith('/v1/downloads/')
        ? json({ version: '1.0', code: 'INTERNAL_ERROR', stage: 'create', retryable: true, userAction: 'retry', correlationId: crypto.randomUUID() }, 500, env, request, { 'cache-control': 'no-store' })
        : json({ ok: false, error: 'internal_error' }, 500, env, request)
    }

    recordApiRequest(env, request, url.pathname, method, response, performance.now() - startedAt)
    return response
  },

  async scheduled(_controller: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(
      env.DB.prepare(
        `DELETE FROM events WHERE created_at < datetime('now', '-${TELEMETRY_RETENTION_MONTHS} months')`
      ).run().catch(() => {})
    )
  },
} satisfies ExportedHandler<Env>
