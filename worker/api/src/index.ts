/** Projection Finder API Worker entrypoint. Route and domain behavior lives in dedicated modules. */
import type { Env } from './env'
import { json } from './http'
import { dispatch } from './routes/router'
import { recordApiRequest, routeName } from './telemetry'

export type { Env } from './env'

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const startedAt = performance.now()
    const url = new URL(request.url)
    const method = request.method.toUpperCase()
    let response: Response

    try {
      response = await dispatch(request, env, ctx, url, method)
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'internal_error'
      console.error('api_error', { route: routeName(url.pathname), method, message: msg })
      response = json({ ok: false, error: msg }, 500, env, request)
    }

    recordApiRequest(env, request, url.pathname, method, response, performance.now() - startedAt)
    return response
  },
} satisfies ExportedHandler<Env>
