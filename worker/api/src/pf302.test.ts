import { describe, expect, it, vi } from 'vitest'
import worker, { type Env } from './index'
import { conversionRateClass } from './security'

const context = { waitUntil() {}, passThroughOnException() {} } as unknown as ExecutionContext

function environment(overrides: Record<string, unknown> = {}) {
  const calls: Request[] = []
  const env = {
    FEEDBACK: { async get() { return null }, async put() {} }, DB: {}, PROJECTS: {}, AI: {}, ANALYTICS: { writeDataPoint() {} },
    ALLOWED_ORIGINS: 'https://projectionfinder.com', DEFAULT_AI_MODEL: 'test', PROJECT_TTL_SECONDS: '1',
    PF302_SERVER_ENABLED: '1', PF300_CREATE_ENABLED: '1', PF300_UPLOAD_COMPLETE_ENABLED: '1', PF300_INSPECTION_ENABLED: '1', PF300_SUBMIT_ENABLED: '1', PF300_STATUS_ENABLED: '1', PF300_RECEIPT_ENABLED: '1', PF300_DOWNLOAD_ENABLED: '1', PF301_CANCEL_ENABLED: '1', PF301_RETRY_ENABLED: '1',
    CONVERSION_CREATE_RATE_LIMIT: { async limit() { return { success: true } }, }, CONVERSION_ACTION_RATE_LIMIT: { async limit() { return { success: true } }, },
    CONVERSION_SERVICE: { async fetch(input: RequestInfo | URL, init?: RequestInit) { calls.push(new Request(input, init)); return new Response(JSON.stringify({ ok: true }), { headers: { 'content-type': 'application/json' } }) } },
    ...overrides,
  } as unknown as Env
  return { env, calls }
}

