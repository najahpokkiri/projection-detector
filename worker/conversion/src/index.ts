import { Container } from '@cloudflare/containers'
import { WorkflowEntrypoint, type WorkflowEvent, type WorkflowStep } from 'cloudflare:workers'
import { capabilitiesFromEnv, PF204_PROTOCOL_VERSION, validateExecutionPlan, type ExecutionPlan } from './execution/protocol'
import { executePrivateVectorPlan } from './execution/service'
import { ConversionJobRepository, RepositoryConflict } from './repository/job-repository'
import { finalizeSucceededAttempt, rollbackFinalization } from './receipt/finalize'
import { verifyObjectBytes } from './receipt/service'
import type { PublicApiEnv } from './public-api'

export { inspectPrivateArtifact, inspectionCapabilities } from './inspection/service'
export type { InspectionInput, InspectionOutcome, InspectionRequest, InspectionResult } from './inspection/protocol'
export { PF204_LIMITS, PF204_PROTOCOL_VERSION, validateExecutionPlan } from './execution/protocol'
export { executePrivateVectorPlan } from './execution/service'

type Pf201Smoke = {
  kind: 'pf201-smoke'
  correlation_id: string
}

type Pf204Transition = { id: string; transitionKeyHash: string; requestHash: string }
type Pf204Execution = {
  kind: 'pf204-vector-execution'
  jobId: string
  capabilityHash: string
  expectedRevision: number
  expectedLeaseRevision: number
  leaseOwnerHash: string
  leaseTokenHash: string
  plan: ExecutionPlan
  artifact: { id: string; cleanupId: string; expiresAt: string; cleanupDueAt: string }
  /** Caller allocates IDs only; all receipt facts come from D1, the plan, or the Container. */
  finalization?: Pf205Finalization
  transitions: { running: Pf204Transition; validating: Pf204Transition; succeeded: Pf204Transition; failed: Pf204Transition }
}
type Pf205Finalization = {
  manifest: { id: string; cleanupId: string }
  receipt: { id: string; cleanupId: string }
}

type InternalHealth = {
  protocol: string
  public_ingress_enabled: '0'
  server_submissions_enabled: '0'
  bindings: readonly ['CONVERSION_JOBS', 'CONVERSION_PRIVATE', 'CONVERSION_CONTAINER']
}

interface Env extends PublicApiEnv {
  CONVERSION_JOBS: D1Database
  CONVERSION_PRIVATE: R2Bucket
  CONVERSION_CONTAINER: DurableObjectNamespace<ProjectionFinderConversionContainer>
  CONVERSION_SERVICE: Fetcher
  CONVERSION_WORKFLOW: Workflow<Pf201Smoke>
  PUBLIC_INGRESS_ENABLED: '0'
  SERVER_SUBMISSIONS_ENABLED: '0'
  PF302_SERVER_ENABLED: '0' | '1'
  SMOKE_PROTOCOL_VERSION: string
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
}

const smokeCorrelation = /^pf201-[a-z0-9-]{8,80}$/
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/
const hash = /^[a-f0-9]{64}$/
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), {
  status,
  headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
})

function parseSmoke(value: unknown): Pf201Smoke | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const input = value as Partial<Pf201Smoke>
  return input.kind === 'pf201-smoke' && typeof input.correlation_id === 'string' && smokeCorrelation.test(input.correlation_id)
    ? { kind: input.kind, correlation_id: input.correlation_id }
    : null
}

function health(env: Env): InternalHealth {
  return {
    protocol: env.SMOKE_PROTOCOL_VERSION,
    public_ingress_enabled: env.PUBLIC_INGRESS_ENABLED,
    server_submissions_enabled: env.SERVER_SUBMISSIONS_ENABLED,
    bindings: ['CONVERSION_JOBS', 'CONVERSION_PRIVATE', 'CONVERSION_CONTAINER'],
  }
}

function now(): string { return new Date().toISOString() }
function later(minutes: number): string { return new Date(Date.now() + minutes * 60_000).toISOString() }
async function digest(value: string): Promise<string> {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))
  return [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}
