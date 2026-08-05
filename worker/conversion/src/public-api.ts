import { inspectPrivateArtifact } from './inspection/service'
import { isInspectionResult } from './inspection/protocol'
import { ConversionJobRepository, type JobRecord } from './repository/job-repository'
import { validateReceipt } from './receipt/validation'
import { verifyObjectBytes } from './receipt/service'
import { validateExecutionPlan, capabilitiesFromEnv, type VectorStep } from './execution/protocol'
import { AwsClient } from 'aws4fetch'

export const PF300_PROTOCOL_VERSION = 'pf-300-v1'
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-5][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i
const sha = /^[a-f0-9]{64}$/
const uploadMimes = new Set(['application/geo+json', 'application/zip', 'image/tiff', 'image/geotiff'])
const maxUploadBytes = 16 * 1024 * 1024
const encoder = new TextEncoder()

export type PublicApiEnv = {
  CONVERSION_JOBS: D1Database
  CONVERSION_PRIVATE: R2Bucket
  CONVERSION_CONTAINER: DurableObjectNamespace<any>
  CONVERSION_WORKFLOW: Workflow
  R2_ACCESS_KEY_ID: string
  R2_SECRET_ACCESS_KEY: string
  R2_S3_ENDPOINT: string
  R2_BUCKET_NAME: string
  PF300_PUBLIC_API_ORIGIN: string
  PF302_SERVER_ENABLED: '0' | '1'
  SERVER_SUBMISSIONS_ENABLED: '0' | '1'
  INSPECTION_GEOJSON_ENABLED: '0' | '1'
  INSPECTION_SHAPEFILE_ZIP_ENABLED: '0' | '1'
  INSPECTION_GEOTIFF_ENABLED: '0' | '1'
  PF204_ASSIGN_CRS_ENABLED: '0' | '1'
  PF204_REPAIR_ENABLED: '0' | '1'
  PF204_REPROJECT_ENABLED: '0' | '1'
  PF204_CONVERT_ENABLED: '0' | '1'
  PF204_PACKAGE_ENABLED: '0' | '1'
  PF205_FINALIZATION_ENABLED: '0' | '1'
  PF205_IMAGE_DIGEST: string
  PF301_CANCEL_ENABLED?: '0' | '1'
  PF301_RETRY_ENABLED?: '0' | '1'
}

type Envelope = { version: typeof PF300_PROTOCOL_VERSION; route: string; ownerHash?: string; body?: unknown; token?: string }
type Sql = { prepare(sql: string): { bind(...values: unknown[]): { first<T>(): Promise<T | null>; run(): Promise<{ meta: { changes: number } }> } } }
const iso = () => new Date().toISOString()
const after = (seconds: number) => new Date(Date.now() + seconds * 1000).toISOString()
const id = () => crypto.randomUUID()
async function hash(value: string): Promise<string> { const digest = await crypto.subtle.digest('SHA-256', encoder.encode(value)); return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('') }
function safe(status: number, body: unknown, headers: HeadersInit = {}): Response { return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers } }) }
type ErrorStage = 'create' | 'upload' | 'inspect' | 'confirm' | 'queue' | 'execute' | 'validate' | 'finalize' | 'download' | 'cleanup'
function failure(status: number, code: string, stage: ErrorStage, retryable = false, userAction: 'retry' | 'correct_input' | 'confirm_crs' | 'choose_supported_operation' | 'contact_support' | 'none' = 'none'): Response {
  const correlationId = id()
  if (/^(?:PF203_(?:ARCHIVE|GDAL|RESOURCE|CAPABILITY)|PF204_(?:CRS|DRIVER|RESOURCE|INVALID_REQUEST))/.test(code)) {
    console.warn('pf_security_denial', { route: 'conversion_private', stage, code, size_class: 'none', cap: '', correlation_id: correlationId })
  }
  return safe(status, { version: '1.0', code, stage, retryable, userAction, correlationId })
}
function record(value: unknown): Record<string, unknown> | null { return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null }
function createBody(value: unknown): { bytes: number; sha256: string; contentType: string } | null {
  const body = record(value); if (!body || Object.keys(body).length !== 3) return null
  const bytes = body.bytes
  return typeof bytes === 'number' && Number.isSafeInteger(bytes) && bytes > 0 && bytes <= maxUploadBytes && typeof body.sha256 === 'string' && sha.test(body.sha256) && typeof body.contentType === 'string' && uploadMimes.has(body.contentType)
    ? body as { bytes: number; sha256: string; contentType: string } : null
}
type FailureEvidence = { code: string; stage: ErrorStage; retryable: number; user_action: 'retry' | 'correct_input' | 'confirm_crs' | 'choose_supported_operation' | 'contact_support' | 'none'; correlation_id: string } | null
function isCancellable(state: string): boolean { return ['CREATED', 'UPLOADING', 'READY', 'INSPECTING', 'NEEDS_CONFIRMATION', 'QUEUED', 'RUNNING', 'VALIDATING'].includes(state) }
function progress(job: JobRecord, evidence: FailureEvidence = null) {
  const stages: Record<string, [string, number]> = {
    CREATED: ['upload', 0], UPLOADING: ['upload', 5], READY: ['inspect', 15], INSPECTING: ['inspect', 20],
    NEEDS_CONFIRMATION: ['await_confirmation', 30], QUEUED: ['queued', 35], RUNNING: ['execute', 55],
    VALIDATING: ['validate', 80], SUCCEEDED: ['complete', 100], CANCELLING: ['cancel', 90],
    CANCELLED: ['cancel', 100], FAILED: ['complete', 100], EXPIRED: ['cleanup', 100],
  }
  const [stage, percent] = stages[job.state] ?? ['cleanup', 100]
  const evidenceStage = evidence?.stage === 'finalize' ? 'finalize' : evidence?.stage === 'validate' ? 'validate' : evidence?.stage === 'execute' ? 'execute' : stage
  return { version: '1.0', revision: job.revision, stage: evidenceStage, percent, messageCode: evidence ? `${evidence.stage}.failed` : `job.${job.state.toLowerCase()}`, occurredAt: job.updated_at, retrying: job.state === 'QUEUED' && job.current_attempt > 1, cancellable: isCancellable(job.state), attempt: job.current_attempt }
}
function jobProjection(job: JobRecord, artifactIds: string[] = [], operationSummary: string[] = [], receiptId: string | null = null, evidence: FailureEvidence = null, outputArtifactId: string | null = null) {
  const error = evidence ? { version: '1.0', code: evidence.code, stage: evidence.stage, retryable: evidence.retryable === 1, userAction: evidence.user_action, correlationId: evidence.correlation_id } : null
  return { version: '1.0', id: job.id, state: job.state, revision: job.revision, attempt: job.current_attempt, createdAt: job.created_at, updatedAt: job.updated_at, progress: progress(job, evidence), operationSummary, artifacts: artifactIds, cancellable: isCancellable(job.state), retryable: job.state === 'FAILED', expiresAt: job.expires_at, error, receiptId, outputArtifactId }
}
function sql(env: PublicApiEnv): Sql { return env.CONVERSION_JOBS as unknown as Sql }
async function projectionMetadata(env: PublicApiEnv, jobId: string, attemptNo: number): Promise<{ artifactIds: string[]; operationSummary: string[]; receiptId: string | null; evidence: FailureEvidence; outputArtifactId: string | null }> {
  const [artifacts, expectation, receipt, evidence] = await Promise.all([
    sql(env).prepare('SELECT group_concat(id) AS ids FROM conversion_artifacts WHERE job_id = ? AND attempt_no = ?').bind(jobId, attemptNo).first<{ ids: string | null }>(),
    sql(env).prepare('SELECT operation_summary_json FROM conversion_upload_expectations WHERE job_id = ?').bind(jobId).first<{ operation_summary_json: string | null }>(),
    sql(env).prepare("SELECT id FROM conversion_artifacts WHERE job_id = ? AND attempt_no = ? AND role = 'receipt'").bind(jobId, attemptNo).first<{ id: string }>(),
    sql(env).prepare('SELECT code, stage, retryable, user_action, correlation_id FROM conversion_attempt_failures WHERE job_id = ? AND attempt_no = ?').bind(jobId, attemptNo).first<NonNullable<FailureEvidence>>(),
  ])
  let operationSummary: string[] = []
  try { operationSummary = expectation?.operation_summary_json ? JSON.parse(expectation.operation_summary_json) : [] } catch { operationSummary = [] }
  const artifactIds = artifacts?.ids ? artifacts.ids.split(',') : []
  const outputArtifact = artifactIds.length > 1 ? artifactIds[artifactIds.length - 1] : null
  return { artifactIds, operationSummary, receiptId: receipt?.id ?? null, evidence: evidence ?? null, outputArtifactId: outputArtifact }
}
async function signUpload(env: PublicApiEnv, key: string, expected: { bytes: number; sha256: string; contentType: string }, expiresAt: string): Promise<string> {
  const endpoint = new URL(env.R2_S3_ENDPOINT)
  const expires = Math.max(1, Math.min(900, Math.floor((Date.parse(expiresAt) - Date.now()) / 1000)))
  endpoint.pathname = `/${env.R2_BUCKET_NAME}/${key}`
  endpoint.searchParams.set('X-Amz-Expires', String(expires))
  const client = new AwsClient({ accessKeyId: env.R2_ACCESS_KEY_ID, secretAccessKey: env.R2_SECRET_ACCESS_KEY, service: 's3', region: 'auto' })
  const signed = await client.sign(endpoint.toString(), {
    method: 'PUT',
    headers: { 'content-length': String(expected.bytes), 'content-type': expected.contentType, 'if-none-match': '*', 'x-amz-content-sha256': 'UNSIGNED-PAYLOAD', 'x-amz-meta-sha256': expected.sha256 },
    aws: { signQuery: true, allHeaders: true },
  })
  return signed.url
}

