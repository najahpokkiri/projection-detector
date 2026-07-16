import { describe, it, expect, vi, beforeEach } from 'vitest'
import { trackEvent, fileSizeBucket, fileTypeFromFile, track, type EventProps } from './tracking'

// Mock fetch
const mockFetch = vi.fn()
vi.stubGlobal('fetch', mockFetch)

// Mock crypto.randomUUID
vi.stubGlobal('crypto', {
  randomUUID: () => 'test-uuid-1234',
})

// Mock sessionStorage
const store: Record<string, string> = {}
vi.stubGlobal('sessionStorage', {
  getItem: (key: string) => store[key] ?? null,
  setItem: (key: string, value: string) => {
    store[key] = value
  },
})

// Mock import.meta.env
vi.mock('import.meta.env', () => ({
  VITE_API_URL: 'https://test-api.example.com',
}))

beforeEach(() => {
  vi.clearAllMocks()
  Object.defineProperty(navigator, 'sendBeacon', { value: vi.fn(() => false), configurable: true })
  Object.keys(store).forEach((k) => delete store[k])
})

describe('tracking', () => {
  it('trackEvent sends event to /events endpoint', () => {
    trackEvent('tool_view')
    expect(mockFetch).toHaveBeenCalledWith(
      'https://api.projectionfinder.com/events',
      expect.objectContaining({
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        keepalive: true,
        credentials: 'include',
      })
    )
    const body = JSON.parse(mockFetch.mock.calls[0][1].body)
    expect(body.event).toBe('tool_view')
    expect(body.session_id).toBe('test-uuid-1234')
    expect(body.schema_version).toBe('3')
    expect(body.correlation_id).toBe('test-uuid-1234')
    expect(body.synthetic).toBe(false)
  })

  it('trackEvent includes optional props', () => {
    trackEvent('file_selected', {
      file_type: 'shapefile',
      file_size_bucket: '1-10mb',
    })
    const body = JSON.parse(mockFetch.mock.calls[0][1].body)
    expect(body.event).toBe('file_selected')
    expect(body.file_type).toBe('shapefile')
    expect(body.file_size_bucket).toBe('1-10mb')
    expect(body.session_id).toBeTruthy()
  })

  it('reuses session ID across calls', () => {
    trackEvent('tool_view')
    trackEvent('file_selected')
    const body1 = JSON.parse(mockFetch.mock.calls[0][1].body)
    const body2 = JSON.parse(mockFetch.mock.calls[1][1].body)
    expect(body1.session_id).toBe(body2.session_id)
  })

  it('fire-and-forget catches errors silently', () => {
    mockFetch.mockRejectedValueOnce(new Error('network_error'))
    expect(() => trackEvent('tool_view')).not.toThrow()
  })

  it('uses sendBeacon when the browser accepts the event', () => {
    const sendBeacon = vi.fn(() => true)
    Object.defineProperty(navigator, 'sendBeacon', { value: sendBeacon, configurable: true })

    trackEvent('tool_view')

    expect(sendBeacon).toHaveBeenCalledWith(
      'https://api.projectionfinder.com/events',
      expect.any(Blob)
    )
    expect(mockFetch).not.toHaveBeenCalled()
  })

  it('falls back exactly once when sendBeacon rejects the event', () => {
    const sendBeacon = vi.fn(() => false)
    Object.defineProperty(navigator, 'sendBeacon', { value: sendBeacon, configurable: true })

    trackEvent('tool_view', { correlation_id: 'synthetic-pf-001', synthetic: true })

    expect(sendBeacon).toHaveBeenCalledTimes(1)
    expect(mockFetch).toHaveBeenCalledTimes(1)
    const body = JSON.parse(mockFetch.mock.calls[0][1].body)
    expect(body.correlation_id).toBe('synthetic-pf-001')
    expect(body.synthetic).toBe(true)
  })

  it('does not serialize unrecognised properties into a telemetry payload', () => {
    const unsafeProps = {
      correlation_id: 'safe-correlation-id',
      // Runtime callers cannot smuggle raw analytics fields through the typed API.
      email: 'person@example.com',
      geometry: 'POINT (1 2)',
      filename: 'secret.geojson',
    } as EventProps
    trackEvent('tool_view', unsafeProps)

    const body = JSON.parse(mockFetch.mock.calls[0][1].body)
    expect(body).not.toHaveProperty('email')
    expect(body).not.toHaveProperty('geometry')
    expect(body).not.toHaveProperty('filename')
  })

  it('fileSizeBucket returns correct buckets', () => {
    expect(fileSizeBucket(500)).toBe('0-100kb')
    expect(fileSizeBucket(50_000)).toBe('0-100kb')
    expect(fileSizeBucket(100_001)).toBe('100kb-1mb')
    expect(fileSizeBucket(500_000)).toBe('100kb-1mb')
    expect(fileSizeBucket(1_000_001)).toBe('1-10mb')
    expect(fileSizeBucket(5_000_000)).toBe('1-10mb')
    expect(fileSizeBucket(10_000_001)).toBe('10-100mb')
    expect(fileSizeBucket(50_000_000)).toBe('10-100mb')
    expect(fileSizeBucket(100_000_001)).toBe('100mb+')
  })

  it('fileTypeFromFile detects file types', () => {
    expect(fileTypeFromFile(new File([], 'test.zip'))).toBe('shapefile')
    expect(fileTypeFromFile(new File([], 'test.geojson'))).toBe('geojson')
    expect(fileTypeFromFile(new File([], 'test.json'))).toBe('geojson')
    expect(fileTypeFromFile(new File([], 'test.tif'))).toBe('geotiff')
    expect(fileTypeFromFile(new File([], 'test.tiff'))).toBe('geotiff')
    expect(fileTypeFromFile(new File([], 'test.csv'))).toBe('csv')
    expect(fileTypeFromFile(new File([], 'test.xlsx'))).toBe('xlsx')
    expect(fileTypeFromFile(new File([], 'test.gpkg'))).toBe('geopackage')
    expect(fileTypeFromFile(new File([], 'test.unknown'))).toBe('other')
  })

  it('track.toolView sends tool_view event', () => {
    track.toolView()
    const body = JSON.parse(mockFetch.mock.calls[0][1].body)
    expect(body.event).toBe('tool_view')
  })

  it('track.crsResult maps status to correct event', () => {
    track.crsResult('FOUND', 4326, 3)
    expect(JSON.parse(mockFetch.mock.calls[0][1].body).event).toBe('crs_found')

    track.crsResult('GUESSED', undefined, 5)
    expect(JSON.parse(mockFetch.mock.calls[1][1].body).event).toBe('crs_guessed')

    track.crsResult('UNKNOWN')
    expect(JSON.parse(mockFetch.mock.calls[2][1].body).event).toBe('crs_unknown')
  })

  it('track.exportPrj sends export_prj event', () => {
    track.exportPrj()
    expect(JSON.parse(mockFetch.mock.calls[0][1].body).event).toBe('export_prj')
  })

  it('track.feedbackCorrect sends feedback_correct event', () => {
    track.feedbackCorrect()
    expect(JSON.parse(mockFetch.mock.calls[0][1].body).event).toBe('feedback_correct')
  })

  it('track.feedbackWrong sends feedback_wrong event', () => {
    track.feedbackWrong()
    expect(JSON.parse(mockFetch.mock.calls[0][1].body).event).toBe('feedback_wrong')
  })
})
