import { describe, expect, it, vi } from 'vitest'
import staging, { type StagingEnv } from './staging'

const context = { waitUntil() {}, passThroughOnException() {} } as unknown as ExecutionContext

function environment(overrides: Record<string, unknown> = {}) {
  const calls: Request[] = []
  const limits: string[] = []
  const env = {
    ALLOWED_ORIGINS: 'https://projectionfinder.com,http://localhost:5173',
    PF302_SERVER_ENABLED: '1',
    PF300_CREATE_ENABLED: '1',
    PF300_UPLOAD_COMPLETE_ENABLED: '1',
    PF300_INSPECTION_ENABLED: '1',
    PF300_SUBMIT_ENABLED: '1',
    PF300_STATUS_ENABLED: '1',
    PF300_RECEIPT_ENABLED: '1',
    PF300_DOWNLOAD_ENABLED: '1',
    PF301_CANCEL_ENABLED: '1',
    PF301_RETRY_ENABLED: '1',
    CONVERSION_CREATE_RATE_LIMIT: { async limit({ key }: { key: string }) { limits.push(key); return { success: true } } },
    CONVERSION_ACTION_RATE_LIMIT: { async limit({ key }: { key: string }) { limits.push(key); return { success: true } } },
    CONVERSION_SERVICE: {
      async fetch(input: RequestInfo | URL, init?: RequestInit) {
        calls.push(new Request(input, init))
        return new Response(JSON.stringify({ ok: true }), { status: 201, headers: { 'content-type': 'application/json' } })
      },
    },
    ...overrides,
  } as unknown as StagingEnv
  return { env, calls, limits }
}

describe('PF-304 public staging gateway', () => {
  it('denies an untrusted origin before dispatch', async () => {
    const { env, calls } = environment()
    const response = await staging.fetch(new Request('https://api.staging.projectionfinder.com/v1/conversions', {
      method: 'POST',
      headers: { origin: 'https://attacker.example', 'content-type': 'application/json', 'cf-connecting-ip': '192.0.2.1' },
      body: '{}',
    }), env, context)
    expect(response.status).toBe(403)
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(calls).toHaveLength(0)
  })

  it('keeps non-conversion paths unavailable for every method, including preflight', async () => {
    const { env, calls } = environment()
    const response = await staging.fetch(new Request('https://api.staging.projectionfinder.com/health', {
      method: 'OPTIONS',
      headers: { origin: 'https://projectionfinder.com', 'access-control-request-method': 'GET' },
    }), env, context)
    expect(response.status).toBe(404)
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(calls).toHaveLength(0)
  })

  it('confines routes and marks unknown responses no-store', async () => {
    const { env, calls } = environment()
    const response = await staging.fetch(new Request('https://api.staging.projectionfinder.com/health'), env, context)
    expect(response.status).toBe(404)
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(calls).toHaveLength(0)
  })

  it('serves credentialed CORS preflight for an allowed origin', async () => {
    const { env } = environment()
    const response = await staging.fetch(new Request('https://api.staging.projectionfinder.com/v1/conversions', {
      method: 'OPTIONS',
      headers: { origin: 'https://projectionfinder.com', 'access-control-request-method': 'POST' },
    }), env, context)
    expect(response.status).toBe(204)
    expect(response.headers.get('access-control-allow-origin')).toBe('https://projectionfinder.com')
    expect(response.headers.get('access-control-allow-credentials')).toBe('true')
  })

  it('delegates conversion requests to the staging service binding', async () => {
    const { env, calls } = environment()
    const response = await staging.fetch(new Request('https://api.staging.projectionfinder.com/v1/conversions', {
      method: 'POST',
      headers: { origin: 'https://projectionfinder.com', 'content-type': 'application/json', 'cf-connecting-ip': '192.0.2.1' },
      body: '{}',
    }), env, context)
    expect(response.status).toBe(201)
    expect(calls).toHaveLength(1)
    expect(calls[0].url).toBe('https://conversion.internal/internal/pf300')
    expect(await calls[0].json()).toMatchObject({ version: 'pf-300-v1', route: 'create' })
  })

  it('returns the PF302 rate-limit contract and does not delegate', async () => {
    const { env, calls } = environment({
      CONVERSION_CREATE_RATE_LIMIT: { async limit() { return { success: false } } },
    })
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const response = await staging.fetch(new Request('https://api.staging.projectionfinder.com/v1/conversions', {
      method: 'POST',
      headers: { origin: 'https://projectionfinder.com', 'content-type': 'application/json', 'cf-connecting-ip': '192.0.2.1' },
      body: '{}',
    }), env, context)
    expect(response.status).toBe(429)
    expect(response.headers.get('retry-after')).toBe('60')
    expect(await response.json()).toMatchObject({ code: 'PF302_RATE_LIMITED', retryable: true })
    expect(calls).toHaveLength(0)
    warn.mockRestore()
  })
})
