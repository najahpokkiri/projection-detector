import type { Env } from '../env'
import { json } from '../http'
import { normalizeCorrelationId } from '../security'

const ALLOWED_EVENTS = new Set([
  'tool_view',
  'sample_started',
  'file_selected',
  'parse_success',
  'parse_error',
  'crs_found',
  'crs_guessed',
  'crs_unknown',
  'candidate_viewed',
  'candidate_selected',
  'map_verified',
  'export_prj',
  'export_corrected_file',
  'feedback_correct',
  'feedback_wrong',
  'ai_explain',
  'geolibre_share',
])

interface EventInput {
  event?: unknown
  file_type?: unknown
  file_size_bucket?: unknown
  crs_status?: unknown
  crs_epsg?: unknown
  candidate_count?: unknown
  error_code?: unknown
  session_id?: unknown
  schema_version?: unknown
  environment?: unknown
  page_path?: unknown
  input_method?: unknown
  locale?: unknown
  timezone?: unknown
  viewport_bucket?: unknown
  connection_type?: unknown
  candidate_rank?: unknown
  score_gap?: unknown
  correlation_id?: unknown
  synthetic?: unknown
}

export async function handleEvent(request: Request, env: Env): Promise<Response> {
  let body: EventInput
  try {
    body = (await request.json()) as EventInput
  } catch {
    return json({ ok: false, error: 'invalid_json' }, 400, env, request)
  }

  const event = String(body.event ?? '').slice(0, 40)
  if (!ALLOWED_EVENTS.has(event)) {
    return json({ ok: false, error: 'invalid_event' }, 400, env, request)
  }

  const correlationId = normalizeCorrelationId(body.correlation_id) ?? crypto.randomUUID()
  const synthetic = body.synthetic === true
  const cf = (request as Request & { cf?: Record<string, unknown> }).cf
  const country = cf && typeof cf.country === 'string' ? cf.country : ''
  const ua = request.headers.get('user-agent') || ''
  const device = /mobile|android|iphone/i.test(ua) ? 'mobile' : 'desktop'

  const result = await env.DB.prepare(
    `INSERT OR IGNORE INTO events (id, event, file_type, file_size_bucket, crs_status, crs_epsg, candidate_count, error_code, session_id, referrer, country, device, schema_version, environment, page_path, input_method, locale, timezone, viewport_bucket, connection_type, candidate_rank, score_gap, synthetic)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(
      correlationId,
      event,
      String(body.file_type ?? '').slice(0, 20),
      String(body.file_size_bucket ?? '').slice(0, 20),
      String(body.crs_status ?? '').slice(0, 20),
      body.crs_epsg != null ? Number(body.crs_epsg) || null : null,
      body.candidate_count != null ? Number(body.candidate_count) || null : null,
      String(body.error_code ?? '').slice(0, 40),
      String(body.session_id ?? '').slice(0, 80),
      request.headers.get('referer')?.slice(0, 200) || '',
      country,
      device,
      String(body.schema_version ?? '1').slice(0, 10),
      String(body.environment ?? '').slice(0, 20),
      String(body.page_path ?? '').slice(0, 200),
      String(body.input_method ?? '').slice(0, 20),
      String(body.locale ?? '').slice(0, 35),
      String(body.timezone ?? '').slice(0, 60),
      String(body.viewport_bucket ?? '').slice(0, 20),
      String(body.connection_type ?? '').slice(0, 20),
      body.candidate_rank != null ? Number(body.candidate_rank) || null : null,
      body.score_gap != null ? Number(body.score_gap) || null : null,
      synthetic ? 1 : 0
    )
    .run()

  const duplicate = result.meta.changes === 0
  return json(
    { ok: true, id: correlationId, correlation_id: correlationId, duplicate },
    duplicate ? 200 : 201,
    env,
    request,
    {
      'x-pf-correlation-id': correlationId,
      'x-pf-synthetic': String(synthetic),
      'x-pf-event-duplicate': String(duplicate),
    }
  )
}

export async function handleEventStats(request: Request, env: Env): Promise<Response> {
  const byEvent = await env.DB.prepare(
    'SELECT event, COUNT(*) as count FROM events WHERE synthetic = 0 GROUP BY event ORDER BY count DESC'
  ).all<{ event: string; count: number }>()

  const total = await env.DB.prepare(
    'SELECT COUNT(*) as count FROM events WHERE synthetic = 0'
  ).first<{
    count: number
  }>()

  const byFileType = await env.DB.prepare(
    `SELECT file_type, COUNT(*) as count FROM events WHERE synthetic = 0 AND file_type != '' GROUP BY file_type ORDER BY count DESC`
  ).all<{ file_type: string; count: number }>()

  const byCrsStatus = await env.DB.prepare(
    `SELECT crs_status, COUNT(*) as count FROM events WHERE synthetic = 0 AND crs_status != '' GROUP BY crs_status ORDER BY count DESC`
  ).all<{ crs_status: string; count: number }>()

  const last7 = await env.DB.prepare(
    "SELECT COUNT(*) as count FROM events WHERE synthetic = 0 AND created_at > datetime('now', '-7 days')"
  ).first<{ count: number }>()

  return json(
    {
      ok: true,
      total: total?.count ?? 0,
      by_event: byEvent.results ?? [],
      by_file_type: byFileType.results ?? [],
      by_crs_status: byCrsStatus.results ?? [],
      last_7_days: last7?.count ?? 0,
    },
    200,
    env,
    request
  )
}
