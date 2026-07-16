import type { Env } from '../env'
import { allowedOrigin, json } from '../http'
import { recordSecurityDenial } from '../telemetry'

const protocol = 'pf-300-v1'
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-5][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i
const token = /^[a-f0-9]{64}$/
const encoder = new TextEncoder()

async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(value))
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

function bearer(request: Request): string | null {
  const value = request.headers.get('authorization')
  const match = value?.match(/^Bearer ([a-f0-9]{64})$/i)
  return match ? match[1].toLowerCase() : null
}

function enabled(env: Env, flag: keyof Env): boolean { return env[flag] === '1' }

function publicResponse(response: Response, env: Env, request: Request): Response {
  const headers = new Headers(response.headers)
  headers.set('cache-control', 'no-store')
  const origin = request.headers.get('origin') || ''
  if (allowedOrigin(origin, env)) {
    headers.set('access-control-allow-origin', origin)
    headers.set('access-control-allow-credentials', 'true')
    headers.set('vary', 'origin')
  }
  return new Response(response.body, { status: response.status, headers })
}

function unavailable(env: Env, request: Request): Response {
  return json({ version: '1.0', code: 'NOT_FOUND', stage: 'create', retryable: false, userAction: 'none', correlationId: crypto.randomUUID() }, 404, env, request, { 'cache-control': 'no-store' })
}

function invalid(env: Env, request: Request, stage: 'create' | 'upload' | 'confirm'): Response {
  return json({ version: '1.0', code: 'INVALID_REQUEST', stage, retryable: false, userAction: 'correct_input', correlationId: crypto.randomUUID() }, 400, env, request, { 'cache-control': 'no-store' })
}

async function body(request: Request, maximum: number): Promise<Record<string, unknown> | null> {
  if (request.headers.get('content-type')?.split(';', 1)[0].trim().toLowerCase() !== 'application/json') return null
  const header = request.headers.get('content-length')
  if (header !== null && (!/^\d+$/.test(header) || Number(header) > maximum)) return null
  if (!request.body) return null
  const reader = request.body.getReader(); const chunks: Uint8Array[] = []; let total = 0
  try {
    while (true) {
      const next = await reader.read(); if (next.done) break
      total += next.value.byteLength
      if (total > maximum) { await reader.cancel('PF302_BODY_LIMIT'); return null }
      chunks.push(next.value)
    }
  } finally { reader.releaseLock() }
  const bytes = new Uint8Array(total); let offset = 0
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength }
  try {
    const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: false }).decode(bytes)
    const parsed = JSON.parse(text)
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed as Record<string, unknown> : null
  } catch { return null }
}

function startsNewServerWork(parts: string[], method: string): boolean {
  if (parts.length === 2 && method === 'POST') return true
  return method === 'POST' && ['upload-complete', 'submit', 'retry'].includes(parts[3] ?? '') || method === 'GET' && parts[3] === 'inspection'
}

async function privateCall(request: Request, env: Env, route: string, body: Record<string, unknown> = {}, owner?: string): Promise<Response> {
  const ownerHash = owner ? await sha256(owner) : undefined
  const response = await env.CONVERSION_SERVICE.fetch('https://conversion.internal/internal/pf300', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-projectionfinder-internal-protocol': protocol },
    body: JSON.stringify({ version: protocol, route, ...(ownerHash ? { ownerHash } : {}), body }),
  })
  // The internal service is the authority for status and response shape. It only
  // returns public JSON or a streamed download; preserve no-store unconditionally.
  return publicResponse(response, env, request)
}

