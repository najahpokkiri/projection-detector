/**
 * Projection Finder API Worker
 *
 * Endpoints:
 *   POST /feedback      -> store user feedback in D1 (rate-limited)
 *   GET  /feedback/stats -> aggregate feedback stats from D1
 *   POST /events        -> log a structured product funnel event to D1 (rate-limited)
 *   GET  /events/stats  -> aggregate event funnel stats from D1
 *   POST /project       -> store a .geolibre.json project in R2, return share URL
 *   GET  /p/:id         -> serve stored project with permissive CORS (for web.geolibre.app)
 *   POST /ai/explain    -> narrate CRS detection result with Workers AI (narration only)
 *   GET  /health        -> liveness probe
 *
 * Guardrails:
 *   - AI is narration only. The deterministic candidate generator in the SPA owns CRS truth.
 *   - Raw geometry is never sent to the model; the SPA sends a redacted summary.
 *   - Product events include rich structured context; raw uploads remain browser-only.
 *   - All writes are rate-limited per IP.
 */

export interface Env {
  FEEDBACK: KVNamespace
  DB: D1Database
  PROJECTS: R2Bucket
  AI: Ai
  ANALYTICS: AnalyticsEngineDataset
  ALLOWED_ORIGINS: string
  DEFAULT_AI_MODEL: string
  PROJECT_TTL_SECONDS: string
}

const JSON_HEADERS: Record<string, string> = { 'content-type': 'application/json; charset=utf-8' }

const FEEDBACK_RATE_LIMIT = 10 // per hour per IP
const PROJECT_RATE_LIMIT = 30 // per hour per IP
const AI_RATE_LIMIT = 60 // per hour per IP
const EVENTS_RATE_LIMIT = 120 // per hour per IP
const MAX_MESSAGE = 4000
const MAX_EMAIL = 320
const MAX_PROJECT_BYTES = 5 * 1024 * 1024 // 5 MB

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const startedAt = performance.now()
    const url = new URL(request.url)
    const method = request.method.toUpperCase()
    let response: Response

    try {
      response = await dispatch(request, env, ctx, url, method)
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'internal_error'
      console.error('api_error', { route: routeName(url.pathname), method, message: msg })
      response = json({ ok: false, error: msg }, 500, env, request)
    }

    recordApiRequest(env, request, url.pathname, method, response, performance.now() - startedAt)
    return response
  },
} satisfies ExportedHandler<Env>

async function dispatch(
  request: Request,
  env: Env,
  ctx: ExecutionContext,
  url: URL,
  method: string
): Promise<Response> {
  const origin = request.headers.get('origin') || ''
  if (origin && !isPublicProjectRead(url.pathname) && !allowedOrigin(origin, env)) {
    return json({ ok: false, error: 'origin_denied' }, 403, env, request)
  }
  if (method === 'OPTIONS') return handlePreflight(request, env)
  if (url.pathname === '/health' && method === 'GET') {
    return json({ ok: true, ts: Date.now(), model: env.DEFAULT_AI_MODEL }, 200, env, request)
  }

  if (method === 'POST') {
    const limit = rateLimitFor(url.pathname)
    if (limit && !(await checkRate(env, request, limit.window, limit.max))) {
      return json(
        { ok: false, error: 'rate_limited', retry_after: limit.window },
        429,
        env,
        request
      )
    }
  }

  if (url.pathname === '/feedback' && method === 'POST') return handleFeedback(request, env, ctx)
  if (url.pathname === '/feedback/stats' && method === 'GET')
    return handleFeedbackStats(request, env)
  if (url.pathname === '/events' && method === 'POST') return handleEvent(request, env)
  if (url.pathname === '/events/stats' && method === 'GET') return handleEventStats(request, env)
  if (url.pathname === '/project' && method === 'POST') return handleProject(request, env, ctx)
  if (url.pathname.startsWith('/p/') && method === 'GET') return handleGetProject(request, env, url)
  if (url.pathname === '/ai/explain' && method === 'POST') return handleAiExplain(request, env)
  return json({ ok: false, error: 'not_found', path: url.pathname }, 404, env, request)
}

function routeName(pathname: string): string {
  if (pathname.startsWith('/p/')) return 'project_get'
  const known: Record<string, string> = {
    '/health': 'health',
    '/feedback': 'feedback',
    '/feedback/stats': 'feedback_stats',
    '/events': 'events',
    '/events/stats': 'events_stats',
    '/project': 'project_create',
    '/ai/explain': 'ai_explain',
  }
  if (known[pathname]) return known[pathname]
  if (/\.(env|git|php)|wp-|wordpress/i.test(pathname)) return 'scanner_probe'
  return 'not_found'
}

