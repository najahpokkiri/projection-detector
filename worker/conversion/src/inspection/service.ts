import { PF203_CODES, PF203_LIMITS, type InspectionCapabilities, type InspectionInput, type InspectionOutcome, type InspectionRequest, parseContainerInspection, validateInspectionInput, validateInspectionRequest } from './protocol'
import { ConversionJobRepository } from '../repository/job-repository'

type ContainerStartOptions = { ports: number[]; cancellationOptions: { abort: AbortSignal; instanceGetTimeoutMS: number; portReadyTimeoutMS: number } }
type ContainerNamespace = { getByName(name: string): { startAndWaitForPorts(options?: ContainerStartOptions): Promise<void>; fetch(request: Request): Promise<Response> } }
type PrivateObject = { body: ReadableStream<Uint8Array>; size: number; httpMetadata?: { contentType?: string } }
type PrivateBucket = { get(key: string): Promise<PrivateObject | null> }
export type InspectionEnvironment = {
  CONVERSION_CONTAINER: ContainerNamespace; CONVERSION_PRIVATE: PrivateBucket; CONVERSION_JOBS: D1Database
  INSPECTION_GEOJSON_ENABLED: '0' | '1'; INSPECTION_SHAPEFILE_ZIP_ENABLED: '0' | '1'; INSPECTION_GEOTIFF_ENABLED: '0' | '1'
}

const MAX_CONTAINER_WORK = 1
type ContainerWorkState = { active: number }
const containerWorkState = (() => {
  const scope = globalThis as typeof globalThis & { __pf302ContainerWork?: ContainerWorkState }
  return scope.__pf302ContainerWork ??= { active: 0 }
})()

/** Both inspection and PF-204 execute share the single lite Container slot. */
export function acquireContainerWork(): (() => void) | null {
  if (containerWorkState.active >= MAX_CONTAINER_WORK) return null
  containerWorkState.active += 1
  let released = false
  return () => {
    if (!released) { released = true; containerWorkState.active -= 1 }
  }
}
const singleton = (headers: Headers, name: string): string | null => {
  const value = headers.get(name)
  return value !== null && value.length > 0 && !value.includes(',') ? value : null
}

export function inspectionCapabilities(env: Omit<InspectionEnvironment, 'CONVERSION_CONTAINER' | 'CONVERSION_PRIVATE' | 'CONVERSION_JOBS'>): InspectionCapabilities {
  return { geojson: env.INSPECTION_GEOJSON_ENABLED === '1', shapefileZip: env.INSPECTION_SHAPEFILE_ZIP_ENABLED === '1', geotiff: env.INSPECTION_GEOTIFF_ENABLED === '1' }
}

async function boundedJson(response: Response): Promise<unknown> {
  const declared = singleton(response.headers, 'content-length')
  if (declared === null || !/^\d+$/.test(declared) || Number(declared) > PF203_LIMITS.maxContainerJsonBytes || singleton(response.headers, 'content-type') !== 'application/json') throw new Error('PF203_RESPONSE_HEADERS')
  if (!response.body) throw new Error('PF203_EMPTY_RESPONSE')
  const reader = response.body.getReader(); const chunks: Uint8Array[] = []; let total = 0
  try {
    while (true) {
      const { done, value } = await reader.read(); if (done) break
      total += value.byteLength
      if (total > PF203_LIMITS.maxContainerJsonBytes) throw new Error('PF203_RESPONSE_TOO_LARGE')
      chunks.push(value)
    }
  } finally { reader.releaseLock() }
  if (total !== Number(declared)) throw new Error('PF203_RESPONSE_LENGTH')
  const bytes = new Uint8Array(total); let offset = 0
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength }
  return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
}

