import { describe, it, expect, vi, beforeEach } from 'vitest'
import { submitFeedback, explainResult, shareProject, pingHealth, getApiUrl } from './api'

const DEFAULT = 'https://api.projectionfinder.com'

function mockFetch(impl: typeof global.fetch) {
  global.fetch = vi.fn(impl) as unknown as typeof global.fetch
}

beforeEach(() => {
  vi.restoreAllMocks()
})

describe('getApiUrl', () => {
  it('returns the default when VITE_API_URL is unset', () => {
    expect(getApiUrl()).toBe(DEFAULT)
  })
})

describe('submitFeedback', () => {
  it('posts the payload and returns {ok, id}', async () => {
    mockFetch(async (input, init) => {
      expect(input).toBe(`${DEFAULT}/feedback`)
      expect(init?.method).toBe('POST')
      const body = JSON.parse(init?.body as string)
      expect(body.rating).toBe(5)
      expect(body.category).toBe('great')
      expect(body.userAgent).toBeDefined()
      return new Response(JSON.stringify({ ok: true, id: 'fb-1' }), { status: 200 })
    })
    const res = await submitFeedback({ rating: 5, category: 'great', message: 'nice' })
    expect(res).toEqual({ ok: true, id: 'fb-1' })
  })

  it('throws on non-ok response', async () => {
    mockFetch(
      async () =>
        new Response(JSON.stringify({ ok: false, error: 'rate_limited' }), { status: 429 })
    )
    await expect(submitFeedback({ rating: 3, category: 'bug', message: 'x' })).rejects.toThrow(
      'rate_limited'
    )
  })
})

describe('explainResult', () => {
  it('posts context + question and returns explanation + model', async () => {
    mockFetch(async (input, init) => {
      expect(input).toBe(`${DEFAULT}/ai/explain`)
      const body = JSON.parse(init?.body as string)
      expect(body.context).toMatchObject({ status: 'FOUND', epsg: 4326 })
      expect(body.question).toBe('Explain this CRS detection result in plain language.')
      return new Response(
        JSON.stringify({ ok: true, explanation: 'It is WGS84.', model: 'glm-4.7-flash' }),
        { status: 200 }
      )
    })
    const res = await explainResult(
      { status: 'FOUND', epsg: 4326 },
      'Explain this CRS detection result in plain language.'
    )
    expect(res.explanation).toBe('It is WGS84.')
    expect(res.model).toBe('glm-4.7-flash')
  })
})

describe('shareProject', () => {
  it('posts the project and returns id + urls', async () => {
    mockFetch(async (input, init) => {
      expect(input).toBe(`${DEFAULT}/project`)
      const body = JSON.parse(init?.body as string)
      expect(body.layers).toEqual(['a', 'b'])
      return new Response(
        JSON.stringify({
          ok: true,
          id: 'proj-9',
          url: `${DEFAULT}/p/proj-9`,
          geolibre_url:
            'https://web.geolibre.app/?url=' + encodeURIComponent(`${DEFAULT}/p/proj-9`),
        }),
        { status: 200 }
      )
    })
    const res = await shareProject({ layers: ['a', 'b'] })
    expect(res.id).toBe('proj-9')
    expect(res.geolibre_url).toContain('web.geolibre.app')
  })
})

describe('pingHealth', () => {
  it('returns true on 200', async () => {
    mockFetch(async () => new Response('ok', { status: 200 }))
    expect(await pingHealth()).toBe(true)
  })

  it('returns false on network error', async () => {
    mockFetch(async () => {
      throw new Error('network')
    })
    expect(await pingHealth()).toBe(false)
  })
})
