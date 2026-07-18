/** Public conversion-only staging gateway for PF-304 validation. */
import type { Env } from './env'
import { handleConversion, handleDownloadConsume } from './domains/conversions'
import { allowedOrigin, handlePreflight, json } from './http'
import { checkConversionRate } from './security'
import { recordSecurityDenial, routeName } from './telemetry'

export type StagingEnv = Pick<Env,
  | 'ALLOWED_ORIGINS'
  | 'CONVERSION_SERVICE'
  | 'CONVERSION_CREATE_RATE_LIMIT'
  | 'CONVERSION_ACTION_RATE_LIMIT'
  | 'PF302_SERVER_ENABLED'
  | 'PF300_CREATE_ENABLED'
  | 'PF300_UPLOAD_COMPLETE_ENABLED'
  | 'PF300_INSPECTION_ENABLED'
  | 'PF300_SUBMIT_ENABLED'
  | 'PF300_STATUS_ENABLED'
  | 'PF300_RECEIPT_ENABLED'
  | 'PF300_DOWNLOAD_ENABLED'
  | 'PF301_CANCEL_ENABLED'
  | 'PF301_RETRY_ENABLED'
>

const conversionError = (env: StagingEnv, request: Request): Response => json(
  {
    version: '1.0',
    code: 'INTERNAL_ERROR',
    stage: 'create',
    retryable: true,
    userAction: 'retry',
    correlationId: crypto.randomUUID(),
  },
  500,
  env as unknown as Env,
  request,
  { 'cache-control': 'no-store' },
)

const notFound = (env: StagingEnv, request: Request, path: string): Response => json(
  { ok: false, error: 'not_found', path },
  404,
  env as unknown as Env,
  request,
  { 'cache-control': 'no-store' },
)

const rateLimited = (env: StagingEnv, request: Request, correlationId = crypto.randomUUID()): Response => json(
  {
    version: '1.0',
    code: 'PF302_RATE_LIMITED',
    stage: 'create',
    retryable: true,
    userAction: 'retry',
    correlationId,
  },
  429,
  env as unknown as Env,
  request,
  { 'cache-control': 'no-store', 'retry-after': '60' },
)

function exposedPath(pathname: string): boolean {
  return pathname === '/v1/conversions' || pathname.startsWith('/v1/conversions/') || pathname.startsWith('/v1/downloads/')
}

export default {
  async fetch(request: Request, env: StagingEnv, _ctx?: ExecutionContext): Promise<Response> {
    const method = request.method.toUpperCase()
    const url = new URL(request.url)
    const origin = request.headers.get('origin') || ''
    const typedEnv = env as unknown as Env

    // Staging has no public non-conversion routes. Reject a non-empty origin
    // before preflight or route dispatch so an untrusted caller cannot probe it.
    if (origin && !allowedOrigin(origin, typedEnv)) {
      return json({ ok: false, error: 'origin_denied' }, 403, typedEnv, request, { 'cache-control': 'no-store' })
    }
    if (!exposedPath(url.pathname)) return notFound(env, request, url.pathname)
    if (method === 'OPTIONS') return handlePreflight(request, typedEnv)

    const rate = await checkConversionRate(typedEnv, request, url.pathname, method)
    if (rate && !rate.allowed) {
      const correlationId = crypto.randomUUID()
      recordSecurityDenial(routeName(url.pathname), 'rate', 'PF302_RATE_LIMITED', 'none', rate.kind, correlationId)
      return rateLimited(env, request, correlationId)
    }

    try {
      if (url.pathname.startsWith('/v1/downloads/')) {
        if (method !== 'GET') return notFound(env, request, url.pathname)
        return await handleDownloadConsume(request, typedEnv, url)
      }
      return await handleConversion(request, typedEnv, url, method)
    } catch {
      return conversionError(env, request)
    }
  },
} satisfies ExportedHandler<StagingEnv>
