import { Container } from '@cloudflare/containers'

interface Env {
  GDAL_POC: DurableObjectNamespace<GdalPocContainer>
  PF101_INTERNAL_TOKEN: string
}

type Command = { trace_id: string; action: 'gdal-version' | 'delay'; delay_ms?: number; timeout_ms?: number; cancel_after_ms?: number; argv?: unknown; command?: unknown }

export class GdalPocContainer extends Container {
  defaultPort = 8080
  sleepAfter = '5m'
  enableInternet = false
}

const trace = /^pf101-[a-f0-9-]{8,80}$/
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } })
const log = (event: string, trace_id: string, extra: Record<string, unknown> = {}) => console.log(JSON.stringify({ pf101: event, trace_id, ...extra }))

function command(input: unknown): Command | Response {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return json(400, { error: 'PF101_INVALID_REQUEST' })
  const value = input as Command
  if (!trace.test(value.trace_id ?? '')) return json(400, { error: 'PF101_INVALID_TRACE' })
  if (value.argv !== undefined || value.command !== undefined) return json(400, { error: 'PF101_ARGUMENTS_NOT_ACCEPTED' })
  if (value.action !== 'gdal-version' && value.action !== 'delay') return json(400, { error: 'PF101_ACTION_NOT_ALLOWED' })
  for (const field of ['delay_ms', 'timeout_ms', 'cancel_after_ms'] as const) {
    if (value[field] !== undefined && (!Number.isInteger(value[field]) || value[field]! < 0 || value[field]! > 3_000)) return json(400, { error: 'PF101_INVALID_LIMIT' })
  }
  return value
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method !== 'POST' || request.headers.get('x-pf101-internal-token') !== env.PF101_INTERNAL_TOKEN) return json(401, { error: 'PF101_INTERNAL_UNAUTHORIZED' })
    let parsed: unknown
    try { parsed = await request.json() } catch { return json(400, { error: 'PF101_INVALID_REQUEST' }) }
    const input = command(parsed)
    if (input instanceof Response) return input
    const timeout_ms = input.timeout_ms ?? 250
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort('timeout'), timeout_ms)
    const cancellation = input.cancel_after_ms === undefined ? undefined : setTimeout(() => controller.abort('cancelled'), input.cancel_after_ms)
    const abortRequest = () => controller.abort('cancelled')
    request.signal.addEventListener('abort', abortRequest, { once: true })
    try {
      log('service-binding-received', input.trace_id)
      const container = env.GDAL_POC.getByName('pf101-singleton')
      await container.startAndWaitForPorts()
      const response = await container.fetch(new Request('http://gdal-poc/v1/execute', {
        method: 'POST', headers: { 'content-type': 'application/json', 'x-pf101-trace-id': input.trace_id }, body: JSON.stringify(input), signal: controller.signal,
      }))
      if (!response.ok) return json(response.status >= 400 && response.status < 500 ? response.status : 502, { error: 'PF101_CONTAINER_REJECTED' })
      const body = await response.json() as { trace_id?: string }
      if (body.trace_id !== input.trace_id) return json(502, { error: 'PF101_TRACE_MISMATCH' })
      log('container-response', input.trace_id)
      return json(200, body)
    } catch {
      const error = controller.signal.reason === 'timeout' ? 'PF101_CONTAINER_TIMEOUT' : 'PF101_REQUEST_CANCELLED'
      const status = error === 'PF101_CONTAINER_TIMEOUT' ? 504 : 499
      log('container-error', input.trace_id, { error })
      return json(status, { error })
    } finally {
      clearTimeout(timeout)
      if (cancellation) clearTimeout(cancellation)
      request.signal.removeEventListener('abort', abortRequest)
    }
  },
}