export async function createUploadState(env: PublicApiEnv, input: {
  jobId: string; artifactId: string; capabilityHash: string; expected: { bytes: number; sha256: string; contentType: string }
  createdAt: string; expiresAt: string; uploadExpiresAt: string
}): Promise<JobRecord> {
  const requestHash = await hash(canonicalJson(input.expected))
  const transitionId = id(); const transitionKeyHash = await hash(id()); const correlationId = id()
  await env.CONVERSION_JOBS.batch([
    env.CONVERSION_JOBS.prepare("INSERT INTO conversion_jobs (id, capability_hash, idempotency_hash, request_hash, state, revision, current_attempt, operation_summary_json, created_at, updated_at, expires_at) VALUES (?, ?, ?, ?, 'CREATED', 0, 1, '[\"convert\"]', ?, ?, ?)").bind(input.jobId, input.capabilityHash, await hash(id()), requestHash, input.createdAt, input.createdAt, input.expiresAt),
    env.CONVERSION_JOBS.prepare("INSERT INTO conversion_job_attempts (job_id, attempt_no, state, correlation_id, created_at) VALUES (?, 1, 'CREATED', ?, ?)").bind(input.jobId, correlationId, input.createdAt),
    env.CONVERSION_JOBS.prepare('INSERT INTO conversion_upload_expectations (job_id, artifact_id, byte_count, sha256, content_type, upload_expires_at) VALUES (?, ?, ?, ?, ?, ?)').bind(input.jobId, input.artifactId, input.expected.bytes, input.expected.sha256, input.expected.contentType, input.uploadExpiresAt),
    env.CONVERSION_JOBS.prepare("UPDATE conversion_jobs SET previous_state = state, state = 'UPLOADING', revision = 1, updated_at = ? WHERE id = ? AND capability_hash = ? AND revision = 0 AND state = 'CREATED'").bind(input.createdAt, input.jobId, input.capabilityHash),
    env.CONVERSION_JOBS.prepare("INSERT INTO conversion_job_transitions (id, job_id, attempt_no, revision, from_state, to_state, transition_key_hash, request_hash, actor_kind, occurred_at) VALUES (?, ?, 1, 1, 'CREATED', 'UPLOADING', ?, ?, 'api', ?)").bind(transitionId, input.jobId, transitionKeyHash, requestHash, input.createdAt),
  ])
  const current = await new ConversionJobRepository(env.CONVERSION_JOBS as never).getOwnedJob(input.jobId, input.capabilityHash, iso())
  if (!current) throw new Error('create failed')
  return current
}

