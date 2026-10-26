import { beforeEach, describe, expect, it, vi } from 'vitest'
import worker, { type Env } from './index'

const productionOrigin = 'https://projectionfinder.com'
const correlationId = 'synthetic-pf-001'

interface EventStore {
  rows: Map<string, unknown[]>
  analytics: ReturnType<typeof vi.fn>
  log: ReturnType<typeof vi.spyOn>
  env: Env
}

function createEventStore(): EventStore {
  const rows = new Map<string, unknown[]>()
  const analytics = vi.fn()
  const db = {
    prepare: vi.fn(() => ({
      bind: (...values: unknown[]) => ({
        run: async () => {
          const id = String(values[0])
          const changes = rows.has(id) ? 0 : 1
          if (changes) rows.set(id, values)
          return { meta: { changes } }
        },
      }),
    })),
  }
  const env = {
    FEEDBACK: {
      get: vi.fn(async () => null),
      put: vi.fn(async () => undefined),
    },
    DB: db,
    PROJECTS: {},
    AI: {},
    ANALYTICS: { writeDataPoint: analytics },
    ALLOWED_ORIGINS: `${productionOrigin},https://www.projectionfinder.com`,
    DEFAULT_AI_MODEL: '@cf/zai-org/glm-4.7-flash',
    PROJECT_TTL_SECONDS: '2592000',
  } as unknown as Env

  return { rows, analytics, log: vi.spyOn(console, 'log').mockImplementation(() => {}), env }
}

function context(): ExecutionContext {
  return { waitUntil: vi.fn(), passThroughOnException: vi.fn() } as unknown as ExecutionContext
}

function eventRequest(origin: string | null = productionOrigin): Request {
  const headers = new Headers({ 'content-type': 'application/json' })
  if (origin) headers.set('origin', origin)
  return new Request('https://api.projectionfinder.com/events', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      event: 'tool_view',
      schema_version: '3',
      correlation_id: correlationId,
      synthetic: true,
      session_id: 'session-pf-001',
      environment: 'production',
      geometry: 'POINT (1 2)',
      filename: 'private.geojson',
      email: 'person@example.com',
      signed_url: 'https://example.com/private',
      bearer: 'secret',
    }),
  })
}

