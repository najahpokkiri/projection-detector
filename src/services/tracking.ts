/**
 * Privacy-safe funnel event tracking.
 *
 * Sends only safe metadata to the Worker — never filenames, coordinates,
 * file contents, or PII.  Events are fire-and-forget via `fetch(..., keepalive)`.
 *
 * Event taxonomy (matches the SEO audit Priority 0 list):
 *   tool_view, sample_started, file_selected, parse_success, parse_error,
 *   crs_found, crs_guessed, crs_unknown, candidate_viewed, candidate_selected,
 *   map_verified, export_prj, export_corrected_file, feedback_correct,
 *   feedback_wrong, ai_explain, geolibre_share
 */

const SESSION_KEY = 'pf_session_id'

let sessionCache: string | null = null

function getSessionId(): string {
  if (sessionCache) return sessionCache
  try {
    const stored = sessionStorage.getItem(SESSION_KEY)
    if (stored) {
      sessionCache = stored
      return stored
    }
  } catch {
    // sessionStorage might be blocked — fall through to ephemeral
  }
  const id = crypto.randomUUID()
  sessionCache = id
  try {
    sessionStorage.setItem(SESSION_KEY, id)
  } catch {
    // ignore
  }
  return id
}

function getApiUrl(): string {
  const env = (import.meta.env.VITE_API_URL as string | undefined) ?? ''
  return env.replace(/\/$/, '') || 'https://api.projectionfinder.com'
}

export function trackEvent(
  event: string,
  props?: {
    file_type?: string
    file_size_bucket?: string
    crs_status?: string
    crs_epsg?: number
    candidate_count?: number
    error_code?: string
  }
): void {
  const payload = {
    event,
    session_id: getSessionId(),
    ...props,
  }

  try {
    fetch(`${getApiUrl()}/events`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
      keepalive: true,
    }).catch(() => {})
  } catch {
    // fire-and-forget — never block the UI
  }
}

export function fileSizeBucket(bytes: number): string {
  if (bytes < 100_000) return '0-100kb'
  if (bytes < 1_000_000) return '100kb-1mb'
  if (bytes < 10_000_000) return '1-10mb'
  if (bytes < 100_000_000) return '10-100mb'
  return '100mb+'
}

export function fileTypeFromFile(file: File): string {
  const name = file.name.toLowerCase()
  if (name.endsWith('.zip')) return 'shapefile'
  if (name.endsWith('.geojson') || name.endsWith('.json')) return 'geojson'
  if (name.endsWith('.tif') || name.endsWith('.tiff')) return 'geotiff'
  if (name.endsWith('.csv')) return 'csv'
  if (name.endsWith('.xlsx') || name.endsWith('.xls')) return 'xlsx'
  if (name.endsWith('.gpkg') || name.endsWith('.geopackage')) return 'geopackage'
  return 'other'
}

// Convenience wrappers
export const track = {
  toolView: () => trackEvent('tool_view'),

  sampleStarted: () => trackEvent('sample_started'),

  fileSelected: (file: File) =>
    trackEvent('file_selected', {
      file_type: fileTypeFromFile(file),
      file_size_bucket: fileSizeBucket(file.size),
    }),

  parseSuccess: () => trackEvent('parse_success'),

  parseError: (error_code: string) => trackEvent('parse_error', { error_code }),

  crsResult: (status: string, epsg?: number, candidate_count?: number) => {
    const event =
      status === 'FOUND' ? 'crs_found' : status === 'GUESSED' ? 'crs_guessed' : 'crs_unknown'
    trackEvent(event, { crs_status: status, crs_epsg: epsg, candidate_count })
  },

  candidateViewed: () => trackEvent('candidate_viewed'),

  candidateSelected: (crs_status?: string) => trackEvent('candidate_selected', { crs_status }),

  mapVerified: () => trackEvent('map_verified'),

  exportPrj: () => trackEvent('export_prj'),

  exportCorrectedFile: () => trackEvent('export_corrected_file'),

  feedbackCorrect: (crs_epsg?: number) => trackEvent('feedback_correct', { crs_epsg }),

  feedbackWrong: (crs_epsg?: number) => trackEvent('feedback_wrong', { crs_epsg }),

  aiExplain: () => trackEvent('ai_explain'),

  geolibreShare: () => trackEvent('geolibre_share'),
}
