import type { Env } from '../env'
import { json } from '../http'
import { requestOrigin } from '../security'

const MAX_PROJECT_BYTES = 5 * 1024 * 1024 // 5 MB

export async function handleProject(
  request: Request,
  env: Env,
  ctx: ExecutionContext
): Promise<Response> {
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

export async function handleGetProject(request: Request, env: Env, url: URL): Promise<Response> {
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
