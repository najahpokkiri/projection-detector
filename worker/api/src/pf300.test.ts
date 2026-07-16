import { describe, expect, it } from 'vitest'
import worker, { type Env } from './index'

const calls: Request[] = []
const env = {
  FEEDBACK: { async get() { return null }, async put() {} }, DB: {}, PROJECTS: {}, AI: {}, ANALYTICS: { writeDataPoint() {} },
  CONVERSION_CREATE_RATE_LIMIT: { async limit() { return { success: true } } }, CONVERSION_ACTION_RATE_LIMIT: { async limit() { return { success: true } } },
  CONVERSION_SERVICE: { async fetch(input: RequestInfo | URL, init?: RequestInit) { calls.push(new Request(input, init)); return new Response(JSON.stringify({ version: '1.0', id: crypto.randomUUID() }), { status: 201, headers: { 'content-type': 'application/json' } }) } },
  ALLOWED_ORIGINS: 'https://projectionfinder.com', DEFAULT_AI_MODEL: 'test', PROJECT_TTL_SECONDS: '1',
  PF302_SERVER_ENABLED: '1', PF300_CREATE_ENABLED: '0', PF300_UPLOAD_COMPLETE_ENABLED: '0', PF300_INSPECTION_ENABLED: '0', PF300_SUBMIT_ENABLED: '0', PF300_STATUS_ENABLED: '0', PF300_RECEIPT_ENABLED: '0', PF300_DOWNLOAD_ENABLED: '0', PF301_CANCEL_ENABLED: '0', PF301_RETRY_ENABLED: '0',
} as unknown as Env
const context = { waitUntil() {}, passThroughOnException() {} } as unknown as ExecutionContext

describe('PF-300 public route gates', () => {
  it('denies create while its endpoint flag is disabled without reaching a private binding', async () => {
    const response = await worker.fetch(new Request('https://api.projectionfinder.com/v1/conversions', { method: 'POST', headers: { 'content-type': 'application/json', 'cf-connecting-ip': '192.0.2.1' }, body: JSON.stringify({ bytes: 1, sha256: 'a'.repeat(64), contentType: 'application/geo+json' }) }), env, context)
    expect(response.status).toBe(404)
    expect(response.headers.get('cache-control')).toBe('no-store')
  })

  it('gates cancellation and retry independently without a private call while disabled', async () => {
    calls.length = 0
    const jobId = '123e4567-e89b-42d3-a456-426614174000'
    for (const suffix of ['cancel', 'retry']) {
      const response = await worker.fetch(new Request(`https://api.projectionfinder.com/v1/conversions/${jobId}/${suffix}`, { method: 'POST', headers: { authorization: `Bearer ${'a'.repeat(64)}`, 'cf-connecting-ip': '192.0.2.1', 'idempotency-key': 'retry-key-0000001' } }), env, context)
      expect(response.status).toBe(404)
    }
    expect(calls).toHaveLength(0)
  })

  it('forwards enabled cancel and retry with owner hashes and retry idempotency', async () => {
    calls.length = 0
    const jobId = '123e4567-e89b-42d3-a456-426614174000'
    const enabled = { ...env, PF301_CANCEL_ENABLED: '1' as const, PF301_RETRY_ENABLED: '1' as const }
    for (const suffix of ['cancel', 'retry']) {
      const response = await worker.fetch(new Request(`https://api.projectionfinder.com/v1/conversions/${jobId}/${suffix}`, { method: 'POST', headers: { authorization: `Bearer ${'a'.repeat(64)}`, 'cf-connecting-ip': '192.0.2.1', 'idempotency-key': 'retry-key-0000001' } }), enabled as unknown as Env, context)
      expect(response.status).toBe(201)
    }
    const retryEnvelope = await calls[1].json() as { route: string; ownerHash: string; body: { idempotencyKey: string } }
    expect(retryEnvelope).toMatchObject({ route: 'retry', body: { idempotencyKey: 'retry-key-0000001' } })
    expect(retryEnvelope.ownerHash).toHaveLength(64)
  })

  it('uses the exact credentialed PF-300 preflight header allowlist', async () => {
    const response = await worker.fetch(new Request('https://api.projectionfinder.com/v1/conversions', { method: 'OPTIONS', headers: { origin: 'https://projectionfinder.com', 'access-control-request-method': 'POST' } }), env, context)
    expect(response.status).toBe(204)
    expect(response.headers.get('access-control-allow-methods')).toBe('GET, POST, OPTIONS')
    expect(response.headers.get('access-control-allow-headers')).toBe('content-type, authorization, idempotency-key, if-none-match')
  })

  it('adds credentialed CORS to service-binding responses and forwards submit idempotency separately', async () => {
    calls.length = 0
    const enabled = { ...env, PF300_SUBMIT_ENABLED: '1' as const }
    const jobId = '123e4567-e89b-42d3-a456-426614174000'
    const response = await worker.fetch(new Request(`https://api.projectionfinder.com/v1/conversions/${jobId}/submit`, {
      method: 'POST',
      headers: { origin: 'https://projectionfinder.com', authorization: `Bearer ${'a'.repeat(64)}`, 'cf-connecting-ip': '192.0.2.1', 'content-type': 'application/json', 'idempotency-key': 'submission-key-0001' },
      body: JSON.stringify({ version: '1.0', idempotencyKey: 'submission-key-0001' }),
    }), enabled as unknown as Env, context)
    expect(response.status).toBe(201)
    expect(response.headers.get('access-control-allow-origin')).toBe('https://projectionfinder.com')
    expect(response.headers.get('access-control-allow-credentials')).toBe('true')
    const envelope = await calls[0].json() as { route: string; body: { idempotencyKey: string } }
    expect(envelope.route).toBe('submit')
    expect(envelope.body.idempotencyKey).toBe('submission-key-0001')
  })

  it('rejects a non-JSON create body with a schema-compatible safe error', async () => {
    const enabled = { ...env, PF300_CREATE_ENABLED: '1' as const }
    const response = await worker.fetch(new Request('https://api.projectionfinder.com/v1/conversions', { method: 'POST', headers: { 'content-type': 'text/plain', 'cf-connecting-ip': '192.0.2.1' }, body: '{}' }), enabled as unknown as Env, context)
    expect(response.status).toBe(400)
    expect(await response.json()).toMatchObject({ version: '1.0', code: 'INVALID_REQUEST', stage: 'create', retryable: false, userAction: 'correct_input' })
  })

  it('redacts a private binding exception into the stable PF-300 error contract', async () => {
    const broken = { ...env, PF300_CREATE_ENABLED: '1' as const, CONVERSION_SERVICE: { async fetch() { throw new Error('https://secret.invalid/?X-Amz-Signature=do-not-return') } } }
    const response = await worker.fetch(new Request('https://api.projectionfinder.com/v1/conversions', { method: 'POST', headers: { 'content-type': 'application/json', 'cf-connecting-ip': '192.0.2.1' }, body: JSON.stringify({ bytes: 1, sha256: 'a'.repeat(64), contentType: 'application/geo+json' }) }), broken as unknown as Env, context)
    expect(response.status).toBe(500)
    const text = await response.text()
    expect(text).not.toContain('secret.invalid')
    expect(JSON.parse(text)).toMatchObject({ version: '1.0', code: 'INTERNAL_ERROR', retryable: true })
  })
})
