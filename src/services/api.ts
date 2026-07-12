/**
 * API client for the projectionfinder-api Worker.
 *
 * Endpoints (see worker/api/src/index.ts):
 *   POST /feedback     -> { ok, id }
 *   POST /ai/explain    -> { ok, explanation, model }
 *   POST /project      -> { ok, id, url, geolibre_url }
 *   GET  /health       -> { ok, ts, model }
 *
 * The Worker URL is configurable via VITE_API_URL so dev can point at `wrangler dev`
 * and production points at the deployed Worker.
 */

const DEFAULT_API_URL = 'https://api.projectionfinder.com'

export function getApiUrl(): string {
  const env = (import.meta.env.VITE_API_URL as string | undefined) ?? ''
  return env.replace(/\/$/, '') || DEFAULT_API_URL
}

export interface FeedbackPayload {
  rating: number
  category: string
  message: string
  email?: string
  status?: string
  source?: string
}

export async function submitFeedback(payload: FeedbackPayload): Promise<{ ok: true; id: string }> {
  const res = await fetch(`${getApiUrl()}/feedback`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ ...payload, userAgent: navigator.userAgent }),
  })
  const data = await res.json()
  if (!res.ok || !data.ok) throw new Error(data.error || `request_failed_${res.status}`)
  return data
}

export async function explainResult(
  context: object,
  question?: string,
  model?: string
): Promise<{ ok: true; explanation: string; model: string }> {
  const res = await fetch(`${getApiUrl()}/ai/explain`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ context, question, model }),
  })
  const data = await res.json()
  if (!res.ok || !data.ok) throw new Error(data.error || `request_failed_${res.status}`)
  return data
}

export async function shareProject(project: unknown): Promise<{
  ok: true
  id: string
  url: string
  geolibre_url: string
}> {
  const res = await fetch(`${getApiUrl()}/project`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(project),
  })
  const data = await res.json()
  if (!res.ok || !data.ok) throw new Error(data.error || `request_failed_${res.status}`)
  return data
}

export async function pingHealth(): Promise<boolean> {
  try {
    const res = await fetch(`${getApiUrl()}/health`)
    return res.ok
  } catch {
    return false
  }
}
