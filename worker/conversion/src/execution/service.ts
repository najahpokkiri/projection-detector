import { PF204_LIMITS, PF204_PROTOCOL_VERSION, type ExecutionFailure, type ExecutionPlan, type Pf204ErrorCode, type VectorDriver } from './protocol'

export type CanonicalInput = { jobId: string; artifactId: string; objectKey: string; mimeType: string; bytes: number; sha256: string }
/** Durable Workflow step results must stay below the platform's 1 MiB result limit. */
export type ContainerOutput = { objectKey: string; byteCount: number; sha256: string; driver: VectorDriver; mimeType: string; gdalVersion: string }
export type ExecutionOutcome = { ok: true; output: ContainerOutput } | ExecutionFailure

type PrivateObject = { body: ReadableStream<Uint8Array> | null; size: number }
type PrivateBucket = {
  get(key: string): Promise<PrivateObject | null>
  put(key: string, value: ArrayBuffer, options: { httpMetadata: { contentType: string } }): Promise<unknown>
}
type ContainerStub = { startAndWaitForPorts(): Promise<void>; fetch(request: Request): Promise<Response> }
type ContainerNamespace = { getByName(name: string): ContainerStub }
export type ExecutionEnvironment = { CONVERSION_PRIVATE: PrivateBucket; CONVERSION_CONTAINER: ContainerNamespace }

const hex = (data: ArrayBuffer): string => Array.from(new Uint8Array(data), (value) => value.toString(16).padStart(2, '0')).join('')
const contentType = /^application\/(?:geo\+json|geopackage\+sqlite3|zip)$/
const responseHeader = (response: Response, name: string): string | null => response.headers.get(name)

async function readBoundedBody(body: ReadableStream<Uint8Array>, maximum: number): Promise<ArrayBuffer | null> {
  const reader = body.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  try {
    while (true) {
      const next = await reader.read()
      if (next.done) break
      size += next.value.byteLength
      if (size > maximum) {
        await reader.cancel('PF204_OUTPUT_TOO_LARGE')
        return null
      }
      chunks.push(next.value)
    }
  } finally {
    reader.releaseLock()
  }
  const output = new Uint8Array(size)
  let offset = 0
  for (const chunk of chunks) { output.set(chunk, offset); offset += chunk.byteLength }
  return output.buffer
}

/** Streams only the PF-202 canonical object to the private Container endpoint. */
export async function executePrivateVectorPlan(env: ExecutionEnvironment, input: CanonicalInput, attemptNo: number, plan: ExecutionPlan, outputKey: string): Promise<ExecutionOutcome> {
  if (!Number.isSafeInteger(attemptNo) || attemptNo < 1 || input.objectKey !== `${input.jobId}/input/upload` || !Number.isSafeInteger(input.bytes) || input.bytes < 1 || input.bytes > PF204_LIMITS.maxInputBytes) return { ok: false, code: 'PF204_INVALID_REQUEST' }
  const object = await env.CONVERSION_PRIVATE.get(input.objectKey)
  if (!object || !object.body || object.size !== input.bytes) return { ok: false, code: 'PF204_INVALID_REQUEST' }
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), PF204_LIMITS.timeoutMs)
  try {
    const container = env.CONVERSION_CONTAINER.getByName('projectionfinder-conversion-control')
    await container.startAndWaitForPorts()
    const response = await container.fetch(new Request('http://projectionfinder-conversion/execute', {
      method: 'POST', signal: controller.signal,
      headers: {
        'content-type': input.mimeType,
        'content-length': String(input.bytes),
        'x-pf204-protocol': PF204_PROTOCOL_VERSION,
        'x-pf204-job-id': input.jobId,
        'x-pf204-artifact-id': input.artifactId,
        'x-pf204-attempt': String(attemptNo),
        'x-pf204-input-sha256': input.sha256,
        'x-pf204-plan': JSON.stringify(plan),
      }, body: object.body, duplex: 'half',
    } as RequestInit))
    if (response.status === 408 || response.status === 429 || response.status >= 500) return { ok: false, code: 'PF204_CONTAINER_UNAVAILABLE' }
    if (response.status !== 200 || !response.body) return { ok: false, code: 'PF204_EXECUTION_FAILED' }
    const declaredBytes = responseHeader(response, 'x-pf204-output-bytes')
    const declaredHash = responseHeader(response, 'x-pf204-output-sha256')
    const driver = responseHeader(response, 'x-pf204-driver')
    const gdalVersion = responseHeader(response, 'x-pf204-gdal-version')
    const mimeType = response.headers.get('content-type')
    if (!declaredBytes || !/^[1-9][0-9]{0,8}$/.test(declaredBytes) || Number(declaredBytes) > PF204_LIMITS.maxOutputBytes || !declaredHash || !/^[a-f0-9]{64}$/.test(declaredHash) || !(driver === 'GeoJSON' || driver === 'GPKG') || !gdalVersion || gdalVersion.length > 128 || !mimeType || !contentType.test(mimeType)) return { ok: false, code: 'PF204_CONTAINER_PROTOCOL' }
    const bytes = await readBoundedBody(response.body, PF204_LIMITS.maxOutputBytes)
    if (!bytes || bytes.byteLength !== Number(declaredBytes) || bytes.byteLength < 1) return { ok: false, code: 'PF204_OUTPUT_INVALID' }
    const calculated = hex(await crypto.subtle.digest('SHA-256', bytes))
    if (calculated !== declaredHash) return { ok: false, code: 'PF204_OUTPUT_INVALID' }
    await env.CONVERSION_PRIVATE.put(outputKey, bytes, { httpMetadata: { contentType: mimeType } })
    return { ok: true, output: { objectKey: outputKey, byteCount: bytes.byteLength, sha256: calculated, driver, mimeType, gdalVersion } }
  } catch (error) {
    return { ok: false, code: error instanceof DOMException && error.name === 'AbortError' ? 'PF204_CONTAINER_UNAVAILABLE' : 'PF204_CONTAINER_UNAVAILABLE' }
  } finally { clearTimeout(timeout) }
}