/** Loads PF-202 authority itself; object identity never crosses this request boundary. */
export async function inspectPrivateArtifact(env: InspectionEnvironment, request: InspectionRequest): Promise<InspectionOutcome> {
  const requestCheck = validateInspectionRequest(request)
  if (!requestCheck.ok) return requestCheck
  const repository = new ConversionJobRepository(env.CONVERSION_JOBS)
  // The expiry comparison is Worker-owned authority, not caller input.
  const observedAt = new Date().toISOString()
  const input = await repository.loadCurrentInspectionInput(request.jobId, request.capabilityHash, observedAt).catch(() => null)
  if (!input) return { ok: false, code: PF203_CODES.INVALID_REQUEST }
  const admission = validateInspectionInput(input, inspectionCapabilities(env))
  if (!admission.ok) return admission
  const release = acquireContainerWork()
  if (!release) return { ok: false, code: PF203_CODES.RESOURCE_LIMIT }
  let failureStage = 'object'
  try {
    const object = await env.CONVERSION_PRIVATE.get(`${input.jobId}/input/upload`)
    if (!object || object.size !== input.bytes || object.httpMetadata?.contentType !== input.mimeType) return { ok: false, code: PF203_CODES.INVALID_REQUEST }
    // The account has one private Container slot. Reuse the same singleton as
    // execution so an idle named instance cannot block inspection scheduling.
    const container = env.CONVERSION_CONTAINER.getByName('projectionfinder-conversion-runtime-v1')
    failureStage = 'start'
    const startAbort = new AbortController()
    const startTimer = setTimeout(() => startAbort.abort(), PF203_LIMITS.containerStartTimeoutMs)
    try {
      await container.startAndWaitForPorts({
        ports: [8080],
        cancellationOptions: {
          abort: startAbort.signal,
          instanceGetTimeoutMS: PF203_LIMITS.containerStartTimeoutMs,
          portReadyTimeoutMS: PF203_LIMITS.containerStartTimeoutMs,
        },
      })
    } finally { clearTimeout(startTimer) }
    const fetchAbort = new AbortController()
    const fetchTimer = setTimeout(() => fetchAbort.abort(), PF203_LIMITS.containerFetchTimeoutMs)
    try {
      failureStage = 'fetch'
      const response = await container.fetch(new Request('http://projectionfinder-conversion/inspect', {
        method: 'POST', headers: {
          'content-type': 'application/octet-stream', 'content-length': String(input.bytes),
          'x-pf203-job-id': input.jobId, 'x-pf203-artifact-id': input.artifactId, 'x-pf203-mime-type': input.mimeType,
          'x-pf203-bytes': String(input.bytes), 'x-pf203-sha256': input.sha256, 'x-pf203-driver': admission.driver,
        }, body: object.body, signal: fetchAbort.signal, duplex: 'half',
      } as RequestInit & { duplex: 'half' }))
      failureStage = 'response'
      if (response.status >= 500) return { ok: false, code: PF203_CODES.CONTAINER_UNAVAILABLE }
      if (response.status < 200 || (response.status >= 300 && response.status < 400)) return { ok: false, code: PF203_CODES.CONTAINER_PROTOCOL }
      let payload: unknown
      try { payload = await boundedJson(response) } catch (error) {
        console.warn('pf203_container_protocol', {
          reason: error instanceof Error ? error.message.slice(0, 80) : 'non-error-throwable',
          contentLength: response.headers.get('content-length')?.slice(0, 32) ?? null,
          contentType: response.headers.get('content-type')?.slice(0, 80) ?? null,
        })
        return { ok: false, code: PF203_CODES.CONTAINER_PROTOCOL }
      }
      const outcome = parseContainerInspection(payload, input)
      if (response.status >= 200 && response.status < 300) return outcome.ok ? outcome : { ok: false, code: PF203_CODES.CONTAINER_PROTOCOL }
      if (!outcome.ok) console.warn('pf203_container_denial', { code: outcome.code })
      return response.status >= 400 && response.status < 500 && !outcome.ok ? outcome : { ok: false, code: PF203_CODES.CONTAINER_PROTOCOL }
    } finally { clearTimeout(fetchTimer) }
  } catch (error) {
    console.error('pf203_container_unavailable', {
      stage: failureStage,
      reason: error instanceof Error ? error.message.slice(0, 240) : 'non-error-throwable',
    })
    return { ok: false, code: PF203_CODES.CONTAINER_UNAVAILABLE }
  } finally { release() }
}

export const PF203_CONTAINER_TIMEOUT_MS = PF203_LIMITS.containerFetchTimeoutMs
