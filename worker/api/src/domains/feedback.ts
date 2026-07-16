import type { Env } from '../env'
import { json } from '../http'
import { clientIp } from '../security'

const MAX_MESSAGE = 4000
const MAX_EMAIL = 320

interface FeedbackInput {
  rating?: unknown
  category?: unknown
  message?: unknown
  email?: unknown
  status?: unknown
  userAgent?: unknown
  source?: unknown
}

export async function handleFeedback(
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

export async function handleFeedbackStats(request: Request, env: Env): Promise<Response> {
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

async function sha1(input: string): Promise<string> {
  const data = new TextEncoder().encode(input)
  const hash = await crypto.subtle.digest('SHA-1', data)
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('')
}