describe('PF-001 telemetry event route', () => {
  let store: EventStore

  beforeEach(() => {
    vi.restoreAllMocks()
    store = createEventStore()
  })

  it('accepts a credentialed production preflight and returns the required CORS headers', async () => {
    const response = await worker.fetch(
      new Request('https://api.projectionfinder.com/events', {
        method: 'OPTIONS',
        headers: { origin: productionOrigin, 'access-control-request-method': 'POST' },
      }),
      store.env,
      context()
    )

    expect(response.status).toBe(204)
    expect(response.headers.get('access-control-allow-origin')).toBe(productionOrigin)
    expect(response.headers.get('access-control-allow-credentials')).toBe('true')
    expect(response.headers.get('access-control-allow-methods')).toContain('POST')
    expect(response.headers.get('vary')).toBe('origin')
  })

  it('records one synthetic v3 event across the D1 correlation ID, AE point, and structured log', async () => {
    const response = await worker.fetch(eventRequest(), store.env, context())
    const body = await response.json<{ id: string; correlation_id: string; duplicate: boolean }>()

    expect(response.status).toBe(201)
    expect(response.headers.get('access-control-allow-origin')).toBe(productionOrigin)
    expect(response.headers.get('access-control-allow-credentials')).toBe('true')
    expect(body).toEqual({
      ok: true,
      id: correlationId,
      correlation_id: correlationId,
      duplicate: false,
    })
    expect(store.rows.get(correlationId)?.[0]).toBe(correlationId)
    expect(store.rows.get(correlationId)?.[22]).toBe(1)
    expect(store.analytics).toHaveBeenCalledTimes(1)
    expect(store.analytics.mock.calls[0][0].blobs).toContain(correlationId)
    expect(store.analytics.mock.calls[0][0].blobs).toContain('synthetic')
    expect(store.log).toHaveBeenCalledWith(
      'api_request',
      expect.objectContaining({ correlation_id: correlationId, synthetic: true })
    )

    const storedValues = JSON.stringify(store.rows.get(correlationId))
    expect(storedValues).not.toContain('POINT (1 2)')
    expect(storedValues).not.toContain('private.geojson')
    expect(storedValues).not.toContain('person@example.com')
    expect(storedValues).not.toContain('https://example.com/private')
    expect(storedValues).not.toContain('secret')
  })

  it('continues accepting a legacy v2 event while assigning its correlation ID server-side', async () => {
    const response = await worker.fetch(
      new Request('https://api.projectionfinder.com/events', {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: productionOrigin },
        body: JSON.stringify({
          event: 'tool_view',
          schema_version: '2',
          session_id: 'legacy-session',
        }),
      }),
      store.env,
      context()
    )
    const body = await response.json<{ correlation_id: string }>()

    expect(response.status).toBe(201)
    expect(body.correlation_id).toMatch(/^[A-Za-z0-9-]{8,}$/)
    expect(store.rows.get(body.correlation_id)?.[12]).toBe('2')
  })

  it('deduplicates an already-recorded correlation ID without another D1 row, AE point, or structured log', async () => {
    const first = await worker.fetch(eventRequest(), store.env, context())
    const duplicate = await worker.fetch(eventRequest(), store.env, context())

    expect(first.status).toBe(201)
    expect(duplicate.status).toBe(200)
    expect(await duplicate.json()).toEqual(
      expect.objectContaining({ correlation_id: correlationId, duplicate: true })
    )
    expect(store.rows).toHaveLength(1)
    expect(store.analytics).toHaveBeenCalledTimes(1)
    expect(store.log).toHaveBeenCalledTimes(1)
  })

  it('accepts an uncredentialed request without exposing CORS headers', async () => {
    const response = await worker.fetch(eventRequest(null), store.env, context())

    expect(response.status).toBe(201)
    expect(response.headers.get('access-control-allow-origin')).toBeNull()
    expect(response.headers.get('access-control-allow-credentials')).toBeNull()
  })

  it('denies preflight and event writes from an unapproved origin', async () => {
    const badOrigin = 'https://attacker.example'
    const preflight = await worker.fetch(
      new Request('https://api.projectionfinder.com/events', {
        method: 'OPTIONS',
        headers: { origin: badOrigin, 'access-control-request-method': 'POST' },
      }),
      store.env,
      context()
    )
    const post = await worker.fetch(eventRequest(badOrigin), store.env, context())

    expect(preflight.status).toBe(403)
    expect(post.status).toBe(403)
    expect(post.headers.get('access-control-allow-origin')).toBeNull()
    expect(store.rows).toHaveLength(0)
    // Both denied HTTP requests are retained as coarse API operational points,
    // but neither is permitted to write a product event.
    expect(store.analytics).toHaveBeenCalledTimes(2)
  })
})

interface ContractStore {
  analytics: ReturnType<typeof vi.fn>
  projectPut: ReturnType<typeof vi.fn>
  projectGet: ReturnType<typeof vi.fn>
  aiRun: ReturnType<typeof vi.fn>
  env: Env
}

function createContractStore(): ContractStore {
  const analytics = vi.fn()
  const projectPut = vi.fn(async () => undefined)
  const projectGet = vi.fn(async () => null)
  const aiRun = vi.fn(async () => ({ choices: [{ message: { content: 'CRS explanation.' } }] }))
  const env = {
    FEEDBACK: {
      get: vi.fn(async () => null),
      put: vi.fn(async () => undefined),
    },
    DB: {
      prepare: vi.fn(() => ({
        bind: () => ({ run: async () => ({ meta: { changes: 1 } }) }),
      })),
    },
    PROJECTS: { put: projectPut, get: projectGet },
    AI: { run: aiRun },
    ANALYTICS: { writeDataPoint: analytics },
    ALLOWED_ORIGINS: `${productionOrigin},https://www.projectionfinder.com`,
    DEFAULT_AI_MODEL: '@cf/zai-org/glm-4.7-flash',
    PROJECT_TTL_SECONDS: '2592000',
  } as unknown as Env

  return { analytics, projectPut, projectGet, aiRun, env }
}