async function deterministicId(seed: string): Promise<string> {
  const value = await digest(seed)
  return `${value.slice(0, 8)}-${value.slice(8, 12)}-4${value.slice(13, 16)}-a${value.slice(17, 20)}-${value.slice(20, 32)}`
}
function pf204OutputKey(jobId: string, attemptNo: number, inputMimeType: string, plan: ExecutionPlan): string {
  let driver = inputMimeType === 'application/geo+json' ? 'GeoJSON' : 'GPKG'
  let packaged = false
  for (const operation of plan.operations) {
    if (operation.operation === 'package') packaged = true
    else if (operation.operation === 'convert') driver = operation.driver
    else driver = 'GPKG'
  }
  return `${jobId}/output/attempt-${attemptNo}.${packaged ? 'zip' : driver === 'GeoJSON' ? 'geojson' : 'gpkg'}`
}
function validTransition(value: unknown): value is Pf204Transition {
  return !!value && typeof value === 'object' && uuid.test((value as Pf204Transition).id) && hash.test((value as Pf204Transition).transitionKeyHash) && hash.test((value as Pf204Transition).requestHash)
}
function exactObject(value: unknown, keys: readonly string[]): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length === keys.length && keys.every((key) => key in value)
}
function finalization(value: unknown): Pf205Finalization | null {
  if (!exactObject(value, ['manifest', 'receipt'])) return null
  const candidate = value as Partial<Pf205Finalization>
  if (!exactObject(candidate.manifest, ['id', 'cleanupId']) || !exactObject(candidate.receipt, ['id', 'cleanupId']) || !uuid.test(candidate.manifest.id ?? '') || !uuid.test(candidate.manifest.cleanupId ?? '') || !uuid.test(candidate.receipt.id ?? '') || !uuid.test(candidate.receipt.cleanupId ?? '')) return null
  return candidate as Pf205Finalization
}
function parseExecution(value: unknown, env: Env): Pf204Execution | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const candidate = value as Partial<Pf204Execution>
  if (candidate.kind !== 'pf204-vector-execution' || !uuid.test(candidate.jobId ?? '') || !hash.test(candidate.capabilityHash ?? '') || !hash.test(candidate.leaseOwnerHash ?? '') || !hash.test(candidate.leaseTokenHash ?? '') || !Number.isSafeInteger(candidate.expectedRevision) || (candidate.expectedRevision ?? -1) < 0 || !Number.isSafeInteger(candidate.expectedLeaseRevision) || (candidate.expectedLeaseRevision ?? -1) < 0 || !candidate.artifact || !uuid.test(candidate.artifact.id) || !uuid.test(candidate.artifact.cleanupId) || typeof candidate.artifact.expiresAt !== 'string' || typeof candidate.artifact.cleanupDueAt !== 'string' || !candidate.transitions || !validTransition(candidate.transitions.running) || !validTransition(candidate.transitions.validating) || !validTransition(candidate.transitions.succeeded) || !validTransition(candidate.transitions.failed)) return null
  const plan = validateExecutionPlan(candidate.plan, capabilitiesFromEnv(env as unknown as Record<string, unknown>))
  if (!plan.ok) return null
  if (env.PF205_FINALIZATION_ENABLED === '1' && (!candidate.finalization || !finalization(candidate.finalization))) return null
  if (candidate.finalization !== undefined && !finalization(candidate.finalization)) return null
  return { ...candidate, plan: plan.plan, ...(candidate.finalization === undefined ? {} : { finalization: candidate.finalization }) } as Pf204Execution
}

export class ProjectionFinderConversionContainer extends Container {
  defaultPort = 8080
  pingEndpoint = '/healthz'
  sleepAfter = '10m'
  enableInternet = false
}

