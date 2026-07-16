/**
 * Product funnel event tracking.
 *
 * Sends structured workflow and client context to the Worker. Raw file contents
 * remain browser-only. Delivery prefers sendBeacon and falls back to keepalive fetch.
 * The Worker accepts credentialed CORS requests from production origins, so an accepted
 * beacon is a single delivery attempt rather than a second fetch that could duplicate it.
 *
 * Event taxonomy (matches the SEO audit Priority 0 list):
 *   tool_view, sample_started, file_selected, parse_success, parse_error,
 *   crs_found, crs_guessed, crs_unknown, candidate_viewed, candidate_selected,
 *   map_verified, export_prj, export_corrected_file, feedback_correct,
 *   feedback_wrong, ai_explain, geolibre_share
 */

const SESSION_KEY = 'pf_session_id'
const SCHEMA_VERSION = '3'

export interface EventProps {
  file_type?: string
  file_size_bucket?: string
  crs_status?: string
  crs_epsg?: number
  candidate_count?: number
  error_code?: string
  input_method?: string
  candidate_rank?: number
  score_gap?: number
  /** Pseudonymous event identifier used to reconcile browser, API, AE, and D1 evidence. */
  correlation_id?: string
  /** Reserved for explicitly marked QA/canary events; never inferred from environment. */
  synthetic?: boolean
}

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

export function trackEvent(event: string, props: EventProps = {}): void {
  const payload = {
    event,
    session_id: getSessionId(),
    schema_version: SCHEMA_VERSION,
    correlation_id: props.correlation_id || crypto.randomUUID(),
    synthetic: props.synthetic === true,
    environment: import.meta.env.PROD ? 'production' : 'development',
    page_path: typeof location !== 'undefined' ? location.pathname : '',
    locale: typeof navigator !== 'undefined' ? navigator.language : '',
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone ?? '',
    viewport_bucket: viewportBucket(),
    connection_type: connectionType(),
    file_type: props.file_type,
    file_size_bucket: props.file_size_bucket,
    crs_status: props.crs_status,
    crs_epsg: props.crs_epsg,
    candidate_count: props.candidate_count,
    error_code: props.error_code,
    input_method: props.input_method,
    candidate_rank: props.candidate_rank,
    score_gap: props.score_gap,
  }

  try {
    const body = JSON.stringify(payload)
    if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
      const accepted = navigator.sendBeacon(
        `${getApiUrl()}/events`,
        new Blob([body], { type: 'application/json' })
      )
      if (accepted) return
    }
    fetch(`${getApiUrl()}/events`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body,
      keepalive: true,
      credentials: 'include',
    }).catch(() => {})
  } catch {
    // fire-and-forget — never block the UI
  }
}

function viewportBucket(): string {
  if (typeof window === 'undefined') return ''
  if (window.innerWidth < 640) return 'small'
  if (window.innerWidth < 1024) return 'medium'
  if (window.innerWidth < 1440) return 'large'
  return 'xlarge'
}

function connectionType(): string {
  if (typeof navigator === 'undefined') return ''
  const connection = (navigator as Navigator & { connection?: { effectiveType?: string } })
    .connection
  return connection?.effectiveType ?? ''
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

  parseSuccess: (input_method?: string) => trackEvent('parse_success', { input_method }),

  parseError: (error_code: string) => trackEvent('parse_error', { error_code }),

  crsResult: (status: string, epsg?: number, candidate_count?: number, input_method?: string) => {
    const event =
      status === 'FOUND' ? 'crs_found' : status === 'GUESSED' ? 'crs_guessed' : 'crs_unknown'
    trackEvent(event, { crs_status: status, crs_epsg: epsg, candidate_count, input_method })
  },

  candidateViewed: () => trackEvent('candidate_viewed'),

  candidateSelected: (
    crs_status?: string,
    crs_epsg?: number,
    candidate_rank?: number,
    score_gap?: number
  ) => trackEvent('candidate_selected', { crs_status, crs_epsg, candidate_rank, score_gap }),

  mapVerified: () => trackEvent('map_verified'),

  exportPrj: () => trackEvent('export_prj'),

  exportCorrectedFile: () => trackEvent('export_corrected_file'),

  feedbackCorrect: (crs_epsg?: number) => trackEvent('feedback_correct', { crs_epsg }),

  feedbackWrong: (crs_epsg?: number) => trackEvent('feedback_wrong', { crs_epsg }),

  aiExplain: () => trackEvent('ai_explain'),

  geolibreShare: () => trackEvent('geolibre_share'),
}