describe('PF-302 conversion controls', () => {
  it('blocks new work with the global switch but preserves an enabled cancel drain route', async () => {
    const { env, calls } = environment({ PF302_SERVER_ENABLED: '0' })
    const create = await worker.fetch(new Request('https://api.invalid/v1/conversions', { method: 'POST', headers: { 'content-type': 'application/json', 'cf-connecting-ip': '192.0.2.1' }, body: JSON.stringify({ bytes: 1 }) }), env, context)
    expect(create.status).toBe(404)
    expect(calls).toHaveLength(0)
    const job = '123e4567-e89b-42d3-a456-426614174000'
    const cancel = await worker.fetch(new Request(`https://api.invalid/v1/conversions/${job}/cancel`, { method: 'POST', headers: { authorization: `Bearer ${'a'.repeat(64)}`, 'cf-connecting-ip': '192.0.2.1' } }), env, context)
    expect(cancel.status).toBe(200)
    expect(calls).toHaveLength(1)
  })

  it('uses binding-backed admission for every conversion/download route and never trusts X-Forwarded-For', async () => {
    const job = '/v1/conversions/123e4567-e89b-42d3-a456-426614174000'
    expect([
      ['/v1/conversions', 'POST', 'create'], [`${job}/upload-complete`, 'POST', 'create'], [`${job}/inspection`, 'GET', 'create'], [`${job}/submit`, 'POST', 'create'],
      [job, 'GET', 'action'], [`${job}/cancel`, 'POST', 'action'], [`${job}/retry`, 'POST', 'action'], [`${job}/receipt`, 'GET', 'action'], [`${job}/downloads/123e4567-e89b-42d3-a456-426614174001`, 'POST', 'action'], [`/v1/downloads/${'a'.repeat(64)}`, 'GET', 'action'],
    ].map(([path, method, expected]) => [path, method, conversionRateClass(path, method), expected])).toEqual([
      ['/v1/conversions', 'POST', 'create', 'create'], [`${job}/upload-complete`, 'POST', 'create', 'create'], [`${job}/inspection`, 'GET', 'create', 'create'], [`${job}/submit`, 'POST', 'create', 'create'],
      [job, 'GET', 'action', 'action'], [`${job}/cancel`, 'POST', 'action', 'action'], [`${job}/retry`, 'POST', 'action', 'action'], [`${job}/receipt`, 'GET', 'action', 'action'], [`${job}/downloads/123e4567-e89b-42d3-a456-426614174001`, 'POST', 'action', 'action'], [`/v1/downloads/${'a'.repeat(64)}`, 'GET', 'action', 'action'],
    ])
    const keys: string[] = []
    const { env, calls } = environment({ CONVERSION_ACTION_RATE_LIMIT: { async limit({ key }: { key: string }) { keys.push(key); return { success: false } } } })
    const secret = 'b'.repeat(64)
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const response = await worker.fetch(new Request(`https://api.invalid${job}`, { headers: { authorization: `Bearer ${secret}`, 'cf-connecting-ip': '192.0.2.1', 'x-forwarded-for': '203.0.113.9' } }), env, context)
    expect(response.status).toBe(429)
    expect(response.headers.get('retry-after')).toBe('60')
    expect(await response.json()).toMatchObject({ code: 'PF302_RATE_LIMITED', retryable: true })
    expect(calls).toHaveLength(0)
    expect(keys).toHaveLength(1)
    expect(keys[0]).not.toContain(secret)
    expect(keys[0]).toMatch(/^[a-f0-9]{64}$/)
    expect(JSON.stringify(warning.mock.calls)).toContain('PF302_RATE_LIMITED')
    expect(JSON.stringify(warning.mock.calls)).not.toContain(secret)
    warning.mockRestore()
    const missingIdentity = await worker.fetch(new Request('https://api.invalid/v1/conversions', { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.9' }, body: '{}' }), env, context)
    expect(missingIdentity.status).toBe(429)
    expect(calls).toHaveLength(0)
  })

  it('keys pre-auth admission only by the trusted edge address despite bearer rotation', async () => {
    const keys: string[] = []
    const limiter = { async limit({ key }: { key: string }) { keys.push(key); return { success: false } } }
    const { env } = environment({ CONVERSION_CREATE_RATE_LIMIT: limiter, CONVERSION_ACTION_RATE_LIMIT: limiter })
    const create = (bearer: string) => worker.fetch(new Request('https://api.invalid/v1/conversions', { method: 'POST', headers: { authorization: `Bearer ${bearer}`, 'cf-connecting-ip': '192.0.2.1', 'content-type': 'application/json' }, body: '{}' }), env, context)
    const action = (bearer: string) => worker.fetch(new Request('https://api.invalid/v1/conversions/123e4567-e89b-42d3-a456-426614174000', { headers: { authorization: `Bearer ${bearer}`, 'cf-connecting-ip': '192.0.2.1' } }), env, context)
    await Promise.all([create('a'.repeat(64)), create('b'.repeat(64)), action('a'.repeat(64)), action('b'.repeat(64))])
    expect(keys).toHaveLength(4)
    expect(new Set(keys).size).toBe(1)
  })

  it('rejects suffixed action aliases without reaching the private service', async () => {
    const { env, calls } = environment()
    const job = '123e4567-e89b-42d3-a456-426614174000'
    for (const action of ['upload-complete', 'inspection', 'submit', 'cancel', 'retry', 'receipt']) {
      const method = ['inspection', 'receipt'].includes(action) ? 'GET' : 'POST'
      const response = await worker.fetch(new Request(`https://api.invalid/v1/conversions/${job}/${action}/extra`, { method, headers: { authorization: `Bearer ${'a'.repeat(64)}`, 'cf-connecting-ip': '192.0.2.1', 'content-type': 'application/json', 'idempotency-key': 'retry-key-0000001' }, body: method === 'POST' ? '{}' : undefined }), env, context)
      expect(response.status).toBe(404)
    }
    expect(calls).toHaveLength(0)
  })

  it('streams chunked JSON within its endpoint cap and rejects an oversize body before a private call', async () => {
    const { env, calls } = environment()
    const bytes = new TextEncoder().encode(`{"payload":"${'x'.repeat(2 * 1024)}"}`)
    const stream = new ReadableStream<Uint8Array>({ start(controller) { controller.enqueue(bytes.subarray(0, 100)); controller.enqueue(bytes.subarray(100)); controller.close() } })
    const response = await worker.fetch(new Request('https://api.invalid/v1/conversions', { method: 'POST', headers: { 'content-type': 'application/json', 'cf-connecting-ip': '192.0.2.1' }, body: stream, duplex: 'half' } as RequestInit & { duplex: 'half' }), env, context)
    expect(response.status).toBe(400)
    expect(await response.json()).toMatchObject({ code: 'INVALID_REQUEST', stage: 'create' })
    expect(calls).toHaveLength(0)
  })
})