export class ProjectionFinderConversionWorkflow extends WorkflowEntrypoint<Env, Pf201Smoke | Pf204Execution> {
  async run(event: WorkflowEvent<Pf201Smoke | Pf204Execution>, step: WorkflowStep): Promise<{ correlation_id: string; status: 'ok' } | { job_id: string; status: 'succeeded' }> {
    const execution = parseExecution(event.payload, this.env)
    if (execution) {
      try { return await this.runPf204(execution, step) }
      catch (error) { await this.failClosedExecution(execution).catch(() => undefined); throw error }
    }
    const input = parseSmoke(event.payload)
    if (!input) throw new Error('PF201_INVALID_SMOKE_PAYLOAD')

    await step.do('verify-private-service-binding', async () => {
      const response = await this.env.CONVERSION_SERVICE.fetch('https://conversion.internal/internal/health', {
        headers: { 'x-projectionfinder-internal-protocol': this.env.SMOKE_PROTOCOL_VERSION },
      })
      if (!response.ok) throw new Error(`PF201_INTERNAL_SERVICE_${response.status}`)
      const body = await response.json() as Partial<InternalHealth>
      if (body.public_ingress_enabled !== '0' || body.server_submissions_enabled !== '0') throw new Error('PF201_FLAGS_NOT_DISABLED')
      return { service: 'ok' }
    })

    await step.do('verify-private-storage-bindings', async () => {
      await this.env.CONVERSION_JOBS.prepare('SELECT 1 AS pf201_private_binding_check').first()
      await this.env.CONVERSION_PRIVATE.head(`_pf201-control/${input.correlation_id}`)
      return { d1: 'ok', r2: 'ok' }
    })

    await step.do('invoke-allowlisted-container-control', { retries: { limit: 1, delay: '1 second', backoff: 'constant' } }, async () => {
      const container = this.env.CONVERSION_CONTAINER.getByName('projectionfinder-conversion-runtime-v1')
      await container.startAndWaitForPorts()
      const response = await container.fetch(new Request('http://projectionfinder-conversion/control', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'gdal-version', correlation_id: input.correlation_id }),
      }))
      if (!response.ok) throw new Error(`PF201_CONTAINER_${response.status}`)
      const body = await response.json() as { correlation_id?: string; gdal_version?: string }
      if (body.correlation_id !== input.correlation_id || typeof body.gdal_version !== 'string') throw new Error('PF201_CONTAINER_PROTOCOL')
      return { container: 'ok' }
    })

    return { correlation_id: input.correlation_id, status: 'ok' }
  }

  /** A workflow exception must not strand the current attempt after durable state exists. */
  private async failClosedExecution(input: Pf204Execution): Promise<void> {
    const repository = new ConversionJobRepository(this.env.CONVERSION_JOBS)
    const queued = await this.env.CONVERSION_JOBS.prepare("SELECT attempt_no FROM conversion_job_transitions WHERE job_id = ? AND revision = ? AND to_state = 'QUEUED'").bind(input.jobId, input.expectedRevision).first<{ attempt_no: number }>()
    const job = await repository.getOwnedJob(input.jobId, input.capabilityHash, now())
    if (!queued || !job || job.current_attempt !== queued.attempt_no || !['QUEUED', 'RUNNING', 'VALIDATING'].includes(job.state)) return
    const attempt = await this.env.CONVERSION_JOBS.prepare('SELECT correlation_id, lease_owner_hash, lease_token_hash, lease_revision FROM conversion_job_attempts WHERE job_id = ? AND attempt_no = ?').bind(input.jobId, queued.attempt_no).first<{ correlation_id: string; lease_owner_hash: string | null; lease_token_hash: string | null; lease_revision: number }>()
    if (!attempt) return
    const occurredAt = now(); const requestHash = await digest(`pf301-reconcile:${input.jobId}:${queued.attempt_no}:${job.revision}`)
    const transitionKeyHash = await digest(`pf301-reconcile-transition:${input.jobId}:${queued.attempt_no}:${job.revision}`)
    const workflow = job.state !== 'QUEUED'
      ? (() => {
          if (attempt.lease_owner_hash !== input.leaseOwnerHash || attempt.lease_token_hash !== input.leaseTokenHash) throw new RepositoryConflict('PF202_TRANSITION_CONFLICT')
          return repository.acquireExecutionLease({ jobId: input.jobId, capabilityHash: input.capabilityHash, attemptNo: queued.attempt_no, expectedLeaseRevision: attempt.lease_revision, ownerHash: input.leaseOwnerHash, tokenHash: input.leaseTokenHash, acquiredAt: occurredAt, expiresAt: later(2) })
            .then((leaseRevision) => ({ actor: 'workflow' as const, executionLeaseOwnerHash: input.leaseOwnerHash, executionLeaseTokenHash: input.leaseTokenHash, executionLeaseRevision: leaseRevision }))
        })()
      : Promise.resolve({ actor: 'system' as const })
    const leased = await workflow
    await repository.failWithEvidence({ id: await deterministicId(`pf301-reconcile:${input.jobId}:${queued.attempt_no}:${job.revision}`), jobId: input.jobId, capabilityHash: input.capabilityHash, expectedRevision: job.revision, attemptNo: queued.attempt_no, from: job.state, to: 'FAILED', transitionKeyHash, requestHash, occurredAt, ...leased, evidence: { code: 'EXECUTION_UNAVAILABLE', stage: 'execute', retryable: true, userAction: 'retry', correlationId: attempt.correlation_id } })
  }

  private async runPf204(input: Pf204Execution, step: WorkflowStep): Promise<{ job_id: string; status: 'succeeded' }> {
    if (this.env.PF302_SERVER_ENABLED !== '1') throw new Error('PF302_SERVER_DISABLED')
    const repository = new ConversionJobRepository(this.env.CONVERSION_JOBS)
    const observedAt = now()
    const canonical = await step.do('pf204-load-canonical-input', async () => repository.loadCurrentExecutionInput(input.jobId, input.capabilityHash, observedAt))
    if (!canonical) throw new Error('PF204_CANONICAL_INPUT_DENIED')
    const attemptNo = (await repository.getOwnedJob(input.jobId, input.capabilityHash, observedAt))?.current_attempt
    if (!attemptNo) throw new Error('PF204_JOB_DENIED')
    const leaseRevision = await step.do('pf204-acquire-current-lease', async () => repository.acquireExecutionLease({ jobId: input.jobId, capabilityHash: input.capabilityHash, attemptNo, expectedLeaseRevision: input.expectedLeaseRevision, ownerHash: input.leaseOwnerHash, tokenHash: input.leaseTokenHash, acquiredAt: now(), expiresAt: later(2) }))
    const leased = { actor: 'workflow' as const, executionLeaseOwnerHash: input.leaseOwnerHash, executionLeaseTokenHash: input.leaseTokenHash, executionLeaseRevision: leaseRevision }
    await step.do('pf204-transition-running', async () => repository.transition({ id: input.transitions.running.id, jobId: input.jobId, capabilityHash: input.capabilityHash, expectedRevision: input.expectedRevision, attemptNo, from: 'QUEUED', to: 'RUNNING', transitionKeyHash: input.transitions.running.transitionKeyHash, requestHash: input.transitions.running.requestHash, occurredAt: now(), ...leased }))
    const outputKey = pf204OutputKey(input.jobId, attemptNo, canonical.mimeType, input.plan)
    const outcome = await step.do('pf204-execute-and-persist-verified-output', { retries: { limit: 1, delay: '1 second', backoff: 'constant' } }, async () => executePrivateVectorPlan(this.env, canonical, attemptNo, input.plan, outputKey), {
      rollback: async ({ output }) => {
        if (!output || !output.ok) return
        await this.env.CONVERSION_PRIVATE.delete(output.output.objectKey)
        await repository.removeOutputArtifactWithCleanup({
          id: input.artifact.id,
          jobId: input.jobId,
          capabilityHash: input.capabilityHash,
          attemptNo,
          objectKey: output.output.objectKey,
          cleanupId: input.artifact.cleanupId,
        })
      },
      rollbackConfig: { retries: { limit: 2, delay: '1 second', backoff: 'constant' } },
    })
    if (!outcome.ok) {
      try {
        await step.do('pf204-fail-closed', async () => repository.failWithEvidence({ id: input.transitions.failed.id, jobId: input.jobId, capabilityHash: input.capabilityHash, expectedRevision: input.expectedRevision + 1, attemptNo, from: 'RUNNING', to: 'FAILED', transitionKeyHash: input.transitions.failed.transitionKeyHash, requestHash: input.transitions.failed.requestHash, occurredAt: now(), ...leased, evidence: { code: outcome.code, stage: 'execute', retryable: true, userAction: 'retry', correlationId: canonical.correlationId } }))
      } catch (error) {
        if (error instanceof RepositoryConflict) throw new Error('PF204_CANCELLED_OR_STALE')
        throw error
      }
      throw new Error(outcome.code)
    }
    try {
      await step.do('pf204-transition-validating', async () => repository.transition({ id: input.transitions.validating.id, jobId: input.jobId, capabilityHash: input.capabilityHash, expectedRevision: input.expectedRevision + 1, attemptNo, from: 'RUNNING', to: 'VALIDATING', transitionKeyHash: input.transitions.validating.transitionKeyHash, requestHash: input.transitions.validating.requestHash, occurredAt: now(), ...leased }))
      await step.do('pf205-finalize-verify-and-succeed', async ({ attempt: workflowAttempt }) => {
        const createdAt = now()
        const output = { id: input.artifact.id, jobId: input.jobId, capabilityHash: input.capabilityHash, attemptNo, role: 'output' as const, objectKey: outcome.output.objectKey, mimeType: outcome.output.mimeType, byteCount: outcome.output.byteCount, sha256: outcome.output.sha256, driver: outcome.output.driver, accessPurpose: 'download' as const, relation: `pf204:${PF204_PROTOCOL_VERSION}`, expiresAt: input.artifact.expiresAt, createdAt, cleanupId: input.artifact.cleanupId, cleanupReason: 'success_retention' as const, cleanupDueAt: input.artifact.cleanupDueAt, ...leased }
        if (this.env.PF205_FINALIZATION_ENABLED !== '1') {
          // Legacy PF-204 messages fail closed at the PF-205 D1 success gate after output persistence.
          await repository.recordArtifactWithCleanup(output)
          return
        }
        if (!input.finalization || !/^sha256:(?!0{64}$)[a-f0-9]{64}$/.test(this.env.PF205_IMAGE_DIGEST)) throw new Error('PF205_FINALIZATION_DISABLED_OR_UNPINNED')
        const evidence = input.finalization
        const finalization = await finalizeSucceededAttempt(this.env.CONVERSION_PRIVATE, repository, {
          context: {
            jobId: input.jobId, attempt: attemptNo, correlationId: canonical.correlationId,
            input: { id: canonical.artifactId, role: 'input', objectKey: canonical.objectKey, mimeType: canonical.mimeType, bytes: canonical.bytes, sha256: canonical.sha256, driver: canonical.driver, accessPurpose: 'upload', relation: null, expiresAt: input.artifact.expiresAt },
            output: { id: output.id, role: 'output', objectKey: output.objectKey, mimeType: output.mimeType, bytes: output.byteCount, sha256: output.sha256, driver: output.driver, accessPurpose: 'download', relation: output.relation, expiresAt: output.expiresAt },
            plan: input.plan, operations: outcome.output.operations, createdAt, expiresAt: output.expiresAt, inputCleanupDueAt: canonical.cleanupDueAt, inspection: { ...outcome.output.inspection, driver: canonical.driver }, confirmedSourceCrs: outcome.output.confirmedSourceCrs, toolchain: { gdal: outcome.output.gdalVersion, proj: outcome.output.projVersion, geos: outcome.output.geosVersion, imageDigest: this.env.PF205_IMAGE_DIGEST, drivers: [...new Set([canonical.driver, 'GeoJSON', 'GPKG'])], grids: outcome.output.grids }, resources: { durationMs: outcome.output.durationMs, peakMemoryBytes: outcome.output.peakMemoryBytes, peakDiskBytes: outcome.output.peakDiskBytes, retries: workflowAttempt - 1 }, fidelity: outcome.output.fidelity,
          }, output,
          manifest: { id: evidence.manifest.id, cleanupId: evidence.manifest.cleanupId, jobId: input.jobId, capabilityHash: input.capabilityHash, attemptNo, objectKey: `${input.jobId}/receipt/attempt-${attemptNo}.manifest.json`, expiresAt: output.expiresAt, createdAt, cleanupReason: 'success_retention', cleanupDueAt: output.cleanupDueAt, ...leased },
          receipt: { id: evidence.receipt.id, cleanupId: evidence.receipt.cleanupId, jobId: input.jobId, capabilityHash: input.capabilityHash, attemptNo, objectKey: `${input.jobId}/receipt/attempt-${attemptNo}.receipt.json`, expiresAt: output.expiresAt, createdAt, cleanupReason: 'success_retention', cleanupDueAt: output.cleanupDueAt, ...leased },
        })
        try {
          const exact = await Promise.all([
            verifyObjectBytes(await this.env.CONVERSION_PRIVATE.get(canonical.objectKey), { bytes: canonical.bytes, sha256: canonical.sha256 }),
            verifyObjectBytes(await this.env.CONVERSION_PRIVATE.get(output.objectKey), { bytes: output.byteCount, sha256: output.sha256 }),
            verifyObjectBytes(await this.env.CONVERSION_PRIVATE.get(finalization.manifest.objectKey), { bytes: finalization.manifest.byteCount, sha256: finalization.manifest.sha256 }),
            verifyObjectBytes(await this.env.CONVERSION_PRIVATE.get(finalization.receipt.objectKey), { bytes: finalization.receipt.byteCount, sha256: finalization.receipt.sha256 }),
          ])
          if (!exact.every(Boolean)) throw new Error('PF205_TERMINAL_EVIDENCE_TAMPERED')
          await repository.transition({ id: input.transitions.succeeded.id, jobId: input.jobId, capabilityHash: input.capabilityHash, expectedRevision: input.expectedRevision + 2, attemptNo, from: 'VALIDATING', to: 'SUCCEEDED', transitionKeyHash: input.transitions.succeeded.transitionKeyHash, requestHash: input.transitions.succeeded.requestHash, occurredAt: now(), ...leased })
        } catch (error) {
          await rollbackFinalization(this.env.CONVERSION_PRIVATE, repository, { jobId: input.jobId, capabilityHash: input.capabilityHash, attemptNo, artifacts: [
            { id: input.artifact.id, cleanupId: input.artifact.cleanupId, objectKey: outcome.output.objectKey, role: 'output' },
            { id: finalization.manifest.id, cleanupId: finalization.manifest.cleanupId, objectKey: finalization.manifest.objectKey, role: 'manifest' },
            { id: finalization.receipt.id, cleanupId: finalization.receipt.cleanupId, objectKey: finalization.receipt.objectKey, role: 'receipt' },
          ], createdKeys: finalization.createdKeys, removeRecords: finalization.createdRecords })
          throw error
        }
        return finalization
      }, { rollback: async ({ output: result }) => {
        if (!result) return
        await rollbackFinalization(this.env.CONVERSION_PRIVATE, repository, { jobId: input.jobId, capabilityHash: input.capabilityHash, attemptNo, artifacts: [
          { id: input.artifact.id, cleanupId: input.artifact.cleanupId, objectKey: outcome.output.objectKey, role: 'output' },
          { id: result.manifest.id, cleanupId: result.manifest.cleanupId, objectKey: result.manifest.objectKey, role: 'manifest' },
          { id: result.receipt.id, cleanupId: result.receipt.cleanupId, objectKey: result.receipt.objectKey, role: 'receipt' },
        ], createdKeys: result.createdKeys, removeRecords: result.createdRecords })
      }, rollbackConfig: { retries: { limit: 2, delay: '1 second', backoff: 'constant' } } })
    } catch (error) {
      await this.env.CONVERSION_PRIVATE.delete(outcome.output.objectKey)
      if (error instanceof RepositoryConflict) throw new Error('PF204_CANCELLED_OR_STALE')
      throw error
    }
    if (this.env.PF205_FINALIZATION_ENABLED !== '1') throw new Error('PF205_FINALIZATION_DISABLED')
    return { job_id: input.jobId, status: 'succeeded' }
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (new URL(request.url).pathname === '/internal/pf300') {
      const { handlePublicApi } = await import('./public-api')
      return handlePublicApi(request, env)
    }
    if (request.method === 'GET' && new URL(request.url).pathname === '/internal/health' && request.headers.get('x-projectionfinder-internal-protocol') === env.SMOKE_PROTOCOL_VERSION) {
      return json(200, health(env))
    }
    return new Response(null, { status: 404, headers: { 'cache-control': 'no-store' } })
  },
}
