/**
 * Server-side conversion API client for ProjectionFinder.
 * Calls api.projectionfinder.com to manage conversion jobs: create, upload,
 * inspect, confirm CRS, submit operations, poll status, and download results.
 */

const API_BASE = 'https://api.projectionfinder.com'

const ACCEPTED_MIME_TYPES = new Set(['application/geo+json', 'application/zip', 'image/tiff', 'image/geotiff'])

export function contentTypeForFile(file: { name: string; type: string }): string {
  const name = file.name.toLowerCase()
  if (name.endsWith('.geojson') || name.endsWith('.json')) return 'application/geo+json'
  if (name.endsWith('.zip')) return 'application/zip'
  if (name.endsWith('.tif') || name.endsWith('.tiff')) return 'image/tiff'
  if (ACCEPTED_MIME_TYPES.has(file.type)) return file.type
  return file.type || 'application/octet-stream'
}

export type ConversionStage =
  | 'upload' | 'inspect' | 'await_confirmation' | 'queued'
  | 'execute' | 'validate' | 'complete' | 'cancel' | 'cleanup' | 'finalize'

export type ConversionState =
  | 'CREATED' | 'UPLOADING' | 'READY' | 'INSPECTING' | 'NEEDS_CONFIRMATION'
  | 'QUEUED' | 'RUNNING' | 'VALIDATING' | 'SUCCEEDED' | 'CANCELLING'
  | 'CANCELLED' | 'FAILED' | 'EXPIRED'

export type InspectionCrs = {
  status: 'known' | 'candidate' | 'ambiguous' | 'unknown' | 'invalid'
  authority: string | null
  confidence: number
  axisOrder: 'xy' | 'yx' | 'unknown'
  evidence: string[]
  candidates: Array<{ authority: string; score: number; evidence: string[] }>
  requiresConfirmation: boolean
}

export type InspectionResult = {
  version: '1.0'
  jobId: string
  input: { artifactId: string; mimeType: string; bytes: number; sha256: string }
  driver: string
  layers?: Array<{ name: string; featureCount: number | null; geometryTypes: string[]; valid: boolean | null }>
  bands?: Array<{ index: number; dataType: string; nodata?: number | null; colorInterpretation?: string | null }>
  crs: InspectionCrs
  extent: [number, number, number, number] | null
  warnings: string[]
  recommendedRuntime: 'local' | 'server' | 'unsupported'
}

export type JobProgress = {
  version: '1.0'
  revision: number
  stage: ConversionStage
  percent: number
  messageCode: string
  occurredAt: string
  retrying: boolean
  cancellable: boolean
  attempt: number
}

export type JobError = {
  version: '1.0'
  code: string
  stage: string
  retryable: boolean
  userAction: string
  correlationId: string
} | null

export type ConversionJob = {
  version: '1.0'
  id: string
  state: ConversionState
  revision: number
  attempt: number
  createdAt: string
  updatedAt: string
  progress: JobProgress
  operationSummary: string[]
  artifacts: string[]
  cancellable: boolean
  retryable: boolean
  expiresAt: string
  error: JobError
  receiptId: string | null
  outputArtifactId: string | null
}

export type CreateResponse = {
  job: ConversionJob
  ownerCapability: string
  upload: {
    url: string
    method: string
    expiresAt: string
    expected: { bytes: number; sha256: string; contentType: string }
    headers: Record<string, string>
  }
}

export type ConversionOperation =
  | { operation: 'assign_crs'; crs: string }
  | { operation: 'repair' }
  | { operation: 'reproject'; sourceCrs: string; targetCrs: string }
  | { operation: 'convert'; driver: 'GeoJSON' | 'GPKG' }
  | { operation: 'package' }

const TERMINAL_STATES = new Set<ConversionState>(['SUCCEEDED', 'FAILED', 'CANCELLED', 'EXPIRED'])

async function apiFetch(path: string, options: RequestInit = {}, ownerCapability?: string): Promise<Response> {
  const headers = new Headers(options.headers)
  if (ownerCapability) headers.set('Authorization', `Bearer ${ownerCapability}`)
  if (!headers.has('Content-Type') && options.body) headers.set('Content-Type', 'application/json')
  return fetch(`${API_BASE}${path}`, { ...options, headers })
}

export async function createConversion(params: { bytes: number; sha256: string; contentType: string }): Promise<CreateResponse> {
  const response = await apiFetch('/v1/conversions', {
    method: 'POST',
    body: JSON.stringify(params),
  })
  if (!response.ok) throw new Error(`create failed: ${response.status}`)
  return response.json()
}

export async function uploadFile(uploadUrl: string, headers: Record<string, string>, file: File | Blob): Promise<void> {
  const response = await fetch(uploadUrl, {
    method: 'PUT',
    headers,
    body: file,
  })
  if (!response.ok) throw new Error(`upload failed: ${response.status}`)
}

export async function completeUpload(jobId: string, ownerCapability: string, artifactId: string, bytes: number, sha256: string): Promise<ConversionJob> {
  const response = await apiFetch(`/v1/conversions/${jobId}/upload-complete`, {
    method: 'POST',
    body: JSON.stringify({ artifactId, bytes, sha256 }),
  }, ownerCapability)
  if (!response.ok) throw new Error(`upload-complete failed: ${response.status}`)
  return response.json()
}