export async function handleConversion(request: Request, env: Env, url: URL, method: string): Promise<Response> {
  const parts = url.pathname.split('/').filter(Boolean)
  if (parts[0] !== 'v1' || parts[1] !== 'conversions') return unavailable(env, request)
  if (env.PF302_SERVER_ENABLED !== '1' && startsNewServerWork(parts, method)) {
    const correlationId = crypto.randomUUID()
    recordSecurityDenial('conversion', 'gate', 'PF302_SERVER_DISABLED', 'none', 'server_enabled', correlationId)
    return json({ version: '1.0', code: 'NOT_FOUND', stage: 'create', retryable: false, userAction: 'none', correlationId }, 404, env, request, { 'cache-control': 'no-store' })
  }
  if (parts.length === 2 && method === 'POST') {
    if (!enabled(env, 'PF300_CREATE_ENABLED')) return unavailable(env, request)
    const parsed = await body(request, 2 * 1024)
    if (!parsed) return invalid(env, request, 'create')
    return privateCall(request, env, 'create', parsed)
  }
  const jobId = parts[2]
  if (!uuid.test(jobId ?? '')) return unavailable(env, request)
  const owner = bearer(request)
  if (!owner) return unavailable(env, request)
  if (parts.length === 3 && method === 'GET') {
    if (!enabled(env, 'PF300_STATUS_ENABLED')) return unavailable(env, request)
    return privateCall(request, env, 'status', { jobId, etag: request.headers.get('if-none-match') }, owner)
  }
  if (parts.length === 4 && parts[3] === 'upload-complete' && method === 'POST') {
    if (!enabled(env, 'PF300_UPLOAD_COMPLETE_ENABLED')) return unavailable(env, request)
    const parsed = await body(request, 2 * 1024)
    if (!parsed) return invalid(env, request, 'upload')
    return privateCall(request, env, 'complete', { jobId, request: parsed }, owner)
  }
  if (parts.length === 4 && parts[3] === 'inspection' && method === 'GET') {
    if (!enabled(env, 'PF300_INSPECTION_ENABLED')) return unavailable(env, request)
    return privateCall(request, env, 'inspection', { jobId }, owner)
  }
  if (parts.length === 4 && parts[3] === 'submit' && method === 'POST') {
    if (!enabled(env, 'PF300_SUBMIT_ENABLED')) return unavailable(env, request)
    const parsed = await body(request, 32 * 1024)
    if (!parsed) return invalid(env, request, 'confirm')
    return privateCall(request, env, 'submit', { jobId, request: parsed, idempotencyKey: request.headers.get('idempotency-key') }, owner)
  }
  if (parts.length === 4 && parts[3] === 'cancel' && method === 'POST') {
    if (!enabled(env, 'PF301_CANCEL_ENABLED')) return unavailable(env, request)
    return privateCall(request, env, 'cancel', { jobId }, owner)
  }
  if (parts.length === 4 && parts[3] === 'retry' && method === 'POST') {
    if (!enabled(env, 'PF301_RETRY_ENABLED')) return unavailable(env, request)
    const idempotencyKey = request.headers.get('idempotency-key')
    if (!idempotencyKey) return invalid(env, request, 'confirm')
    return privateCall(request, env, 'retry', { jobId, idempotencyKey }, owner)
  }
  if (parts.length === 4 && parts[3] === 'receipt' && method === 'GET') {
    if (!enabled(env, 'PF300_RECEIPT_ENABLED')) return unavailable(env, request)
    return privateCall(request, env, 'receipt', { jobId }, owner)
  }
  if (parts[3] === 'downloads' && parts.length === 5 && method === 'POST') {
    if (!enabled(env, 'PF300_DOWNLOAD_ENABLED')) return unavailable(env, request)
    return privateCall(request, env, 'download', { jobId, artifactId: parts[4] }, owner)
  }
  return unavailable(env, request)
}

export async function handleDownloadConsume(request: Request, env: Env, url: URL): Promise<Response> {
  const tokenValue = url.pathname.split('/').filter(Boolean)
  if (tokenValue.length !== 3 || tokenValue[0] !== 'v1' || tokenValue[1] !== 'downloads' || !token.test(tokenValue[2])) return unavailable(env, request)
  if (!enabled(env, 'PF300_DOWNLOAD_ENABLED')) return unavailable(env, request)
  const response = await env.CONVERSION_SERVICE.fetch('https://conversion.internal/internal/pf300', {
    method: 'POST', headers: { 'content-type': 'application/json', 'x-projectionfinder-internal-protocol': protocol },
    body: JSON.stringify({ version: protocol, route: 'consume-download', token: tokenValue[2] }),
  })
  return publicResponse(response, env, request)
}