function recordApiRequest(
  env: Env,
  request: Request,
  pathname: string,
  method: string,
  response: Response,
  durationMs: number
): void {
  const status = response.status
  const duplicate = response.headers.get('x-pf-event-duplicate') === 'true'
  if (duplicate) return

  const cf = (request as Request & { cf?: Record<string, unknown> }).cf ?? {}
  const route = routeName(pathname)
  const country = typeof cf.country === 'string' ? cf.country : ''
  const colo = typeof cf.colo === 'string' ? cf.colo : ''
  const statusClass = `${Math.floor(status / 100)}xx`
  const correlationId = response.headers.get('x-pf-correlation-id') || ''
  const synthetic = response.headers.get('x-pf-synthetic') === 'true'
  env.ANALYTICS.writeDataPoint({
    indexes: [route],
    blobs: [method, route, statusClass, country, colo, correlationId, synthetic ? 'synthetic' : ''],
    doubles: [status, Math.round(durationMs * 100) / 100, 1],
  })
  console.log('api_request', {
    route,
    method,
    status,
    duration_ms: Math.round(durationMs * 100) / 100,
    country,
    colo,
    ray_id: request.headers.get('cf-ray') ?? '',
    correlation_id: correlationId,
    synthetic,
  })
}

// ---------------------------------------------------------------------------
// Feedback
// ---------------------------------------------------------------------------

interface FeedbackInput {
  rating?: unknown
  category?: unknown
  message?: unknown
  email?: unknown
  status?: unknown
  userAgent?: unknown
  source?: unknown
}

async function handleFeedback(
  request: Request,
  env: Env,
  _ctx: ExecutionContext
): Promise<Response> {
  let body: FeedbackInput
  try {
    body = (await request.json()) as FeedbackInput
  } catch {
    return json({ ok: false, error: 'invalid_json' }, 400, env, request)
  }

  const rating = Number(body.rating)
  if (!Number.isFinite(rating) || rating < 1 || rating > 5) {
    return json(
      { ok: false, error: 'invalid_rating', detail: 'rating must be 1-5' },
      400,
      env,
      request
    )
  }

  const category = String(body.category ?? 'general').slice(0, 40)
  const message = String(body.message ?? '').slice(0, MAX_MESSAGE)
  const email = body.email ? String(body.email).slice(0, MAX_EMAIL) : ''
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return json({ ok: false, error: 'invalid_email' }, 400, env, request)
  }
  const status = body.status ? String(body.status).slice(0, 20) : ''
  const source = String(body.source ?? 'panel').slice(0, 20)

  const id = crypto.randomUUID()
  const ip = clientIp(request)
  const ipHash = await sha1(ip || 'unknown')

  await env.DB.prepare(
    'INSERT INTO feedback (id, rating, category, message, email, status, user_agent, ip_hash, source) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
  )
    .bind(
      id,
      rating,
      category,
      message,
      email,
      status,
      String(body.userAgent ?? '').slice(0, 200),
      ipHash,
      source
    )
    .run()

  return json({ ok: true, id }, 201, env, request)
}

async function handleFeedbackStats(request: Request, env: Env): Promise<Response> {
  const total = await env.DB.prepare('SELECT COUNT(*) as count FROM feedback').first<{
    count: number
  }>()
  const byCategory = await env.DB.prepare(
    'SELECT category, COUNT(*) as count FROM feedback GROUP BY category ORDER BY count DESC'
  ).all<{ category: string; count: number }>()
  const avgRating = await env.DB.prepare('SELECT AVG(rating) as avg FROM feedback').first<{
    avg: number | null
  }>()
  const last7 = await env.DB.prepare(
    "SELECT COUNT(*) as count FROM feedback WHERE created_at > datetime('now', '-7 days')"
  ).first<{ count: number }>()

  return json(
    {
      ok: true,
      total: total?.count ?? 0,
      by_category: byCategory.results ?? [],
      avg_rating: avgRating?.avg ?? 0,
      last_7_days: last7?.count ?? 0,
    },
    200,
    env,
    request
  )
}

// ---------------------------------------------------------------------------
// Funnel events (structured product analytics; raw file content remains browser-only)
// ---------------------------------------------------------------------------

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