export async function completeUploadState(env: PublicApiEnv, access: { repository: ConversionJobRepository; job: JobRecord }, input: {
  artifactId: string; jobId: string; ownerHash: string; mimeType: string; bytes: number; sha256: string; driver: string
}): Promise<JobRecord> {
  const occurredAt = iso(); const cleanupDueAt = after(2 * 60 * 60); const cleanupId = id(); const transitionId = id()
  const requestHash = await hash(`complete:${input.sha256}`); const transitionKeyHash = await hash(`complete:${input.jobId}:${input.artifactId}`)
  await env.CONVERSION_JOBS.batch([
    env.CONVERSION_JOBS.prepare(`INSERT INTO conversion_artifacts (id, job_id, attempt_no, role, object_key, mime_type, byte_count, sha256, driver, access_purpose, relation, expires_at, created_at)
      SELECT ?, j.id, ?, 'input', ?, ?, ?, ?, ?, 'upload', NULL, j.expires_at, ? FROM conversion_jobs j
      WHERE j.id = ? AND j.capability_hash = ? AND j.current_attempt = ? AND j.state = 'UPLOADING' AND j.expires_at > ?`).bind(input.artifactId, access.job.current_attempt, `${input.jobId}/input/upload`, input.mimeType, input.bytes, input.sha256, input.driver, occurredAt, input.jobId, input.ownerHash, access.job.current_attempt, occurredAt),
    env.CONVERSION_JOBS.prepare("INSERT INTO conversion_cleanup_obligations (id, job_id, artifact_id, target_kind, reason, due_at, created_at) VALUES (?, ?, ?, 'artifact', 'abandoned_retention', ?, ?)").bind(cleanupId, input.jobId, input.artifactId, cleanupDueAt, occurredAt),
    env.CONVERSION_JOBS.prepare("UPDATE conversion_jobs SET previous_state = state, state = 'READY', revision = revision + 1, updated_at = ? WHERE id = ? AND capability_hash = ? AND revision = ? AND state = 'UPLOADING' AND current_attempt = ? AND expires_at > ?").bind(occurredAt, input.jobId, input.ownerHash, access.job.revision, access.job.current_attempt, occurredAt),
    env.CONVERSION_JOBS.prepare("INSERT INTO conversion_job_transitions (id, job_id, attempt_no, revision, from_state, to_state, transition_key_hash, request_hash, actor_kind, occurred_at) VALUES (?, ?, ?, ?, 'UPLOADING', 'READY', ?, ?, 'api', ?)").bind(transitionId, input.jobId, access.job.current_attempt, access.job.revision + 1, transitionKeyHash, requestHash, occurredAt),
    env.CONVERSION_JOBS.prepare('UPDATE conversion_upload_expectations SET completed_at = ? WHERE job_id = ? AND artifact_id = ? AND completed_at IS NULL').bind(occurredAt, input.jobId, input.artifactId),
  ])
  const current = await access.repository.getOwnedJob(input.jobId, input.ownerHash, iso())
  if (!current || current.state !== 'READY') throw new Error('completion failed')
  return current
}