describe('PF-200 public API route contracts', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    vi.spyOn(console, 'log').mockImplementation(() => {})
  })

  it('keeps the health status, payload, and credentialed CORS contract', async () => {
    const store = createContractStore()
    vi.spyOn(Date, 'now').mockReturnValue(1_721_000_000_000)

    const response = await worker.fetch(
      new Request('https://api.projectionfinder.com/health', {
        headers: { origin: productionOrigin },
      }),
      store.env,
      context()
    )

    expect(response.status).toBe(200)
    expect(response.headers.get('access-control-allow-origin')).toBe(productionOrigin)
    expect(response.headers.get('access-control-allow-credentials')).toBe('true')
    expect(await response.json()).toMatchInlineSnapshot(`
      {
        "model": "@cf/zai-org/glm-4.7-flash",
        "ok": true,
        "ts": 1721000000000,
      }
    `)
  })

  it('keeps the feedback creation contract and route dispatch', async () => {
    const store = createContractStore()
    vi.spyOn(crypto, 'randomUUID').mockReturnValue('feedback-pf-200')

    const response = await worker.fetch(
      new Request('https://api.projectionfinder.com/feedback', {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: productionOrigin },
        body: JSON.stringify({ rating: 5, category: 'general', message: 'Useful.' }),
      }),
      store.env,
      context()
    )

    expect(response.status).toBe(201)
    expect(await response.json()).toMatchInlineSnapshot(`
      {
        "id": "feedback-pf-200",
        "ok": true,
      }
    `)
  })

  it('keeps feedback and event aggregate response contracts', async () => {
    const store = createContractStore()
    store.env.DB = {
      prepare: (sql: string) => ({
        first: async () => {
          if (sql.includes('AVG(rating)')) return { avg: 4.5 }
          if (sql.includes('feedback')) return { count: 8 }
          return { count: 13 }
        },
        all: async () => {
          if (sql.includes('FROM feedback')) return { results: [{ category: 'general', count: 8 }] }
          if (sql.includes('file_type')) return { results: [{ file_type: 'geojson', count: 5 }] }
          if (sql.includes('crs_status')) return { results: [{ crs_status: 'FOUND', count: 9 }] }
          return { results: [{ event: 'tool_view', count: 13 }] }
        },
      }),
    } as unknown as D1Database

    const feedback = await worker.fetch(
      new Request('https://api.projectionfinder.com/feedback/stats'),
      store.env,
      context()
    )
    const events = await worker.fetch(
      new Request('https://api.projectionfinder.com/events/stats'),
      store.env,
      context()
    )

    expect(feedback.status).toBe(200)
    expect(await feedback.json()).toMatchInlineSnapshot(`
      {
        "avg_rating": 4.5,
        "by_category": [
          {
            "category": "general",
            "count": 8,
          },
        ],
        "last_7_days": 8,
        "ok": true,
        "total": 8,
      }
    `)
    expect(events.status).toBe(200)
    expect(await events.json()).toMatchInlineSnapshot(`
      {
        "by_crs_status": [
          {
            "count": 9,
            "crs_status": "FOUND",
          },
        ],
        "by_event": [
          {
            "count": 13,
            "event": "tool_view",
          },
        ],
        "by_file_type": [
          {
            "count": 5,
            "file_type": "geojson",
          },
        ],
        "last_7_days": 13,
        "ok": true,
        "total": 13,
      }
    `)
  })

  it('keeps project create/read and public-read CORS contracts', async () => {
    const store = createContractStore()
    const id = '123e4567-e89b-12d3-a456-426614174000'
    vi.spyOn(crypto, 'randomUUID').mockReturnValue(id)
    const ctx = context()

    const created = await worker.fetch(
      new Request('https://api.projectionfinder.com/project', {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: productionOrigin },
        body: JSON.stringify({ version: 1, layers: [] }),
      }),
      store.env,
      ctx
    )

    expect(created.status).toBe(201)
    expect(await created.json()).toMatchInlineSnapshot(`
      {
        "geolibre_url": "https://web.geolibre.app/?url=https%3A%2F%2Fapi.projectionfinder.com%2Fp%2F123e4567-e89b-12d3-a456-426614174000&layout=compact",
        "id": "123e4567-e89b-12d3-a456-426614174000",
        "ok": true,
        "url": "https://api.projectionfinder.com/p/123e4567-e89b-12d3-a456-426614174000",
      }
    `)
    expect(store.projectPut).toHaveBeenCalledWith(
      `projects/${id}.geolibre.json`,
      expect.any(ArrayBuffer),
      expect.objectContaining({ httpMetadata: { contentType: 'application/json' } })
    )

    store.projectGet.mockResolvedValue({
      body: '{"version":1,"layers":[]}',
      httpMetadata: { contentType: 'application/geolibre+json' },
    })
    const read = await worker.fetch(
      new Request(`https://api.projectionfinder.com/p/${id}`, {
        headers: { origin: 'https://web.geolibre.app' },
      }),
      store.env,
      context()
    )

    expect(read.status).toBe(200)
    expect(read.headers.get('access-control-allow-origin')).toBe('*')
    expect(read.headers.get('cache-control')).toBe('public, max-age=3600')
    expect(await read.text()).toBe('{"version":1,"layers":[]}')
  })

  it('keeps AI narration model selection and response contract', async () => {
    const store = createContractStore()

    const response = await worker.fetch(
      new Request('https://api.projectionfinder.com/ai/explain', {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: productionOrigin },
        body: JSON.stringify({ context: { status: 'FOUND', epsg: 4326 } }),
      }),
      store.env,
      context()
    )

    expect(response.status).toBe(200)
    expect(await response.json()).toMatchInlineSnapshot(`
      {
        "explanation": "CRS explanation.",
        "model": "@cf/zai-org/glm-4.7-flash",
        "ok": true,
      }
    `)
    expect(store.aiRun).toHaveBeenCalledWith(
      '@cf/zai-org/glm-4.7-flash',
      expect.objectContaining({ max_tokens: 1024 })
    )
  })

  it.each([
    [
      '@cf/zai-org/glm-4.7-flash',
      { choices: [{ message: { content: 'GLM explanation.', reasoning_content: null } }] },
      { chat_template_kwargs: { enable_thinking: false } },
      'GLM explanation.',
    ],
    [
      '@cf/moonshotai/kimi-k2.6',
      { choices: [{ message: { content: 'Kimi explanation.', reasoning: null } }] },
      { chat_template_kwargs: { thinking: false } },
      'Kimi explanation.',
    ],
    ['@cf/meta/llama-3.1-8b-instruct-fast', { response: 'Llama explanation.' }, {}, 'Llama explanation.'],
  ])('reads the %s response shape and switches thinking off', async (model, shape, extra, text) => {
    const store = createContractStore()
    store.aiRun.mockResolvedValueOnce(shape as never)

    const response = await worker.fetch(
      new Request('https://api.projectionfinder.com/ai/explain', {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: productionOrigin },
        body: JSON.stringify({ context: { status: 'GUESSED' }, model }),
      }),
      store.env,
      context()
    )

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ ok: true, explanation: text, model })
    const input = (store.aiRun.mock.calls[0] as unknown[])[1] as Record<string, unknown>
    expect(store.aiRun.mock.calls[0]?.[0]).toBe(model)
    expect(input).toMatchObject(extra)
    if (!Object.keys(extra).length) expect(input).not.toHaveProperty('chat_template_kwargs')
  })

  it('returns ai_empty when a reasoning model gives no content, and never surfaces reasoning', async () => {
    const store = createContractStore()
    store.aiRun.mockResolvedValueOnce({
      choices: [{ message: { content: null, reasoning_content: 'internal thoughts' } }],
    } as never)

    const response = await worker.fetch(
      new Request('https://api.projectionfinder.com/ai/explain', {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: productionOrigin },
        body: JSON.stringify({ context: { status: 'GUESSED' } }),
      }),
      store.env,
      context()
    )

    expect(response.status).toBe(502)
    expect(await response.json()).toEqual({ ok: false, error: 'ai_empty' })
  })

  it('falls back to the default model for the retired llama-3.1-8b-instruct id', async () => {
    const store = createContractStore()

    await worker.fetch(
      new Request('https://api.projectionfinder.com/ai/explain', {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: productionOrigin },
        body: JSON.stringify({ context: { status: 'GUESSED' }, model: '@cf/meta/llama-3.1-8b-instruct' }),
      }),
      store.env,
      context()
    )

    expect(store.aiRun.mock.calls[0]?.[0]).toBe('@cf/zai-org/glm-4.7-flash')
  })

  it('keeps the unknown-route response and status contract', async () => {
    const store = createContractStore()

    const response = await worker.fetch(
      new Request('https://api.projectionfinder.com/unknown-route'),
      store.env,
      context()
    )

    expect(response.status).toBe(404)
    expect(await response.json()).toMatchInlineSnapshot(`
      {
        "error": "not_found",
        "ok": false,
        "path": "/unknown-route",
      }
    `)
  })
})