async function handleEvent(request: Request, env: Env): Promise<Response> {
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

async function handleEventStats(request: Request, env: Env): Promise<Response> {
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

// ---------------------------------------------------------------------------
// GeoLibre project sharing
// ---------------------------------------------------------------------------

async function handleProject(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  const contentType = request.headers.get('content-type') || ''
  let raw: ArrayBuffer
  try {
    raw = await request.arrayBuffer()
  } catch {
    return json({ ok: false, error: 'invalid_body' }, 400, env, request)
  }

  if (raw.byteLength === 0 || raw.byteLength > MAX_PROJECT_BYTES) {
    return json(
      { ok: false, error: 'invalid_size', max_bytes: MAX_PROJECT_BYTES },
      400,
      env,
      request
    )
  }

  // Validate it is parseable JSON (a .geolibre.json project)
  let parsed: unknown
  try {
    parsed = JSON.parse(new TextDecoder().decode(raw))
  } catch {
    return json({ ok: false, error: 'invalid_json' }, 400, env, request)
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return json({ ok: false, error: 'invalid_project_shape' }, 400, env, request)
  }

  const id = crypto.randomUUID()
  const key = `projects/${id}.geolibre.json`

  // R2 has no per-object TTL; expiry is handled by a bucket lifecycle rule
  // (configure on `projectionfinder-projects` to delete objects older than PROJECT_TTL_SECONDS).
  await env.PROJECTS.put(key, raw, {
    httpMetadata: { contentType: 'application/json' },
    customMetadata: { created: new Date().toISOString(), origin: requestOrigin(request) || '' },
  })

  ctx.waitUntil(incrementProjectCount(env))

  // The share URL is this Worker's own /p/:id route so we control CORS.
  const base = new URL(request.url)
  base.pathname = `/p/${id}`
  const shareUrl = base.toString()

  // GeoLibre web deep link
  const geolibreUrl = `https://web.geolibre.app/?url=${encodeURIComponent(shareUrl)}&layout=compact`

  return json({ ok: true, id, url: shareUrl, geolibre_url: geolibreUrl }, 201, env, request)
}

async function handleGetProject(request: Request, env: Env, url: URL): Promise<Response> {
  const id = url.pathname.slice('/p/'.length)
  if (!id || !/^[a-f0-9-]{30,}$/i.test(id)) {
    return json({ ok: false, error: 'invalid_id' }, 400, env, request)
  }
  const obj = await env.PROJECTS.get(`projects/${id}.geolibre.json`)
  if (!obj) return json({ ok: false, error: 'not_found' }, 404, env, request)

  const headers: Record<string, string> = {
    'content-type': obj.httpMetadata?.contentType || 'application/json; charset=utf-8',
    'cache-control': 'public, max-age=3600',
    'access-control-allow-origin': '*',
  }
  return new Response(obj.body, { status: 200, headers })
}

async function incrementProjectCount(env: Env): Promise<void> {
  const key = 'meta:project_count'
  const cur = Number(await env.FEEDBACK.get(key)) || 0
  await env.FEEDBACK.put(key, String(cur + 1))
}

// ---------------------------------------------------------------------------
// AI narration
// ---------------------------------------------------------------------------

interface ExplainInput {
  context?: unknown
  model?: unknown
  question?: unknown
}

async function handleAiExplain(request: Request, env: Env): Promise<Response> {
  let body: ExplainInput
  try {
    body = (await request.json()) as ExplainInput
  } catch {
    return json({ ok: false, error: 'invalid_json' }, 400, env, request)
  }

  const context = body.context
  if (typeof context !== 'object' || context === null || Array.isArray(context)) {
    return json({ ok: false, error: 'invalid_context' }, 400, env, request)
  }

  // Bound the context payload so the model prompt stays cheap.
  const contextJson = JSON.stringify(context).slice(0, 6000)

  const question = String(
    body.question ?? 'Explain what this CRS result means in plain language.'
  ).slice(0, 500)
  const requestedModel = String(body.model ?? '').slice(0, 80)
  const model = isAllowedModel(requestedModel) ? requestedModel : env.DEFAULT_AI_MODEL

  const system =
    'You are a concise GIS assistant embedded in Projection Finder, a browser tool that detects the Coordinate Reference System (CRS) of geospatial files. ' +
    'You ONLY narrate and explain results that the deterministic detector already produced. ' +
    'You must NEVER invent, guess, or override an EPSG code, candidate, or score — those are authoritative and provided to you. ' +
    'You must NEVER claim certainty when the detector status is GUESSED or UNKNOWN. ' +
    'Explain the evidence in plain language, in 2-4 short sentences, British English. Do not show reasoning steps.'

  const userPrompt = `${question}\n\nDetector context (redacted; no raw geometry):\n${contextJson}`

  const aiResult = await env.AI.run(model, {
    messages: [
      { role: 'system', content: system },
      { role: 'user', content: userPrompt },
    ],
    max_tokens: 1024,
  })

  const choices = (aiResult as { choices?: Array<{ message?: { content?: string } }> }).choices
  const explanation = choices?.[0]?.message?.content ?? ''

  if (!explanation) {
    return json({ ok: false, error: 'ai_empty' }, 502, env, request)
  }

  return json({ ok: true, explanation, model }, 200, env, request)
}

const ALLOWED_AI_MODELS = new Set([
  '@cf/zai-org/glm-4.7-flash',
  '@cf/moonshotai/kimi-k2.6',
  '@cf/meta/llama-3.1-8b-instruct',
])

function isAllowedModel(m: string): boolean {
  return ALLOWED_AI_MODELS.has(m)
}

// ---------------------------------------------------------------------------
// CORS + rate limiting
// ---------------------------------------------------------------------------

function handlePreflight(request: Request, env: Env): Response {
  const origin = request.headers.get('origin') || ''
  const headers: Record<string, string> = {
    'access-control-allow-methods': 'GET, POST, OPTIONS',
    'access-control-allow-headers': 'content-type',
    'access-control-max-age': '86400',
    vary: 'origin',
  }
  const allowed = allowedOrigin(origin, env)
  if (!allowed) return new Response(null, { status: 403, headers })
  headers['access-control-allow-origin'] = origin
  headers['access-control-allow-credentials'] = 'true'
  return new Response(null, { status: 204, headers })
}

function json(
  body: unknown,
  status: number,
  env: Env,
  request: Request,
  extraHeaders: Record<string, string> = {}
): Response {
  const origin = request.headers.get('origin') || ''
  const headers: Record<string, string> = { ...JSON_HEADERS, ...extraHeaders }
  if (allowedOrigin(origin, env)) {
    headers['access-control-allow-origin'] = origin
    headers['access-control-allow-credentials'] = 'true'
    headers['vary'] = 'origin'
  }
  return new Response(JSON.stringify(body), { status, headers })
}

function allowedOrigin(origin: string, env: Env): boolean {
  if (!origin) return false
  const list = (env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
  return list.includes(origin)
}

function isPublicProjectRead(pathname: string): boolean {
  return pathname.startsWith('/p/')
}

function normalizeCorrelationId(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const correlationId = value.trim()
  return /^[A-Za-z0-9][A-Za-z0-9_-]{7,79}$/.test(correlationId) ? correlationId : null
}

function rateLimitFor(pathname: string): { window: number; max: number } | null {
  if (pathname === '/feedback') return { window: 3600, max: FEEDBACK_RATE_LIMIT }
  if (pathname === '/project') return { window: 3600, max: PROJECT_RATE_LIMIT }
  if (pathname === '/ai/explain') return { window: 3600, max: AI_RATE_LIMIT }
  if (pathname === '/events') return { window: 3600, max: EVENTS_RATE_LIMIT }
  return null
}

async function checkRate(
  env: Env,
  request: Request,
  window: number,
  max: number
): Promise<boolean> {
  const ip = clientIp(request) || 'unknown'
  const bucket = `${ip}:${Math.floor(Date.now() / (window * 1000))}`
  const key = `rl:${rateLimitForPath(request.url)}:${await sha1(bucket)}`
  const cur = Number(await env.FEEDBACK.get(key)) || 0
  if (cur >= max) return false
  await env.FEEDBACK.put(key, String(cur + 1), { expirationTtl: window + 10 })
  return true
}

function rateLimitForPath(rawUrl: string): string {
  try {
    return new URL(rawUrl).pathname.replace('/', '_')
  } catch {
    return '_'
  }
}

// ---------------------------------------------------------------------------
// utils
// ---------------------------------------------------------------------------

function clientIp(request: Request): string | null {
  const cf = (request as Request & { cf?: Record<string, unknown> }).cf
  if (cf && typeof cf === 'object' && typeof cf.ip === 'string') return cf.ip
  return request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || null
}

function requestOrigin(request: Request): string | null {
  return request.headers.get('origin')
}

async function sha1(input: string): Promise<string> {
  const data = new TextEncoder().encode(input)
  const hash = await crypto.subtle.digest('SHA-1', data)
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('')
}