async function create(env: PublicApiEnv, body: unknown): Promise<Response> {
  const expected = createBody(body); if (!expected) return failure(400, 'INVALID_REQUEST', 'create', false, 'correct_input')
  const capability = crypto.getRandomValues(new Uint8Array(32)); const owner = [...capability].map((b) => b.toString(16).padStart(2, '0')).join('')
  const capabilityHash = await hash(owner); const jobId = id(); const artifactId = id(); const createdAt = iso(); const expiresAt = after(24 * 60 * 60); const uploadExpiresAt = after(10 * 60)
  try {
    const upload = await signUpload(env, `${jobId}/input/upload`, expected, uploadExpiresAt)
    const current = await createUploadState(env, { jobId, artifactId, capabilityHash, expected, createdAt, expiresAt, uploadExpiresAt })
    return safe(201, { job: jobProjection(current, [artifactId]), ownerCapability: owner, upload: { url: upload, method: 'PUT', expiresAt: uploadExpiresAt, expected, headers: { 'content-type': expected.contentType, 'if-none-match': '*', 'x-amz-content-sha256': 'UNSIGNED-PAYLOAD', 'x-amz-meta-sha256': expected.sha256 } } })
  } catch { return failure(503, 'CREATE_UNAVAILABLE', 'create', true, 'retry') }
}
async function owned(env: PublicApiEnv, jobId: string, ownerHash: string | undefined): Promise<{ repository: ConversionJobRepository; job: JobRecord } | null> {
  if (!uuid.test(jobId) || !ownerHash || !sha.test(ownerHash)) return null
  const repository = new ConversionJobRepository(env.CONVERSION_JOBS as never); const job = await repository.getOwnedJob(jobId, ownerHash, iso()).catch(() => null)
  return job ? { repository, job } : null
}
async function complete(env: PublicApiEnv, jobId: string, ownerHash: string | undefined, value: unknown): Promise<Response> {
  const body = record(value); const access = await owned(env, jobId, ownerHash); if (!access) return failure(404, 'NOT_FOUND', 'upload')
  if (!body || !exactKeys(body, ['artifactId', 'bytes', 'sha256']) || typeof body.artifactId !== 'string' || !uuid.test(body.artifactId) || !Number.isSafeInteger(body.bytes) || (body.bytes as number) < 1 || typeof body.sha256 !== 'string' || !sha.test(body.sha256)) return failure(400, 'INVALID_UPLOAD_COMPLETION', 'upload', false, 'correct_input')
  const expectation = await sql(env).prepare('SELECT artifact_id, byte_count, sha256, content_type, upload_expires_at, completed_at FROM conversion_upload_expectations WHERE job_id = ?').bind(jobId).first<{ artifact_id: string; byte_count: number; sha256: string; content_type: string; upload_expires_at: string; completed_at: string | null }>()
  if (!expectation || expectation.artifact_id !== body.artifactId || expectation.byte_count !== body.bytes || expectation.sha256 !== body.sha256) return failure(409, 'UPLOAD_EXPECTATION_CONFLICT', 'upload', false, 'correct_input')
  if (expectation.completed_at) {
    const metadata = await projectionMetadata(env, jobId, access.job.current_attempt)
    return safe(202, jobProjection(access.job, metadata.artifactIds, metadata.operationSummary, metadata.receiptId, null, metadata.outputArtifactId))
  }
  if (expectation.upload_expires_at <= iso()) return failure(404, 'NOT_FOUND', 'upload')
  const object = await env.CONVERSION_PRIVATE.get(`${jobId}/input/upload`); const claimedSha = object?.customMetadata?.sha256
  if (!object || object.httpMetadata?.contentType !== expectation.content_type || claimedSha !== expectation.sha256 || !(await verifyObjectBytes(object, { bytes: expectation.byte_count, sha256: expectation.sha256 }))) return failure(409, 'UPLOAD_INTEGRITY_CONFLICT', 'upload', false, 'correct_input')
  try {
    const next = await completeUploadState(env, access, { artifactId: expectation.artifact_id, jobId, ownerHash: ownerHash!, mimeType: expectation.content_type, bytes: expectation.byte_count, sha256: expectation.sha256, driver: expectation.content_type === 'application/geo+json' ? 'GeoJSON' : expectation.content_type === 'application/zip' ? 'ESRI Shapefile' : 'GTiff' })
    return safe(202, jobProjection(next, [expectation.artifact_id]))
  } catch {
    const replayJob = await access.repository.getOwnedJob(jobId, ownerHash!, iso()).catch(() => null)
    const replay = await sql(env).prepare('SELECT completed_at FROM conversion_upload_expectations WHERE job_id = ? AND artifact_id = ?').bind(jobId, expectation.artifact_id).first<{ completed_at: string | null }>()
    if (replayJob?.state === 'READY' && replay?.completed_at) return safe(202, jobProjection(replayJob, [expectation.artifact_id]))
    return failure(503, 'UPLOAD_UNAVAILABLE', 'upload', true, 'retry')
  }
}
async function inspection(env: PublicApiEnv, jobId: string, ownerHash: string | undefined): Promise<Response> {
  const access = await owned(env, jobId, ownerHash); if (!access) return failure(404, 'NOT_FOUND', 'inspect')
  const saved = await sql(env).prepare('SELECT inspection_json FROM conversion_upload_expectations WHERE job_id = ?').bind(jobId).first<{ inspection_json: string | null }>()
  if (saved?.inspection_json) { try { return safe(200, JSON.parse(saved.inspection_json)) } catch { return failure(503, 'INSPECTION_UNAVAILABLE', 'inspect', true, 'retry') } }
  if (access.job.state !== 'READY') return failure(409, 'INSPECTION_STATE_CONFLICT', 'inspect')
  let inspecting: JobRecord | null = null
  let inspectionFailureCode = 'INSPECTION_EXCEPTION'
  try {
    inspecting = await access.repository.transition({ id: id(), jobId, capabilityHash: ownerHash!, expectedRevision: access.job.revision, attemptNo: access.job.current_attempt, from: 'READY', to: 'INSPECTING', transitionKeyHash: await hash(id()), requestHash: await hash('inspection'), actor: 'api', occurredAt: iso() })
    const result = await inspectPrivateArtifact(env as never, { jobId, capabilityHash: ownerHash! })
    if (!result.ok) { inspectionFailureCode = result.code; throw new Error('inspection rejected') }
    if (!isInspectionResult(result.result)) { inspectionFailureCode = 'INSPECTION_RESULT_INVALID'; throw new Error('inspection rejected') }
    await sql(env).prepare('UPDATE conversion_upload_expectations SET inspection_json = ?, inspection_revision = ? WHERE job_id = ?').bind(JSON.stringify(result.result), inspecting.revision, jobId).run()
    await access.repository.transition({ id: id(), jobId, capabilityHash: ownerHash!, expectedRevision: inspecting.revision, attemptNo: inspecting.current_attempt, from: 'INSPECTING', to: 'NEEDS_CONFIRMATION', transitionKeyHash: await hash(id()), requestHash: await hash('inspection-complete'), actor: 'api', occurredAt: iso() })
    return safe(200, result.result)
  } catch {
    console.warn('pf_security_denial', { route: 'conversion_inspection', stage: 'inspect', code: inspectionFailureCode, size_class: 'none', cap: '', correlation_id: '' })
    if (inspecting) {
      await access.repository.transition({ id: id(), jobId, capabilityHash: ownerHash!, expectedRevision: inspecting.revision, attemptNo: inspecting.current_attempt, from: 'INSPECTING', to: 'FAILED', transitionKeyHash: await hash(id()), requestHash: await hash('inspection-failed'), actor: 'api', occurredAt: iso() }).catch(() => undefined)
    }
    return failure(503, 'INSPECTION_UNAVAILABLE', 'inspect', true, 'retry')
  }
}
async function status(env: PublicApiEnv, jobId: string, ownerHash: string | undefined, etag: string | null): Promise<Response> {
  const access = await owned(env, jobId, ownerHash); if (!access) return failure(404, 'NOT_FOUND', 'create')
  const tag = `"${access.job.revision}"`; if (etag === tag) return new Response(null, { status: 304, headers: { etag: tag, 'cache-control': 'no-store' } })
  const metadata = await projectionMetadata(env, jobId, access.job.current_attempt)
  return safe(200, jobProjection(access.job, metadata.artifactIds, metadata.operationSummary, metadata.receiptId, metadata.evidence, metadata.outputArtifactId), { etag: tag })
}
async function receipt(env: PublicApiEnv, jobId: string, ownerHash: string | undefined): Promise<Response> {
  const access = await owned(env, jobId, ownerHash); if (!access || access.job.state !== 'SUCCEEDED') return failure(404, 'NOT_FOUND', 'finalize')
  const artifact = await sql(env).prepare("SELECT a.object_key FROM conversion_artifacts a JOIN conversion_cleanup_obligations c ON c.job_id = a.job_id AND c.artifact_id = a.id AND c.target_kind = 'artifact' AND c.state != 'COMPLETED' WHERE a.job_id = ? AND a.attempt_no = ? AND a.role = 'receipt' AND a.expires_at > ?").bind(jobId, access.job.current_attempt, iso()).first<{ object_key: string }>()
  if (!artifact) return failure(404, 'NOT_FOUND', 'finalize')
  const object = await env.CONVERSION_PRIVATE.get(artifact.object_key); if (!object) return failure(404, 'NOT_FOUND', 'finalize')
  try {
    const document = await new Response(object.body).json() as Record<string, unknown>
    return validateReceipt(document) && document.jobId === jobId && document.attempt === access.job.current_attempt && document.outcome === 'succeeded' ? safe(200, document) : failure(503, 'RECEIPT_INVALID', 'finalize', true, 'retry')
  } catch { return failure(503, 'RECEIPT_UNAVAILABLE', 'finalize', true, 'retry') }
}
function exactKeys(value: Record<string, unknown>, required: readonly string[], optional: readonly string[] = []): boolean {
  return required.every((key) => Object.prototype.hasOwnProperty.call(value, key)) && Object.keys(value).every((key) => required.includes(key) || optional.includes(key))
}
export function submitPlan(value: Record<string, unknown>, confirmedSourceCrs: string): VectorStep[] | null {
  const operations = value.operations; const output = record(value.output)
  const required = ['version', 'jobId', 'inputArtifactId', 'confirmedSourceCrs', 'operations', 'output', 'runtime', 'cloudConsent', 'clientRevision', 'idempotencyKey']
  const outputOptions = output && record(output.options)
  if (!exactKeys(value, required, ['targetCrs']) || !Array.isArray(operations) || operations.length === 0 || !output || !exactKeys(output, ['format', 'options'], ['package', 'compression']) || !outputOptions || !exactKeys(outputOptions, []) || (output.package !== undefined && output.package !== null && output.package !== 'zip') || (output.compression !== undefined && output.compression !== null)) return null
  const format = typeof output.format === 'string' ? output.format.toLowerCase() : ''
  const driver = format === 'geojson' ? 'GeoJSON' : ['gpkg', 'geopackage'].includes(format) ? 'GPKG' : null
  const steps: VectorStep[] = []
  for (const item of operations) {
    const operation = record(item); const options = operation && record(operation.options)
    if (!operation || !options || !exactKeys(operation, ['kind', 'options'], ['confirmed']) || operation.confirmed !== true || typeof operation.kind !== 'string') return null
    if (operation.kind === 'assign_crs' && exactKeys(options, ['crs']) && options.crs === confirmedSourceCrs) steps.push({ operation: 'assign_crs', crs: confirmedSourceCrs })
    else if (operation.kind === 'repair' && exactKeys(options, ['strategy']) && options.strategy === 'make_valid') steps.push({ operation: 'repair', strategy: 'make_valid' })
    else if (operation.kind === 'reproject' && exactKeys(options, []) && typeof value.targetCrs === 'string') steps.push({ operation: 'reproject', sourceCrs: confirmedSourceCrs, targetCrs: value.targetCrs })
    else if (operation.kind === 'convert' && driver && exactKeys(options, [], ['driver']) && (options.driver === undefined || String(options.driver).toLowerCase() === format)) steps.push({ operation: 'convert', driver })
    else if (operation.kind === 'package' && exactKeys(options, []) && output.package === 'zip') steps.push({ operation: 'package', format: 'zip' })
    else return null
  }
  return steps
}
function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`
  if (value && typeof value === 'object') return `{${Object.entries(value as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b)).map(([key, part]) => `${JSON.stringify(key)}:${canonicalJson(part)}`).join(',')}}`
  return JSON.stringify(value)
}
async function derivedUuid(seed: string): Promise<string> {
  const value = await hash(seed)
  return `${value.slice(0, 8)}-${value.slice(8, 12)}-4${value.slice(13, 16)}-a${value.slice(17, 20)}-${value.slice(20, 32)}`
}
async function workflowParams(jobId: string, ownerHash: string, attemptNo: number, queuedRevision: number, requestHash: string, plan: { version: 'pf-204-v1'; operations: readonly VectorStep[] }, expiresAt: string) {
  const workflowId = `pf300-${jobId}-${attemptNo}-${queuedRevision}`
  const unique = async (label: string) => derivedUuid(`${workflowId}:${label}`)
  const keyed = async (label: string) => hash(`${workflowId}:${label}:${ownerHash}`)
  return { workflowId, params: {
    kind: 'pf204-vector-execution' as const, jobId, capabilityHash: ownerHash, expectedRevision: queuedRevision, expectedLeaseRevision: 0,
    leaseOwnerHash: await keyed('lease-owner'), leaseTokenHash: await keyed('lease-token'), plan,
    artifact: { id: await unique('output'), cleanupId: await unique('output-cleanup'), expiresAt, cleanupDueAt: expiresAt },
    finalization: { manifest: { id: await unique('manifest'), cleanupId: await unique('manifest-cleanup') }, receipt: { id: await unique('receipt'), cleanupId: await unique('receipt-cleanup') } },
    transitions: {
      running: { id: await unique('running'), transitionKeyHash: await keyed('running'), requestHash },
      validating: { id: await unique('validating'), transitionKeyHash: await keyed('validating'), requestHash },
      succeeded: { id: await unique('succeeded'), transitionKeyHash: await keyed('succeeded'), requestHash },
      failed: { id: await unique('failed'), transitionKeyHash: await keyed('failed'), requestHash },
    },
  } }
}
async function ensureWorkflow(env: PublicApiEnv, definition: Awaited<ReturnType<typeof workflowParams>>): Promise<void> {
  try {
    await env.CONVERSION_WORKFLOW.create({ id: definition.workflowId, params: definition.params })
  } catch (createError) {
    try {
      const status = await (await env.CONVERSION_WORKFLOW.get(definition.workflowId)).status()
      if (['unknown', 'errored', 'terminated'].includes(status.status)) throw createError
    } catch { throw createError }
  }
}
async function queuedRevision(env: PublicApiEnv, jobId: string, attemptNo: number): Promise<number | null> {
  const row = await sql(env).prepare("SELECT revision FROM conversion_job_transitions WHERE job_id = ? AND attempt_no = ? AND to_state = 'QUEUED' ORDER BY revision DESC LIMIT 1").bind(jobId, attemptNo).first<{ revision: number }>()
  return row?.revision ?? null
}
async function cancel(env: PublicApiEnv, jobId: string, ownerHash: string | undefined): Promise<Response> {
  const access = await owned(env, jobId, ownerHash); if (!access) return failure(404, 'NOT_FOUND', 'execute')
  if (access.job.state === 'CANCELLED') {
    const metadata = await projectionMetadata(env, jobId, access.job.current_attempt)
    return safe(202, jobProjection(access.job, metadata.artifactIds, metadata.operationSummary, metadata.receiptId, metadata.evidence, metadata.outputArtifactId))
  }
  if (['SUCCEEDED', 'FAILED', 'EXPIRED'].includes(access.job.state)) return failure(409, 'CANCEL_TOO_LATE', 'execute', false, 'none')
  let cancelling = access.job
  if (cancelling.state !== 'CANCELLING') {
    try {
      const requestHash = await hash(`cancel:${jobId}:${cancelling.current_attempt}`)
      cancelling = await access.repository.transition({ id: await derivedUuid(`${jobId}:cancel:${cancelling.revision}`), jobId, capabilityHash: ownerHash!, expectedRevision: cancelling.revision, attemptNo: cancelling.current_attempt, from: cancelling.state, to: 'CANCELLING', transitionKeyHash: await hash(`cancel:${jobId}:${cancelling.current_attempt}`), requestHash, actor: 'api', occurredAt: iso() })
    } catch {
      const current = await owned(env, jobId, ownerHash)
      if (current?.job.state === 'CANCELLED') {
        const metadata = await projectionMetadata(env, jobId, current.job.current_attempt)
        return safe(202, jobProjection(current.job, metadata.artifactIds, metadata.operationSummary, metadata.receiptId, metadata.evidence))
      }
      if (current?.job.state !== 'CANCELLING') return failure(503, 'CANCEL_UNAVAILABLE', 'execute', true, 'retry')
      cancelling = current.job
    }
  }
  try {
    const queueRevision = await queuedRevision(env, jobId, cancelling.current_attempt)
    if (queueRevision !== null) {
      const workflowId = `pf300-${jobId}-${cancelling.current_attempt}-${queueRevision}`
      try { await (await env.CONVERSION_WORKFLOW.get(workflowId)).terminate({ rollback: true }) } catch { /* cancellation state fences late workflow writes */ }
    }
    const cancelled = await access.repository.transition({ id: await derivedUuid(`${jobId}:cancelled:${cancelling.revision}`), jobId, capabilityHash: ownerHash!, expectedRevision: cancelling.revision, attemptNo: cancelling.current_attempt, from: 'CANCELLING', to: 'CANCELLED', transitionKeyHash: await hash(`cancelled:${jobId}:${cancelling.current_attempt}`), requestHash: await hash(`cancel:${jobId}:${cancelling.current_attempt}`), actor: 'api', occurredAt: iso() })
    const metadata = await projectionMetadata(env, jobId, cancelled.current_attempt)
    return safe(202, jobProjection(cancelled, metadata.artifactIds, metadata.operationSummary, metadata.receiptId, metadata.evidence))
  } catch {
    const current = await owned(env, jobId, ownerHash)
    if (current?.job.state === 'CANCELLED') {
      const metadata = await projectionMetadata(env, jobId, current.job.current_attempt)
      return safe(202, jobProjection(current.job, metadata.artifactIds, metadata.operationSummary, metadata.receiptId, metadata.evidence))
    }
    return failure(503, 'CANCEL_UNAVAILABLE', 'execute', true, 'retry')
  }
}
async function retry(env: PublicApiEnv, jobId: string, ownerHash: string | undefined, idempotencyKey: unknown): Promise<Response> {
  const access = await owned(env, jobId, ownerHash); const idem = typeof idempotencyKey === 'string' ? idempotencyKey : ''
  if (!access) return failure(404, 'NOT_FOUND', 'execute')
  if (!/^[A-Za-z0-9._:-]{16,128}$/.test(idem)) return failure(409, 'IDEMPOTENCY_CONFLICT', 'execute', false, 'correct_input')
  const requestHash = await hash(`retry:${idem}`); const transitionKeyHash = await hash(`retry:${idem}`)
  const replay = await sql(env).prepare("SELECT attempt_no, revision FROM conversion_job_transitions WHERE job_id = ? AND transition_key_hash = ? AND request_hash = ? AND from_state = 'FAILED' AND to_state = 'QUEUED' AND actor_kind = 'api' ORDER BY revision DESC LIMIT 1").bind(jobId, transitionKeyHash, requestHash).first<{ attempt_no: number; revision: number }>()
  if (replay) {
    if (replay.attempt_no < access.job.current_attempt) return failure(409, 'IDEMPOTENCY_SUPERSEDED', 'execute', false, 'none')
    if (replay.attempt_no !== access.job.current_attempt) return failure(409, 'IDEMPOTENCY_CONFLICT', 'execute', false, 'none')
    const metadata = await projectionMetadata(env, jobId, access.job.current_attempt)
    return safe(202, jobProjection(access.job, metadata.artifactIds, metadata.operationSummary, metadata.receiptId, metadata.evidence, metadata.outputArtifactId))
  }
  if (access.job.state !== 'FAILED') return failure(409, 'RETRY_NOT_ALLOWED', 'execute', false, 'none')
  const persisted = await sql(env).prepare('SELECT canonical_plan_json, plan_hash FROM conversion_execution_plans WHERE job_id = ?').bind(jobId).first<{ canonical_plan_json: string; plan_hash: string }>()
  if (!persisted) return failure(409, 'RETRY_PLAN_UNAVAILABLE', 'execute', false, 'contact_support')
  let canonical: { version: 'pf-204-v1'; operations: readonly VectorStep[] }
  try { canonical = JSON.parse(persisted.canonical_plan_json) as typeof canonical } catch { return failure(409, 'RETRY_PLAN_UNAVAILABLE', 'execute', false, 'contact_support') }
  const checked = validateExecutionPlan(canonical, capabilitiesFromEnv(env as unknown as Record<string, unknown>))
  if (!checked.ok || await hash(canonicalJson(checked.plan)) !== persisted.plan_hash) return failure(409, 'RETRY_PLAN_UNAVAILABLE', 'execute', false, 'contact_support')
  let queued: JobRecord | null = null
  try {
    queued = await access.repository.retry({ id: await derivedUuid(`${jobId}:retry:${transitionKeyHash}`), jobId, capabilityHash: ownerHash!, expectedRevision: access.job.revision, previousAttemptNo: access.job.current_attempt, correlationId: await derivedUuid(`${jobId}:retry-correlation:${transitionKeyHash}`), transitionKeyHash, requestHash, occurredAt: iso() })
    const definition = await workflowParams(jobId, ownerHash!, queued.current_attempt, queued.revision, requestHash, checked.plan, queued.expires_at)
    await ensureWorkflow(env, definition)
    const metadata = await projectionMetadata(env, jobId, queued.current_attempt)
    return safe(202, jobProjection(queued, metadata.artifactIds, metadata.operationSummary, metadata.receiptId, metadata.evidence))
  } catch {
    if (queued?.state === 'QUEUED') {
      await access.repository.transition({ id: await derivedUuid(`${jobId}:retry-dispatch-failed:${queued.revision}`), jobId, capabilityHash: ownerHash!, expectedRevision: queued.revision, attemptNo: queued.current_attempt, from: 'QUEUED', to: 'FAILED', transitionKeyHash: await hash(`retry-dispatch-failed:${jobId}:${queued.revision}`), requestHash, actor: 'api', occurredAt: iso() }).catch(() => undefined)
    }
    return failure(503, 'RETRY_UNAVAILABLE', 'execute', true, 'retry')
  }
}
async function submit(env: PublicApiEnv, jobId: string, ownerHash: string | undefined, value: unknown, headerIdempotency: unknown): Promise<Response> {
  const access = await owned(env, jobId, ownerHash); const request = record(value)
  if (!access || !request) return failure(404, 'NOT_FOUND', 'confirm')
  const input = await sql(env).prepare('SELECT artifact_id, inspection_json FROM conversion_upload_expectations WHERE job_id = ?').bind(jobId).first<{ artifact_id: string; inspection_json: string | null }>()
  const idem = typeof request.idempotencyKey === 'string' ? request.idempotencyKey : ''
  if (!input?.inspection_json || request.version !== '1.0' || request.jobId !== jobId || request.inputArtifactId !== input.artifact_id || request.runtime !== 'server' || request.cloudConsent !== true || headerIdempotency !== idem || !/^[A-Za-z0-9._:-]{16,128}$/.test(idem)) return failure(409, 'SUBMISSION_CONFLICT', 'confirm', false, 'correct_input')
  let inspected: Record<string, unknown>
  try { inspected = JSON.parse(input.inspection_json) as Record<string, unknown> } catch { return failure(503, 'INSPECTION_UNAVAILABLE', 'inspect', true, 'retry') }
  const crs = record(inspected.crs); const candidates = Array.isArray(crs?.candidates) ? crs.candidates.map(record).filter(Boolean) as Record<string, unknown>[] : []
  const confirmed = typeof request.confirmedSourceCrs === 'string' ? request.confirmedSourceCrs : ''
  const allowedCrs = /^[A-Z0-9_]+:[A-Za-z0-9._-]+$/.test(confirmed) && (crs?.authority === confirmed || candidates.some((candidate) => candidate.authority === confirmed) || (crs?.authority == null && candidates.length === 0))
  if (!allowedCrs || (access.job.state === 'NEEDS_CONFIRMATION' && request.clientRevision !== access.job.revision)) return failure(409, 'CONFIRMATION_CONFLICT', 'confirm', false, 'confirm_crs')
  const steps = submitPlan(request, confirmed); const plan = steps && validateExecutionPlan({ version: 'pf-204-v1', operations: steps }, capabilitiesFromEnv(env as unknown as Record<string, unknown>))
  const enabled = env.SERVER_SUBMISSIONS_ENABLED === '1' && env.PF205_FINALIZATION_ENABLED === '1' && !!plan?.ok
  if (!enabled) return failure(409, 'OPERATION_DISABLED', 'queue', false, 'choose_supported_operation')
  let queuedForDispatch: JobRecord | null = null
  let dispatchRequestHash = ''
  try {
    const requestHash = await hash(canonicalJson(request)); const transitionKeyHash = await hash(`submit:${idem}`)
    dispatchRequestHash = requestHash
    let queued = access.job
    let queuedRevision = access.job.revision
    if (access.job.state === 'NEEDS_CONFIRMATION') {
      const canonicalPlanJson = canonicalJson(plan!.plan)
      queued = await access.repository.queueWithPlan({ id: await derivedUuid(`${jobId}:submit:${transitionKeyHash}`), jobId, capabilityHash: ownerHash!, expectedRevision: access.job.revision, attemptNo: access.job.current_attempt, from: 'NEEDS_CONFIRMATION', to: 'QUEUED', transitionKeyHash, requestHash, actor: 'api', occurredAt: iso(), canonicalPlanJson, planHash: await hash(canonicalPlanJson), operationSummaryJson: JSON.stringify(steps!.map((step) => step.operation)) })
      queuedRevision = queued.revision
    } else {
      const replay = await sql(env).prepare("SELECT revision, request_hash FROM conversion_job_transitions WHERE job_id = ? AND transition_key_hash = ? AND to_state = 'QUEUED'").bind(jobId, transitionKeyHash).first<{ revision: number; request_hash: string }>()
      if (!replay || replay.request_hash !== requestHash || request.clientRevision !== replay.revision - 1) return failure(409, 'IDEMPOTENCY_CONFLICT', 'queue')
      queuedRevision = replay.revision
    }
    queuedForDispatch = queued
    const definition = await workflowParams(jobId, ownerHash!, queued.current_attempt, queuedRevision, requestHash, plan!.plan, queued.expires_at)
    await ensureWorkflow(env, definition)
    const metadata = await projectionMetadata(env, jobId, queued.current_attempt)
    return safe(202, jobProjection(queued, metadata.artifactIds, metadata.operationSummary, metadata.receiptId))
  } catch {
    if (queuedForDispatch?.state === 'QUEUED' && dispatchRequestHash) {
      await access.repository.transition({ id: await derivedUuid(`${jobId}:dispatch-failed:${queuedForDispatch.revision}`), jobId, capabilityHash: ownerHash!, expectedRevision: queuedForDispatch.revision, attemptNo: queuedForDispatch.current_attempt, from: 'QUEUED', to: 'FAILED', transitionKeyHash: await hash(`dispatch-failed:${jobId}:${queuedForDispatch.revision}`), requestHash: dispatchRequestHash, actor: 'api', occurredAt: iso() }).catch(() => undefined)
    }
    return failure(503, 'QUEUE_UNAVAILABLE', 'queue', true, 'retry')
  }
}
async function issueDownload(env: PublicApiEnv, jobId: string, ownerHash: string | undefined, artifactId: string): Promise<Response> {
  const access = await owned(env, jobId, ownerHash); if (!access || access.job.state !== 'SUCCEEDED' || !uuid.test(artifactId)) return failure(404, 'NOT_FOUND', 'download')
  const artifact = await sql(env).prepare("SELECT a.id, a.role, a.expires_at FROM conversion_artifacts a JOIN conversion_cleanup_obligations c ON c.job_id = a.job_id AND c.artifact_id = a.id AND c.target_kind = 'artifact' AND c.state != 'COMPLETED' WHERE a.id = ? AND a.job_id = ? AND a.attempt_no = ? AND a.role IN ('output', 'receipt') AND a.expires_at > ?").bind(artifactId, jobId, access.job.current_attempt, iso()).first<{ id: string; role: string; expires_at: string }>()
  if (!artifact) return failure(404, 'NOT_FOUND', 'download')
  const token = [...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, '0')).join('')
  const expiresAt = new Date(Math.min(Date.now() + 300_000, Date.parse(access.job.expires_at), Date.parse(artifact.expires_at))).toISOString()
  await sql(env).prepare('INSERT INTO conversion_download_issuances (token_hash, job_id, artifact_id, purpose, method, expires_at, created_at) VALUES (?, ?, ?, ?, \'GET\', ?, ?)').bind(await hash(token), jobId, artifactId, artifact.role === 'receipt' ? 'receipt' : 'download', expiresAt, iso()).run()
  const url = new URL(`/v1/downloads/${token}`, env.PF300_PUBLIC_API_ORIGIN).toString()
  return safe(200, { url, method: 'GET', expiresAt })
}
async function consumeDownload(env: PublicApiEnv, token: string): Promise<Response> {
  if (!/^[a-f0-9]{64}$/.test(token)) return failure(404, 'NOT_FOUND', 'download')
  const tokenHash = await hash(token); const now = iso()
  const issue = await sql(env).prepare('SELECT job_id, artifact_id FROM conversion_download_issuances WHERE token_hash = ? AND method = \'GET\' AND consumed_at IS NULL AND expires_at > ?').bind(tokenHash, now).first<{ job_id: string; artifact_id: string }>()
  if (!issue) return failure(404, 'NOT_FOUND', 'download')
  const changed = await sql(env).prepare('UPDATE conversion_download_issuances SET consumed_at = ? WHERE token_hash = ? AND consumed_at IS NULL AND expires_at > ?').bind(now, tokenHash, now).run(); if (changed.meta.changes !== 1) return failure(404, 'NOT_FOUND', 'download')
  const artifact = await sql(env).prepare("SELECT a.object_key, a.mime_type FROM conversion_artifacts a JOIN conversion_jobs j ON j.id = a.job_id AND j.current_attempt = a.attempt_no AND j.state = 'SUCCEEDED' AND j.expires_at > ? JOIN conversion_cleanup_obligations c ON c.job_id = a.job_id AND c.artifact_id = a.id AND c.target_kind = 'artifact' AND c.state != 'COMPLETED' WHERE a.id = ? AND a.job_id = ? AND a.role IN ('output', 'receipt') AND a.expires_at > ?").bind(now, issue.artifact_id, issue.job_id, now).first<{ object_key: string; mime_type: string }>(); if (!artifact) return failure(404, 'NOT_FOUND', 'download')
  const object = await env.CONVERSION_PRIVATE.get(artifact.object_key); if (!object) return failure(404, 'NOT_FOUND', 'download')
  return new Response(object.body, { headers: { 'content-type': artifact.mime_type, 'cache-control': 'no-store' } })
}

export async function handlePublicApi(request: Request, env: PublicApiEnv): Promise<Response> {
  if (request.headers.get('x-projectionfinder-internal-protocol') !== PF300_PROTOCOL_VERSION || request.method !== 'POST') return new Response(null, { status: 404, headers: { 'cache-control': 'no-store' } })
  let envelope: Envelope; try { envelope = await request.json() as Envelope } catch { return failure(400, 'INVALID_REQUEST', 'create', false, 'correct_input') }
  if (!envelope || envelope.version !== PF300_PROTOCOL_VERSION || typeof envelope.route !== 'string') return failure(400, 'INVALID_REQUEST', 'create', false, 'correct_input')
  if (env.PF302_SERVER_ENABLED !== '1' && ['create', 'complete', 'inspection', 'submit', 'retry'].includes(envelope.route)) return new Response(null, { status: 404, headers: { 'cache-control': 'no-store' } })
  if (envelope.route === 'create') return create(env, envelope.body)
  const body = record(envelope.body); const jobId = typeof body?.jobId === 'string' ? body.jobId : ''
  if (envelope.route === 'complete') return complete(env, jobId, envelope.ownerHash, body?.request)
  if (envelope.route === 'inspection') return inspection(env, jobId, envelope.ownerHash)
  if (envelope.route === 'submit') return submit(env, jobId, envelope.ownerHash, body?.request, body?.idempotencyKey)
  if (envelope.route === 'status') return status(env, jobId, envelope.ownerHash, typeof body?.etag === 'string' ? body.etag : null)
  if (envelope.route === 'cancel') return env.PF301_CANCEL_ENABLED === '1' ? cancel(env, jobId, envelope.ownerHash) : failure(404, 'NOT_FOUND', 'execute')
  if (envelope.route === 'retry') return env.PF301_RETRY_ENABLED === '1' ? retry(env, jobId, envelope.ownerHash, body?.idempotencyKey) : failure(404, 'NOT_FOUND', 'execute')
  if (envelope.route === 'receipt') return receipt(env, jobId, envelope.ownerHash)
  if (envelope.route === 'download') return issueDownload(env, jobId, envelope.ownerHash, typeof body?.artifactId === 'string' ? body.artifactId : '')
  if (envelope.route === 'consume-download' && typeof envelope.token === 'string') return consumeDownload(env, envelope.token)
  // Unknown internal routes remain unavailable.
  return failure(404, 'NOT_FOUND', 'create')
}
