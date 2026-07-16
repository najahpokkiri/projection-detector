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