export async function requestInspection(jobId: string, ownerCapability: string): Promise<{ inspection: InspectionResult }> {
  const response = await apiFetch(`/v1/conversions/${jobId}/inspection`, {
    method: 'GET',
  }, ownerCapability)
  const body = await response.json()
  if (!response.ok) throw new Error(`inspection failed: ${response.status}`)
  return { inspection: body as InspectionResult }
}

export async function confirmCrs(jobId: string, ownerCapability: string, crs: string): Promise<ConversionJob> {
  const response = await apiFetch(`/v1/conversions/${jobId}/confirm`, {
    method: 'POST',
    body: JSON.stringify({ crs }),
  }, ownerCapability)
  if (!response.ok) throw new Error(`confirm failed: ${response.status}`)
  return response.json()
}

export async function submitConversion(
  jobId: string,
  ownerCapability: string,
  operations: ConversionOperation[],
  confirmedSourceCrs: string,
  targetCrs: string | null,
  inputArtifactId: string,
  clientRevision: number,
): Promise<ConversionJob> {
  const idempotencyKey = `pf-client-${crypto.randomUUID()}`
  const ops = operations.map((op) => {
    const kind = op.operation
    const options: Record<string, unknown> = {}
    if (op.operation === 'assign_crs') options.crs = op.crs
    if (op.operation === 'reproject') { options.sourceCrs = op.sourceCrs; options.targetCrs = op.targetCrs }
    if (op.operation === 'repair') options.strategy = 'make_valid'
    if (op.operation === 'convert') options.driver = op.driver
    return { kind, options, confirmed: true }
  })
  const response = await apiFetch(`/v1/conversions/${jobId}/submit`, {
    method: 'POST',
    headers: { 'idempotency-key': idempotencyKey },
    body: JSON.stringify({
      version: '1.0',
      jobId,
      inputArtifactId,
      confirmedSourceCrs,
      targetCrs: targetCrs ?? null,
      operations: ops,
      output: { format: 'geojson', options: {}, package: null, compression: null },
      runtime: 'server',
      cloudConsent: true,
      clientRevision,
      idempotencyKey,
    }),
  }, ownerCapability)
  if (!response.ok) throw new Error(`submit failed: ${response.status}`)
  return response.json()
}

export async function getJobStatus(jobId: string, ownerCapability: string): Promise<ConversionJob> {
  const response = await apiFetch(`/v1/conversions/${jobId}`, {
    method: 'GET',
  }, ownerCapability)
  if (!response.ok) throw new Error(`status failed: ${response.status}`)
  return response.json()
}

export async function cancelJob(jobId: string, ownerCapability: string): Promise<ConversionJob> {
  const response = await apiFetch(`/v1/conversions/${jobId}/cancel`, {
    method: 'POST',
  }, ownerCapability)
  if (!response.ok) throw new Error(`cancel failed: ${response.status}`)
  return response.json()
}

export async function retryJob(jobId: string, ownerCapability: string): Promise<ConversionJob> {
  const response = await apiFetch(`/v1/conversions/${jobId}/retry`, {
    method: 'POST',
  }, ownerCapability)
  if (!response.ok) throw new Error(`retry failed: ${response.status}`)
  return response.json()
}

export async function getReceipt(jobId: string, ownerCapability: string): Promise<unknown> {
  const response = await apiFetch(`/v1/conversions/${jobId}/receipt`, {
    method: 'GET',
  }, ownerCapability)
  if (!response.ok) throw new Error(`receipt failed: ${response.status}`)
  return response.json()
}

export async function requestDownload(jobId: string, ownerCapability: string, artifactId: string): Promise<{ url: string; expiresAt: string }> {
  const response = await apiFetch(`/v1/conversions/${jobId}/downloads/${artifactId}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({}),
  }, ownerCapability)
  if (!response.ok) throw new Error(`download failed: ${response.status}`)
  return response.json()
}

export async function downloadFile(jobId: string, ownerCapability: string, artifactId: string): Promise<{ url: string; expiresAt: string }> {
  return requestDownload(jobId, ownerCapability, artifactId)
}

export async function pollJobStatus(
  jobId: string,
  ownerCapability: string,
  onUpdate: (job: ConversionJob) => void,
  signal?: AbortSignal,
  intervalMs = 2000,
): Promise<ConversionJob> {
  return new Promise((resolve, reject) => {
    const timer = setInterval(async () => {
      if (signal?.aborted) { clearInterval(timer); reject(new Error('cancelled')); return }
      try {
        const job = await getJobStatus(jobId, ownerCapability)
        onUpdate(job)
        if (TERMINAL_STATES.has(job.state)) { clearInterval(timer); resolve(job) }
      } catch (error) {
        clearInterval(timer)
        reject(error)
      }
    }, intervalMs)
    signal?.addEventListener('abort', () => { clearInterval(timer); reject(new Error('cancelled')) }, { once: true })
  })
}

export { TERMINAL_STATES }
