import type { ActorKind, ArtifactRole, CleanupReason, JobState, Operation } from '../domain/pf202'
import { isOperation, isSha256 } from '../domain/pf202'

type D1Result = { success: boolean; meta: { changes: number } }
type Statement = { bind(...values: unknown[]): Statement; run<T = unknown>(): Promise<D1Result>; first<T = unknown>(): Promise<T | null>; all<T = unknown>(): Promise<{ results: T[] }> }
type Database = { prepare(query: string): Statement; batch(statements: Statement[]): Promise<unknown[]> }

export type JobRecord = {
  id: string
  state: JobState
  revision: number
  current_attempt: number
  created_at: string
  updated_at: string
  expires_at: string
}

export type CreateJob = {
  id: string
  capabilityHash: string
  idempotencyHash: string
  requestHash: string
  operationSummary: readonly Operation[]
  correlationId: string
  createdAt: string
  expiresAt: string
}

export type Transition = {
  id: string
  jobId: string
  capabilityHash: string
  expectedRevision: number
  attemptNo: number
  from: JobState
  to: JobState
  transitionKeyHash: string
  requestHash: string
  actor: ActorKind
  occurredAt: string
  executionLeaseOwnerHash?: string
  executionLeaseTokenHash?: string
  executionLeaseRevision?: number
}

export type Retry = {
  id: string
  jobId: string
  capabilityHash: string
  expectedRevision: number
  previousAttemptNo: number
  correlationId: string
  transitionKeyHash: string
  requestHash: string
  occurredAt: string
}

export type QueueWithPlan = Transition & {
  canonicalPlanJson: string
  planHash: string
  operationSummaryJson: string
}

export type FailureEvidence = {
  code: string
  stage: 'create' | 'upload' | 'inspect' | 'confirm' | 'queue' | 'execute' | 'validate' | 'finalize' | 'download' | 'cleanup'
  retryable: boolean
  userAction: 'retry' | 'correct_input' | 'confirm_crs' | 'choose_supported_operation' | 'contact_support' | 'none'
  correlationId: string
}

export type FailWithEvidence = Omit<Transition, 'to'> & { to: 'FAILED'; evidence: FailureEvidence }

export type ExecutionLease = {
  jobId: string
  capabilityHash: string
  attemptNo: number
  expectedLeaseRevision: number
  ownerHash: string
  tokenHash: string
  acquiredAt: string
  expiresAt: string
}

export type ArtifactWithCleanup = {
  id: string
  jobId: string
  capabilityHash: string
  attemptNo: number
  role: ArtifactRole
  objectKey: string
  mimeType: string
  byteCount: number
  sha256: string
  driver: string
  accessPurpose: 'upload' | 'download' | 'internal_processing' | 'evidence'
  relation?: string
  expiresAt: string
  createdAt: string
  cleanupId: string
  cleanupReason: CleanupReason
  cleanupDueAt: string
  executionLeaseOwnerHash?: string
  executionLeaseTokenHash?: string
  executionLeaseRevision?: number
}

export type RemoveOutputArtifactWithCleanup = {
  id: string
  jobId: string
  capabilityHash: string
  attemptNo: number
  objectKey: string
  cleanupId: string
}

export type CleanupClaim = { id: string; claim_revision: number; job_id: string; artifact_id: string | null; due_at: string }
export type CleanupTarget = CleanupClaim & { object_key: string | null }
export type CurrentInspectionInput = {
  jobId: string; artifactId: string; objectKey: string; mimeType: string; bytes: number; sha256: string; driver: string; correlationId: string; cleanupDueAt: string
}

export type FinalizationArtifacts = { output: ArtifactWithCleanup; manifest: ArtifactWithCleanup; receipt: ArtifactWithCleanup }

export class RepositoryConflict extends Error {
  constructor(readonly code: 'PF202_OWNERSHIP_DENIED' | 'PF202_TRANSITION_CONFLICT' | 'PF202_INVALID_INPUT') {
    super(code)
  }
}

function assertHash(value: string): void {
  if (!isSha256(value)) throw new RepositoryConflict('PF202_INVALID_INPUT')
}

function assertId(value: string): void {
  if (!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(value)) {
    throw new RepositoryConflict('PF202_INVALID_INPUT')
  }
}

function assertTimestamp(value: string): void {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value) || new Date(value).toISOString() !== value) {
    throw new RepositoryConflict('PF202_INVALID_INPUT')
  }
}

function assertAfter(later: string, earlier: string): void {
  if (later <= earlier) throw new RepositoryConflict('PF202_INVALID_INPUT')
}

/**
 * Metadata-only D1 repository. Callers hash anonymous owner, capability,
 * idempotency and lease tokens before invoking it; this class never accepts bytes.
 */
export class ConversionJobRepository {
  constructor(private readonly db: Database) {}

  private statement(sql: string, ...values: unknown[]): Statement {
    return this.db.prepare(sql).bind(...values)
  }

  private transitionRequirements(input: Transition): { executionLeaseRequired: boolean; requiresActiveCapability: boolean } {
    assertId(input.id); assertId(input.jobId)
    assertHash(input.capabilityHash); assertHash(input.transitionKeyHash); assertHash(input.requestHash); assertTimestamp(input.occurredAt)
    const executionLeaseRequired =
      (input.from === 'QUEUED' && input.to === 'RUNNING') ||
      (input.from === 'RUNNING' && (input.to === 'VALIDATING' || input.to === 'FAILED')) ||
      (input.from === 'VALIDATING' && (input.to === 'SUCCEEDED' || input.to === 'FAILED'))
    if (executionLeaseRequired) {
      if (input.actor !== 'workflow') throw new RepositoryConflict('PF202_INVALID_INPUT')
      if (!input.executionLeaseOwnerHash || !input.executionLeaseTokenHash || input.executionLeaseRevision === undefined) {
        throw new RepositoryConflict('PF202_INVALID_INPUT')
      }
      assertHash(input.executionLeaseOwnerHash); assertHash(input.executionLeaseTokenHash)
      if (!Number.isInteger(input.executionLeaseRevision) || input.executionLeaseRevision < 1) {
        throw new RepositoryConflict('PF202_INVALID_INPUT')
      }
    } else if (input.actor === 'workflow' || input.executionLeaseOwnerHash || input.executionLeaseTokenHash || input.executionLeaseRevision !== undefined) {
      throw new RepositoryConflict('PF202_INVALID_INPUT')
    }
    return { executionLeaseRequired, requiresActiveCapability: input.actor === 'api' }
  }

  private validateFailureEvidence(evidence: FailureEvidence): void {
    if (!/^[A-Z0-9_]{3,64}$/.test(evidence.code) || !['create', 'upload', 'inspect', 'confirm', 'queue', 'execute', 'validate', 'finalize', 'download', 'cleanup'].includes(evidence.stage) || !['retry', 'correct_input', 'confirm_crs', 'choose_supported_operation', 'contact_support', 'none'].includes(evidence.userAction)) {
      throw new RepositoryConflict('PF202_INVALID_INPUT')
    }
    assertId(evidence.correlationId)
  }

  async createJob(input: CreateJob): Promise<JobRecord> {
    assertId(input.id); assertId(input.correlationId)
    assertHash(input.capabilityHash); assertHash(input.idempotencyHash); assertHash(input.requestHash)
    assertTimestamp(input.createdAt); assertTimestamp(input.expiresAt); assertAfter(input.expiresAt, input.createdAt)
    if (input.operationSummary.length === 0 || !input.operationSummary.every(isOperation)) {
      throw new RepositoryConflict('PF202_INVALID_INPUT')
    }
    const existing = await this.statement(
      `SELECT id, state, revision, current_attempt, created_at, updated_at, expires_at FROM conversion_jobs
       WHERE capability_hash = ? AND idempotency_hash = ? AND request_hash = ?
         AND state != 'EXPIRED' AND expires_at > ?`,
      input.capabilityHash, input.idempotencyHash, input.requestHash, input.createdAt,
    ).first<JobRecord>()
    if (existing) return existing
    try {
      await this.db.batch([
        this.statement(
          `INSERT INTO conversion_jobs (id, capability_hash, idempotency_hash, request_hash, state, revision, current_attempt, operation_summary_json, created_at, updated_at, expires_at)
           VALUES (?, ?, ?, ?, 'CREATED', 0, 1, ?, ?, ?, ?)`,
          input.id, input.capabilityHash, input.idempotencyHash, input.requestHash, JSON.stringify(input.operationSummary), input.createdAt, input.createdAt, input.expiresAt,
        ),
        this.statement(
          `INSERT INTO conversion_job_attempts (job_id, attempt_no, state, correlation_id, created_at)
           VALUES (?, 1, 'CREATED', ?, ?)`, input.id, input.correlationId, input.createdAt,
        ),
      ])
    } catch {
      const racedReplay = await this.statement(
        `SELECT id, state, revision, current_attempt, created_at, updated_at, expires_at FROM conversion_jobs
         WHERE capability_hash = ? AND idempotency_hash = ? AND request_hash = ?
           AND state != 'EXPIRED' AND expires_at > ?`,
        input.capabilityHash, input.idempotencyHash, input.requestHash, input.createdAt,
      ).first<JobRecord>()
      if (racedReplay) return racedReplay
      throw new RepositoryConflict('PF202_TRANSITION_CONFLICT')
    }
    const created = await this.getOwnedJob(input.id, input.capabilityHash, input.createdAt)
    if (!created) throw new RepositoryConflict('PF202_TRANSITION_CONFLICT')
    return created
  }

  async getOwnedJob(jobId: string, capabilityHash: string, observedAt: string): Promise<JobRecord | null> {
    assertId(jobId); assertHash(capabilityHash); assertTimestamp(observedAt)
    return this.statement(
      `SELECT id, state, revision, current_attempt, created_at, updated_at, expires_at FROM conversion_jobs
       WHERE id = ? AND capability_hash = ? AND state != 'EXPIRED' AND expires_at > ?`,
      jobId, capabilityHash, observedAt,
    ).first<JobRecord>()
  }

  /** PF-203's authority read: current owned, live canonical input only. */
  async loadCurrentInspectionInput(jobId: string, capabilityHash: string, observedAt: string): Promise<CurrentInspectionInput | null> {
    assertId(jobId); assertHash(capabilityHash); assertTimestamp(observedAt)
    const objectKey = `${jobId}/input/upload`
    return this.statement(
      `SELECT a.id AS artifactId, a.object_key AS objectKey, a.mime_type AS mimeType,
              a.byte_count AS bytes, a.sha256 AS sha256, a.driver AS driver,
              current_attempt.correlation_id AS correlationId, cleanup.due_at AS cleanupDueAt
       FROM conversion_jobs j
       JOIN conversion_job_attempts current_attempt
         ON current_attempt.job_id = j.id AND current_attempt.attempt_no = j.current_attempt
       JOIN conversion_artifacts a
         ON a.job_id = j.id AND a.attempt_no = j.current_attempt
       JOIN conversion_cleanup_obligations cleanup
         ON cleanup.job_id = a.job_id AND cleanup.artifact_id = a.id AND cleanup.target_kind = 'artifact' AND cleanup.state != 'COMPLETED'
       WHERE j.id = ? AND j.capability_hash = ? AND j.state IN ('READY', 'INSPECTING')
         AND j.expires_at > ? AND a.role = 'input' AND a.object_key = ? AND a.expires_at > ?
         AND 1 = (SELECT COUNT(*) FROM conversion_artifacts x
                  WHERE x.job_id = j.id AND x.attempt_no = j.current_attempt
                    AND x.role = 'input' AND x.object_key = ? AND x.expires_at > ?)
         AND 1 = (SELECT COUNT(*) FROM conversion_cleanup_obligations o WHERE o.job_id = a.job_id AND o.artifact_id = a.id AND o.target_kind = 'artifact' AND o.state != 'COMPLETED')
       LIMIT 1`,
      jobId, capabilityHash, observedAt, objectKey, observedAt, objectKey, observedAt,
    ).first<Omit<CurrentInspectionInput, 'jobId'>>()
      .then((row) => row ? { jobId, ...row } : null)
  }

  /** PF-204's authority read: only the current queued attempt may execute its canonical input. */
  async loadCurrentExecutionInput(jobId: string, capabilityHash: string, observedAt: string): Promise<CurrentInspectionInput | null> {
    assertId(jobId); assertHash(capabilityHash); assertTimestamp(observedAt)
    const objectKey = `${jobId}/input/upload`
    return this.statement(
      `SELECT a.id AS artifactId, a.object_key AS objectKey, a.mime_type AS mimeType,
              a.byte_count AS bytes, a.sha256 AS sha256, a.driver AS driver,
              current_attempt.correlation_id AS correlationId, cleanup.due_at AS cleanupDueAt
       FROM conversion_jobs j
       JOIN conversion_job_attempts current_attempt
         ON current_attempt.job_id = j.id AND current_attempt.attempt_no = j.current_attempt
       JOIN conversion_artifacts a
         ON a.job_id = j.id AND a.attempt_no = j.current_attempt
       JOIN conversion_cleanup_obligations cleanup
         ON cleanup.job_id = a.job_id AND cleanup.artifact_id = a.id AND cleanup.target_kind = 'artifact' AND cleanup.state != 'COMPLETED'
       WHERE j.id = ? AND j.capability_hash = ? AND j.state = 'QUEUED'
         AND j.expires_at > ? AND a.role = 'input' AND a.object_key = ? AND a.expires_at > ?
         AND 1 = (SELECT COUNT(*) FROM conversion_artifacts x
                  WHERE x.job_id = j.id AND x.attempt_no = j.current_attempt
                    AND x.role = 'input' AND x.object_key = ? AND x.expires_at > ?)
         AND 1 = (SELECT COUNT(*) FROM conversion_cleanup_obligations o WHERE o.job_id = a.job_id AND o.artifact_id = a.id AND o.target_kind = 'artifact' AND o.state != 'COMPLETED')
       LIMIT 1`,
      jobId, capabilityHash, observedAt, objectKey, observedAt, objectKey, observedAt,
    ).first<Omit<CurrentInspectionInput, 'jobId'>>()
      .then((row) => row ? { jobId, ...row } : null)
  }

  async acquireExecutionLease(input: ExecutionLease): Promise<number> {
    assertId(input.jobId); assertHash(input.capabilityHash); assertHash(input.ownerHash); assertHash(input.tokenHash)
    assertTimestamp(input.acquiredAt); assertTimestamp(input.expiresAt); assertAfter(input.expiresAt, input.acquiredAt)
    const result = await this.statement(
      `UPDATE conversion_job_attempts
       SET lease_owner_hash = ?, lease_token_hash = ?, lease_revision = lease_revision + 1, lease_expires_at = ?
       WHERE job_id = ? AND attempt_no = ? AND lease_revision = ?
         AND (lease_expires_at IS NULL OR lease_expires_at <= ? OR (lease_owner_hash = ? AND lease_token_hash = ?))
         AND EXISTS (
           SELECT 1 FROM conversion_jobs j WHERE j.id = conversion_job_attempts.job_id
             AND j.capability_hash = ? AND j.current_attempt = conversion_job_attempts.attempt_no
             AND j.state IN ('QUEUED', 'RUNNING', 'VALIDATING') AND j.expires_at > ?
         )`,
      input.ownerHash, input.tokenHash, input.expiresAt,
      input.jobId, input.attemptNo, input.expectedLeaseRevision, input.acquiredAt,
      input.ownerHash, input.tokenHash, input.capabilityHash, input.acquiredAt,
    ).run()
    if (result.meta.changes !== 1) throw new RepositoryConflict('PF202_TRANSITION_CONFLICT')
    return input.expectedLeaseRevision + 1
  }

  async transition(input: Transition): Promise<JobRecord> {
    const { executionLeaseRequired, requiresActiveCapability } = this.transitionRequirements(input)
    const replay = await this.statement(
      `SELECT j.id, t.to_state AS state, t.revision, t.attempt_no AS current_attempt,
              j.created_at, t.occurred_at AS updated_at, j.expires_at
       FROM conversion_job_transitions t JOIN conversion_jobs j ON j.id = t.job_id
       WHERE t.job_id = ? AND t.transition_key_hash = ? AND t.request_hash = ?
         AND t.from_state = ? AND t.to_state = ? AND t.revision = ? AND t.attempt_no = ? AND t.actor_kind = ?
         AND t.execution_lease_owner_hash IS ? AND t.execution_lease_token_hash IS ? AND t.execution_lease_revision IS ?
         AND (? = 0 OR (j.capability_hash = ? AND j.state != 'EXPIRED' AND j.expires_at > ?))`,
      input.jobId, input.transitionKeyHash, input.requestHash, input.from, input.to,
      input.expectedRevision + 1, input.attemptNo, input.actor,
      input.executionLeaseOwnerHash ?? null, input.executionLeaseTokenHash ?? null, input.executionLeaseRevision ?? null,
      requiresActiveCapability ? 1 : 0, input.capabilityHash, input.occurredAt,
    ).first<JobRecord>()
    if (replay) return replay
    try {
      await this.db.batch([
        this.statement(
          `UPDATE conversion_jobs
           SET previous_state = state, state = ?, revision = revision + 1, updated_at = ?,
               capability_hash = CASE WHEN ? = 'EXPIRED' THEN NULL ELSE capability_hash END,
               terminal_at = CASE WHEN ? IN ('SUCCEEDED', 'CANCELLED', 'FAILED', 'EXPIRED') THEN ? ELSE terminal_at END
           WHERE id = ? AND capability_hash = ? AND revision = ? AND state = ? AND current_attempt = ?
             AND (? = 0 OR (state != 'EXPIRED' AND expires_at > ?))
             AND (? = 0 OR EXISTS (
               SELECT 1 FROM conversion_job_attempts a WHERE a.job_id = conversion_jobs.id
                 AND a.attempt_no = conversion_jobs.current_attempt
                 AND a.lease_owner_hash = ? AND a.lease_token_hash = ? AND a.lease_revision = ?
                 AND a.lease_expires_at > ?
             ))`,
          input.to, input.occurredAt, input.to, input.to, input.occurredAt, input.jobId, input.capabilityHash,
          input.expectedRevision, input.from, input.attemptNo,
          requiresActiveCapability ? 1 : 0, input.occurredAt,
          executionLeaseRequired ? 1 : 0, input.executionLeaseOwnerHash ?? null, input.executionLeaseTokenHash ?? null,
          input.executionLeaseRevision ?? null, input.occurredAt,
        ),
        this.statement(
          `INSERT INTO conversion_job_transitions (id, job_id, attempt_no, revision, from_state, to_state, transition_key_hash, request_hash, actor_kind, execution_lease_owner_hash, execution_lease_token_hash, execution_lease_revision, occurred_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          input.id, input.jobId, input.attemptNo, input.expectedRevision + 1, input.from, input.to,
          input.transitionKeyHash, input.requestHash, input.actor,
          input.executionLeaseOwnerHash ?? null, input.executionLeaseTokenHash ?? null, input.executionLeaseRevision ?? null,
          input.occurredAt,
        ),
      ])
    } catch {
      const duplicate = await this.statement(
        `SELECT j.id, t.to_state AS state, t.revision, t.attempt_no AS current_attempt,
                j.created_at, t.occurred_at AS updated_at, j.expires_at
         FROM conversion_job_transitions t JOIN conversion_jobs j ON j.id = t.job_id
         WHERE t.job_id = ? AND t.transition_key_hash = ? AND t.request_hash = ?
           AND t.from_state = ? AND t.to_state = ? AND t.revision = ? AND t.attempt_no = ? AND t.actor_kind = ?
           AND t.execution_lease_owner_hash IS ? AND t.execution_lease_token_hash IS ? AND t.execution_lease_revision IS ?
           AND (? = 0 OR (j.capability_hash = ? AND j.state != 'EXPIRED' AND j.expires_at > ?))`,
        input.jobId, input.transitionKeyHash, input.requestHash, input.from, input.to,
        input.expectedRevision + 1, input.attemptNo, input.actor,
        input.executionLeaseOwnerHash ?? null, input.executionLeaseTokenHash ?? null, input.executionLeaseRevision ?? null,
        requiresActiveCapability ? 1 : 0, input.capabilityHash, input.occurredAt,
      ).first<JobRecord>()
      if (duplicate) return duplicate
      throw new RepositoryConflict('PF202_TRANSITION_CONFLICT')
    }
    const updated = await this.statement(
      `SELECT j.id, t.to_state AS state, t.revision, t.attempt_no AS current_attempt,
              j.created_at, t.occurred_at AS updated_at, j.expires_at
       FROM conversion_job_transitions t JOIN conversion_jobs j ON j.id = t.job_id
       WHERE t.id = ? AND t.job_id = ?`,
      input.id, input.jobId,
    ).first<JobRecord>()
    if (!updated) throw new RepositoryConflict('PF202_OWNERSHIP_DENIED')
    return updated
  }

  /** Commits a terminal failure and its safe public evidence at one revision. */
  async failWithEvidence(input: FailWithEvidence): Promise<JobRecord> {
    if (input.to !== 'FAILED') throw new RepositoryConflict('PF202_INVALID_INPUT')
    this.validateFailureEvidence(input.evidence)
    const { executionLeaseRequired, requiresActiveCapability } = this.transitionRequirements(input)
    const replay = await this.statement(
      `SELECT j.id, t.to_state AS state, t.revision, t.attempt_no AS current_attempt,
              j.created_at, t.occurred_at AS updated_at, j.expires_at
       FROM conversion_job_transitions t JOIN conversion_jobs j ON j.id = t.job_id
       JOIN conversion_attempt_failures f ON f.job_id = t.job_id AND f.attempt_no = t.attempt_no
       WHERE t.job_id = ? AND t.transition_key_hash = ? AND t.request_hash = ?
         AND t.from_state = ? AND t.to_state = 'FAILED' AND t.revision = ? AND t.attempt_no = ? AND t.actor_kind = ?
         AND t.execution_lease_owner_hash IS ? AND t.execution_lease_token_hash IS ? AND t.execution_lease_revision IS ?
         AND f.code = ? AND f.stage = ? AND f.retryable = ? AND f.user_action = ? AND f.correlation_id = ?
         AND (? = 0 OR (j.capability_hash = ? AND j.state != 'EXPIRED' AND j.expires_at > ?))`,
      input.jobId, input.transitionKeyHash, input.requestHash, input.from, input.expectedRevision + 1, input.attemptNo, input.actor,
      input.executionLeaseOwnerHash ?? null, input.executionLeaseTokenHash ?? null, input.executionLeaseRevision ?? null,
      input.evidence.code, input.evidence.stage, input.evidence.retryable ? 1 : 0, input.evidence.userAction, input.evidence.correlationId,
      requiresActiveCapability ? 1 : 0, input.capabilityHash, input.occurredAt,
    ).first<JobRecord>()
    if (replay) return replay
    try {
      await this.db.batch([
        this.statement(
          `UPDATE conversion_jobs
           SET previous_state = state, state = 'FAILED', revision = revision + 1, updated_at = ?, terminal_at = ?
           WHERE id = ? AND capability_hash = ? AND revision = ? AND state = ? AND current_attempt = ?
             AND (? = 0 OR (state != 'EXPIRED' AND expires_at > ?))
             AND (? = 0 OR EXISTS (
               SELECT 1 FROM conversion_job_attempts a WHERE a.job_id = conversion_jobs.id
                 AND a.attempt_no = conversion_jobs.current_attempt
                 AND a.lease_owner_hash = ? AND a.lease_token_hash = ? AND a.lease_revision = ?
                 AND a.lease_expires_at > ?
             ))`,
          input.occurredAt, input.occurredAt, input.jobId, input.capabilityHash, input.expectedRevision, input.from, input.attemptNo,
          requiresActiveCapability ? 1 : 0, input.occurredAt,
          executionLeaseRequired ? 1 : 0, input.executionLeaseOwnerHash ?? null, input.executionLeaseTokenHash ?? null,
          input.executionLeaseRevision ?? null, input.occurredAt,
        ),
        this.statement(
          `INSERT INTO conversion_job_transitions (id, job_id, attempt_no, revision, from_state, to_state, transition_key_hash, request_hash, actor_kind, execution_lease_owner_hash, execution_lease_token_hash, execution_lease_revision, occurred_at)
           VALUES (?, ?, ?, ?, ?, 'FAILED', ?, ?, ?, ?, ?, ?, ?)`,
          input.id, input.jobId, input.attemptNo, input.expectedRevision + 1, input.from,
          input.transitionKeyHash, input.requestHash, input.actor,
          input.executionLeaseOwnerHash ?? null, input.executionLeaseTokenHash ?? null, input.executionLeaseRevision ?? null,
          input.occurredAt,
        ),
        this.statement(
          `INSERT INTO conversion_attempt_failures (job_id, attempt_no, code, stage, retryable, user_action, correlation_id, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          input.jobId, input.attemptNo, input.evidence.code, input.evidence.stage, input.evidence.retryable ? 1 : 0,
          input.evidence.userAction, input.evidence.correlationId, input.occurredAt,
        ),
      ])
    } catch {
      const duplicate = await this.statement(
        `SELECT j.id, t.to_state AS state, t.revision, t.attempt_no AS current_attempt,
                j.created_at, t.occurred_at AS updated_at, j.expires_at
         FROM conversion_job_transitions t JOIN conversion_jobs j ON j.id = t.job_id
         JOIN conversion_attempt_failures f ON f.job_id = t.job_id AND f.attempt_no = t.attempt_no
         WHERE t.job_id = ? AND t.transition_key_hash = ? AND t.request_hash = ?
           AND t.from_state = ? AND t.to_state = 'FAILED' AND t.revision = ? AND t.attempt_no = ? AND t.actor_kind = ?
           AND t.execution_lease_owner_hash IS ? AND t.execution_lease_token_hash IS ? AND t.execution_lease_revision IS ?
           AND f.code = ? AND f.stage = ? AND f.retryable = ? AND f.user_action = ? AND f.correlation_id = ?
           AND (? = 0 OR (j.capability_hash = ? AND j.state != 'EXPIRED' AND j.expires_at > ?))`,
        input.jobId, input.transitionKeyHash, input.requestHash, input.from, input.expectedRevision + 1, input.attemptNo, input.actor,
        input.executionLeaseOwnerHash ?? null, input.executionLeaseTokenHash ?? null, input.executionLeaseRevision ?? null,
        input.evidence.code, input.evidence.stage, input.evidence.retryable ? 1 : 0, input.evidence.userAction, input.evidence.correlationId,
        requiresActiveCapability ? 1 : 0, input.capabilityHash, input.occurredAt,
      ).first<JobRecord>()
      if (duplicate) return duplicate
      throw new RepositoryConflict('PF202_TRANSITION_CONFLICT')
    }
    const updated = await this.statement(
      `SELECT j.id, t.to_state AS state, t.revision, t.attempt_no AS current_attempt,
              j.created_at, t.occurred_at AS updated_at, j.expires_at
       FROM conversion_job_transitions t JOIN conversion_jobs j ON j.id = t.job_id
       WHERE t.id = ? AND t.job_id = ?`,
      input.id, input.jobId,
    ).first<JobRecord>()
    if (!updated) throw new RepositoryConflict('PF202_OWNERSHIP_DENIED')
    return updated
  }

  async retry(input: Retry): Promise<JobRecord> {
    assertId(input.id); assertId(input.jobId); assertId(input.correlationId)
    assertHash(input.capabilityHash); assertHash(input.transitionKeyHash); assertHash(input.requestHash); assertTimestamp(input.occurredAt)
    const nextAttempt = input.previousAttemptNo + 1
    const replay = await this.statement(
      `SELECT j.id, t.to_state AS state, t.revision, t.attempt_no AS current_attempt,
              j.created_at, t.occurred_at AS updated_at, j.expires_at
       FROM conversion_job_transitions t JOIN conversion_jobs j ON j.id = t.job_id
       WHERE t.job_id = ? AND t.transition_key_hash = ? AND t.request_hash = ?
         AND t.from_state = 'FAILED' AND t.to_state = 'QUEUED' AND t.revision = ? AND t.attempt_no = ? AND t.actor_kind = 'api'
         AND j.capability_hash = ? AND j.state != 'EXPIRED' AND j.expires_at > ?`,
      input.jobId, input.transitionKeyHash, input.requestHash, input.expectedRevision + 1, nextAttempt,
      input.capabilityHash, input.occurredAt,
    ).first<JobRecord>()
    if (replay) return replay
    try {
      await this.db.batch([
        this.statement(
          `INSERT INTO conversion_job_attempts (job_id, attempt_no, state, correlation_id, created_at)
           VALUES (?, ?, 'QUEUED', ?, ?)`,
          input.jobId, nextAttempt, input.correlationId, input.occurredAt,
        ),
        this.statement(
          `UPDATE conversion_jobs SET previous_state = state, state = 'QUEUED', revision = revision + 1,
             current_attempt = ?, updated_at = ?, terminal_at = NULL
           WHERE id = ? AND capability_hash = ?
             AND revision = ? AND state = 'FAILED' AND current_attempt = ?
             AND expires_at > ?`,
          nextAttempt, input.occurredAt, input.jobId, input.capabilityHash,
          input.expectedRevision, input.previousAttemptNo, input.occurredAt,
        ),
        this.statement(
          `INSERT INTO conversion_job_transitions (id, job_id, attempt_no, revision, from_state, to_state, transition_key_hash, request_hash, actor_kind, occurred_at)
           VALUES (?, ?, ?, ?, 'FAILED', 'QUEUED', ?, ?, 'api', ?)`,
          input.id, input.jobId, nextAttempt, input.expectedRevision + 1,
          input.transitionKeyHash, input.requestHash, input.occurredAt,
        ),
      ])
    } catch {
      const duplicate = await this.statement(
        `SELECT j.id, t.to_state AS state, t.revision, t.attempt_no AS current_attempt,
                j.created_at, t.occurred_at AS updated_at, j.expires_at
         FROM conversion_job_transitions t JOIN conversion_jobs j ON j.id = t.job_id
         WHERE t.job_id = ? AND t.transition_key_hash = ? AND t.request_hash = ?
           AND t.from_state = 'FAILED' AND t.to_state = 'QUEUED' AND t.revision = ? AND t.attempt_no = ? AND t.actor_kind = 'api'
           AND j.capability_hash = ? AND j.state != 'EXPIRED' AND j.expires_at > ?`,
        input.jobId, input.transitionKeyHash, input.requestHash, input.expectedRevision + 1, nextAttempt,
        input.capabilityHash, input.occurredAt,
      ).first<JobRecord>()
      if (duplicate) return duplicate
      throw new RepositoryConflict('PF202_TRANSITION_CONFLICT')
    }
    const updated = await this.getOwnedJob(input.jobId, input.capabilityHash, input.occurredAt)
    if (!updated) throw new RepositoryConflict('PF202_OWNERSHIP_DENIED')
    return updated
  }

  /** Atomically records the exact accepted PF-204 plan with its queue transition. */
  async queueWithPlan(input: QueueWithPlan): Promise<JobRecord> {
    if (input.from !== 'NEEDS_CONFIRMATION' || input.to !== 'QUEUED' || input.actor !== 'api') throw new RepositoryConflict('PF202_INVALID_INPUT')
    assertId(input.id); assertId(input.jobId); assertHash(input.capabilityHash); assertHash(input.transitionKeyHash); assertHash(input.requestHash); assertHash(input.planHash); assertTimestamp(input.occurredAt)
    const replay = await this.statement(
      `SELECT j.id, t.to_state AS state, t.revision, t.attempt_no AS current_attempt, j.created_at, t.occurred_at AS updated_at, j.expires_at
       FROM conversion_job_transitions t JOIN conversion_jobs j ON j.id = t.job_id JOIN conversion_execution_plans p ON p.job_id = j.id
       WHERE t.job_id = ? AND t.transition_key_hash = ? AND t.request_hash = ? AND t.from_state = 'NEEDS_CONFIRMATION'
         AND t.to_state = 'QUEUED' AND t.revision = ? AND t.attempt_no = ? AND t.actor_kind = 'api'
         AND p.canonical_plan_json = ? AND p.plan_hash = ? AND j.capability_hash = ? AND j.expires_at > ?`,
      input.jobId, input.transitionKeyHash, input.requestHash, input.expectedRevision + 1, input.attemptNo,
      input.canonicalPlanJson, input.planHash, input.capabilityHash, input.occurredAt,
    ).first<JobRecord>()
    if (replay) return replay
    try {
      await this.db.batch([
        this.statement('INSERT INTO conversion_execution_plans (job_id, canonical_plan_json, plan_hash, accepted_revision, created_at) VALUES (?, ?, ?, ?, ?)', input.jobId, input.canonicalPlanJson, input.planHash, input.expectedRevision + 1, input.occurredAt),
        this.statement('UPDATE conversion_upload_expectations SET operation_summary_json = ? WHERE job_id = ?', input.operationSummaryJson, input.jobId),
        this.statement(
          `UPDATE conversion_jobs SET previous_state = state, state = 'QUEUED', revision = revision + 1, updated_at = ?
           WHERE id = ? AND capability_hash = ? AND revision = ? AND state = 'NEEDS_CONFIRMATION' AND current_attempt = ? AND expires_at > ?`,
          input.occurredAt, input.jobId, input.capabilityHash, input.expectedRevision, input.attemptNo, input.occurredAt,
        ),
        this.statement(
          `INSERT INTO conversion_job_transitions (id, job_id, attempt_no, revision, from_state, to_state, transition_key_hash, request_hash, actor_kind, occurred_at)
           VALUES (?, ?, ?, ?, 'NEEDS_CONFIRMATION', 'QUEUED', ?, ?, 'api', ?)`,
          input.id, input.jobId, input.attemptNo, input.expectedRevision + 1, input.transitionKeyHash, input.requestHash, input.occurredAt,
        ),
      ])
    } catch {
      const duplicate = await this.statement(
        `SELECT j.id, t.to_state AS state, t.revision, t.attempt_no AS current_attempt, j.created_at, t.occurred_at AS updated_at, j.expires_at
         FROM conversion_job_transitions t JOIN conversion_jobs j ON j.id = t.job_id JOIN conversion_execution_plans p ON p.job_id = j.id
         WHERE t.job_id = ? AND t.transition_key_hash = ? AND t.request_hash = ? AND t.from_state = 'NEEDS_CONFIRMATION'
           AND t.to_state = 'QUEUED' AND t.revision = ? AND t.attempt_no = ? AND t.actor_kind = 'api'
           AND p.canonical_plan_json = ? AND p.plan_hash = ? AND j.capability_hash = ? AND j.expires_at > ?`,
        input.jobId, input.transitionKeyHash, input.requestHash, input.expectedRevision + 1, input.attemptNo,
        input.canonicalPlanJson, input.planHash, input.capabilityHash, input.occurredAt,
      ).first<JobRecord>()
      if (duplicate) return duplicate
      throw new RepositoryConflict('PF202_TRANSITION_CONFLICT')
    }
    const updated = await this.getOwnedJob(input.jobId, input.capabilityHash, input.occurredAt)
    if (!updated) throw new RepositoryConflict('PF202_OWNERSHIP_DENIED')
    return updated
  }

  async recordArtifactWithCleanup(input: ArtifactWithCleanup): Promise<void> {
    assertId(input.id); assertId(input.jobId); assertId(input.cleanupId)
    assertHash(input.capabilityHash); assertHash(input.sha256)
    assertTimestamp(input.expiresAt); assertTimestamp(input.createdAt); assertTimestamp(input.cleanupDueAt)
    assertAfter(input.expiresAt, input.createdAt)
    if (input.role !== 'input') {
      if (!input.executionLeaseOwnerHash || !input.executionLeaseTokenHash || input.executionLeaseRevision === undefined) {
        throw new RepositoryConflict('PF202_INVALID_INPUT')
      }
      assertHash(input.executionLeaseOwnerHash); assertHash(input.executionLeaseTokenHash)
      if (!Number.isInteger(input.executionLeaseRevision) || input.executionLeaseRevision < 1) {
        throw new RepositoryConflict('PF202_INVALID_INPUT')
      }
    }
    try {
      await this.db.batch([
        this.statement(
        `INSERT INTO conversion_artifacts (id, job_id, attempt_no, role, object_key, mime_type, byte_count, sha256, driver, access_purpose, relation, expires_at, created_at)
         SELECT ?, j.id, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
         FROM conversion_jobs j JOIN conversion_job_attempts a
           ON a.job_id = j.id AND a.attempt_no = j.current_attempt
         WHERE j.id = ? AND j.capability_hash = ? AND j.current_attempt = ?
           AND j.state != 'EXPIRED' AND j.expires_at > ?
           AND (
             (? = 'input' AND j.state IN ('CREATED', 'UPLOADING', 'READY', 'INSPECTING', 'NEEDS_CONFIRMATION'))
             OR
             (? != 'input' AND j.state IN ('RUNNING', 'VALIDATING')
               AND a.lease_owner_hash = ? AND a.lease_token_hash = ? AND a.lease_revision = ?
               AND a.lease_expires_at > ?)
           )`,
        input.id, input.attemptNo, input.role, input.objectKey, input.mimeType, input.byteCount, input.sha256, input.driver, input.accessPurpose, input.relation ?? null, input.expiresAt, input.createdAt,
        input.jobId, input.capabilityHash, input.attemptNo, input.createdAt,
        input.role, input.role, input.executionLeaseOwnerHash ?? null, input.executionLeaseTokenHash ?? null,
        input.executionLeaseRevision ?? null, input.createdAt,
        ),
        this.statement(
        `INSERT INTO conversion_cleanup_obligations (id, job_id, artifact_id, target_kind, reason, due_at, created_at)
         VALUES (?, ?, ?, 'artifact', ?, ?, ?)`, input.cleanupId, input.jobId, input.id, input.cleanupReason, input.cleanupDueAt, input.createdAt,
        ),
      ])
    } catch {
      throw new RepositoryConflict('PF202_TRANSITION_CONFLICT')
    }
  }

  /** PF-205 persists the current attempt's output evidence as one D1 transaction. */
  async recordFinalizationArtifacts(input: FinalizationArtifacts): Promise<void> {
    const artifacts = [input.output, input.manifest, input.receipt]
    if (artifacts[0].role !== 'output' || artifacts[1].role !== 'manifest' || artifacts[2].role !== 'receipt') throw new RepositoryConflict('PF202_INVALID_INPUT')
    const first = artifacts[0]
    if (!artifacts.every((artifact) => artifact.jobId === first.jobId && artifact.capabilityHash === first.capabilityHash && artifact.attemptNo === first.attemptNo && artifact.createdAt === first.createdAt && artifact.executionLeaseOwnerHash === first.executionLeaseOwnerHash && artifact.executionLeaseTokenHash === first.executionLeaseTokenHash && artifact.executionLeaseRevision === first.executionLeaseRevision)) throw new RepositoryConflict('PF202_INVALID_INPUT')
    for (const artifact of artifacts) {
      assertId(artifact.id); assertId(artifact.cleanupId); assertHash(artifact.sha256); assertTimestamp(artifact.expiresAt); assertTimestamp(artifact.cleanupDueAt)
      if (artifact.expiresAt !== artifact.cleanupDueAt || artifact.expiresAt <= artifact.createdAt || artifact.byteCount < 1) throw new RepositoryConflict('PF202_INVALID_INPUT')
    }
    if (!first.executionLeaseOwnerHash || !first.executionLeaseTokenHash || first.executionLeaseRevision === undefined) throw new RepositoryConflict('PF202_INVALID_INPUT')
    try {
      const statements: Statement[] = []
      for (const artifact of artifacts) {
        statements.push(this.statement(
          `INSERT INTO conversion_artifacts (id, job_id, attempt_no, role, object_key, mime_type, byte_count, sha256, driver, access_purpose, relation, expires_at, created_at)
           SELECT ?, j.id, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ? FROM conversion_jobs j JOIN conversion_job_attempts a ON a.job_id = j.id AND a.attempt_no = j.current_attempt
           WHERE j.id = ? AND j.capability_hash = ? AND j.current_attempt = ? AND j.state = 'VALIDATING' AND j.expires_at > ?
             AND a.lease_owner_hash = ? AND a.lease_token_hash = ? AND a.lease_revision = ? AND a.lease_expires_at > ?`,
          artifact.id, artifact.attemptNo, artifact.role, artifact.objectKey, artifact.mimeType, artifact.byteCount, artifact.sha256, artifact.driver, artifact.accessPurpose, artifact.relation ?? null, artifact.expiresAt, artifact.createdAt,
          artifact.jobId, artifact.capabilityHash, artifact.attemptNo, artifact.createdAt, artifact.executionLeaseOwnerHash, artifact.executionLeaseTokenHash, artifact.executionLeaseRevision, artifact.createdAt,
        ))
        statements.push(this.statement(
          `INSERT INTO conversion_cleanup_obligations (id, job_id, artifact_id, target_kind, reason, due_at, created_at) VALUES (?, ?, ?, 'artifact', ?, ?, ?)`,
          artifact.cleanupId, artifact.jobId, artifact.id, artifact.cleanupReason, artifact.cleanupDueAt, artifact.createdAt,
        ))
      }
      const results = await this.db.batch(statements)
      if (results.filter((_, index) => index % 2 === 0).some((result) => (result as D1Result).meta.changes !== 1)) throw new Error('PF205_ARTIFACT_FENCE')
    } catch {
      throw new RepositoryConflict('PF202_TRANSITION_CONFLICT')
    }
  }

  async removeFinalizationArtifactsWithCleanup(input: { jobId: string; capabilityHash: string; attemptNo: number; artifacts: readonly { id: string; cleanupId: string; objectKey: string; role: 'output' | 'manifest' | 'receipt' }[] }): Promise<boolean> {
    assertId(input.jobId); assertHash(input.capabilityHash)
    if (!Number.isSafeInteger(input.attemptNo) || input.attemptNo < 1 || input.artifacts.length !== 3) throw new RepositoryConflict('PF202_INVALID_INPUT')
    for (const artifact of input.artifacts) { assertId(artifact.id); assertId(artifact.cleanupId); if (!artifact.objectKey.startsWith(`${input.jobId}/${artifact.role === 'output' ? 'output' : 'receipt'}/`)) throw new RepositoryConflict('PF202_INVALID_INPUT') }
    try {
      const statements: Statement[] = []
      for (const artifact of input.artifacts) {
        statements.push(this.statement(`DELETE FROM conversion_cleanup_claims WHERE obligation_id = ? AND EXISTS (
          SELECT 1 FROM conversion_jobs WHERE id = ? AND capability_hash = ? AND current_attempt = ? AND state = 'VALIDATING'
        )`, artifact.cleanupId, input.jobId, input.capabilityHash, input.attemptNo))
        statements.push(this.statement(`DELETE FROM conversion_cleanup_obligations WHERE id = ? AND job_id = ? AND artifact_id = ? AND EXISTS (
          SELECT 1 FROM conversion_jobs WHERE id = ? AND capability_hash = ? AND current_attempt = ? AND state = 'VALIDATING'
        )`, artifact.cleanupId, input.jobId, artifact.id, input.jobId, input.capabilityHash, input.attemptNo))
        statements.push(this.statement(`DELETE FROM conversion_artifacts WHERE id = ? AND job_id = ? AND attempt_no = ? AND role = ? AND object_key = ?
          AND EXISTS (SELECT 1 FROM conversion_jobs WHERE id = ? AND capability_hash = ? AND current_attempt = ? AND state = 'VALIDATING')`, artifact.id, input.jobId, input.attemptNo, artifact.role, artifact.objectKey, input.jobId, input.capabilityHash, input.attemptNo))
      }
      const results = await this.db.batch(statements)
      return results.some((result) => (result as D1Result).meta.changes > 0)
    } catch { throw new RepositoryConflict('PF202_TRANSITION_CONFLICT') }
  }

  async hasExactFinalizationArtifacts(input: FinalizationArtifacts): Promise<boolean> {
    const artifacts = [input.output, input.manifest, input.receipt]
    const row = await this.statement(
      `SELECT COUNT(*) AS count FROM conversion_artifacts a JOIN conversion_cleanup_obligations o ON o.artifact_id = a.id AND o.job_id = a.job_id
       WHERE a.job_id = ? AND a.attempt_no = ? AND (a.id = ? AND a.role = 'output' AND a.object_key = ? AND a.sha256 = ? AND o.id = ?)
          OR (a.job_id = ? AND a.attempt_no = ? AND a.id = ? AND a.role = 'manifest' AND a.object_key = ? AND a.sha256 = ? AND o.id = ?)
          OR (a.job_id = ? AND a.attempt_no = ? AND a.id = ? AND a.role = 'receipt' AND a.object_key = ? AND a.sha256 = ? AND o.id = ?)`,
      artifacts[0].jobId, artifacts[0].attemptNo, artifacts[0].id, artifacts[0].objectKey, artifacts[0].sha256, artifacts[0].cleanupId,
      artifacts[1].jobId, artifacts[1].attemptNo, artifacts[1].id, artifacts[1].objectKey, artifacts[1].sha256, artifacts[1].cleanupId,
      artifacts[2].jobId, artifacts[2].attemptNo, artifacts[2].id, artifacts[2].objectKey, artifacts[2].sha256, artifacts[2].cleanupId,
    ).first<{ count: number }>()
    return row?.count === 3
  }

  /** Removes only the workflow's exact output artifact and its linked cleanup records. */
  async removeOutputArtifactWithCleanup(input: RemoveOutputArtifactWithCleanup): Promise<boolean> {
    assertId(input.id); assertId(input.jobId); assertId(input.cleanupId); assertHash(input.capabilityHash)
    const outputPrefix = `${input.jobId}/output/attempt-${input.attemptNo}.`
    const extension = input.objectKey.slice(outputPrefix.length)
    if (!Number.isSafeInteger(input.attemptNo) || input.attemptNo < 1 || !input.objectKey.startsWith(outputPrefix) || !['geojson', 'gpkg', 'zip'].includes(extension)) {
      throw new RepositoryConflict('PF202_INVALID_INPUT')
    }
    const persisted = await this.statement(
      `SELECT a.id AS artifactId, o.id AS cleanupId
       FROM conversion_artifacts a
       JOIN conversion_jobs j ON j.id = a.job_id
       LEFT JOIN conversion_cleanup_obligations o ON o.artifact_id = a.id AND o.job_id = a.job_id
       WHERE a.id = ? AND a.job_id = ? AND j.capability_hash = ? AND a.attempt_no = ?
         AND a.role = 'output' AND a.object_key = ?
       LIMIT 1`,
      input.id, input.jobId, input.capabilityHash, input.attemptNo, input.objectKey,
    ).first<{ artifactId: string; cleanupId: string | null }>()
    if (!persisted) return false
    if (persisted.cleanupId !== null && persisted.cleanupId !== input.cleanupId) {
      throw new RepositoryConflict('PF202_OWNERSHIP_DENIED')
    }
    try {
      const statements: Statement[] = []
      if (persisted.cleanupId !== null) {
        statements.push(
          this.statement('DELETE FROM conversion_cleanup_claims WHERE obligation_id = ?', input.cleanupId),
          this.statement('DELETE FROM conversion_cleanup_obligations WHERE id = ? AND job_id = ? AND artifact_id = ?', input.cleanupId, input.jobId, input.id),
        )
      }
      statements.push(this.statement(
        `DELETE FROM conversion_artifacts
         WHERE id = ? AND job_id = ? AND attempt_no = ? AND role = 'output' AND object_key = ?`,
        input.id, input.jobId, input.attemptNo, input.objectKey,
      ))
      await this.db.batch(statements)
    } catch {
      throw new RepositoryConflict('PF202_TRANSITION_CONFLICT')
    }
    return true
  }

  async claimNextCleanup(ownerHash: string, claimTokenHash: string, now: string, leaseExpiresAt: string): Promise<CleanupClaim | null> {
    assertHash(ownerHash); assertHash(claimTokenHash)
    assertTimestamp(now); assertTimestamp(leaseExpiresAt); assertAfter(leaseExpiresAt, now)
    const replay = await this.statement(
      `SELECT id, claim_revision, job_id, artifact_id, due_at FROM conversion_cleanup_obligations
       WHERE claim_token_hash = ? AND claim_owner_hash = ? AND state = 'CLAIMED' AND claim_expires_at > ?`,
      claimTokenHash, ownerHash, now,
    ).first<CleanupClaim>()
    if (replay) return replay
    try {
      await this.db.batch([
        this.statement(
          `UPDATE conversion_cleanup_obligations
           SET state = 'CLAIMED', claim_revision = claim_revision + 1, claim_owner_hash = ?, claim_token_hash = ?, claim_expires_at = ?
           WHERE id = (
             SELECT id FROM conversion_cleanup_obligations
             WHERE due_at <= ? AND (state = 'PENDING' OR (state = 'CLAIMED' AND claim_expires_at <= ?))
             ORDER BY due_at, id LIMIT 1
           )`, ownerHash, claimTokenHash, leaseExpiresAt, now, now,
        ),
        this.statement(
          `INSERT INTO conversion_cleanup_claims (obligation_id, claim_revision, claim_owner_hash, claim_token_hash, claimed_at, lease_expires_at)
           SELECT id, claim_revision, claim_owner_hash, claim_token_hash, ?, claim_expires_at
           FROM conversion_cleanup_obligations WHERE claim_token_hash = ?`, now, claimTokenHash,
        ),
      ])
    } catch {
      const racedReplay = await this.statement(
        `SELECT id, claim_revision, job_id, artifact_id, due_at FROM conversion_cleanup_obligations
         WHERE claim_token_hash = ? AND claim_owner_hash = ? AND state = 'CLAIMED' AND claim_expires_at > ?`,
        claimTokenHash, ownerHash, now,
      ).first<CleanupClaim>()
      if (racedReplay) return racedReplay
      throw new RepositoryConflict('PF202_TRANSITION_CONFLICT')
    }
    return this.statement(
      `SELECT id, claim_revision, job_id, artifact_id, due_at FROM conversion_cleanup_obligations
       WHERE claim_token_hash = ? AND claim_owner_hash = ? AND state = 'CLAIMED' AND claim_expires_at > ?`,
      claimTokenHash, ownerHash, now,
    ).first<CleanupClaim>()
  }

  async completeCleanup(id: string, ownerHash: string, claimTokenHash: string, claimRevision: number, completedAt: string): Promise<boolean> {
    assertId(id); assertHash(ownerHash); assertHash(claimTokenHash); assertTimestamp(completedAt)
    const result = await this.statement(
      `UPDATE conversion_cleanup_obligations SET state = 'COMPLETED', completed_at = ?
       WHERE id = ? AND state = 'CLAIMED' AND claim_owner_hash = ? AND claim_token_hash = ?
         AND claim_revision = ? AND claim_expires_at > ?`,
      completedAt, id, ownerHash, claimTokenHash, claimRevision, completedAt,
    ).run()
    return result.meta.changes === 1
  }

  async loadCleanupTarget(claim: CleanupClaim): Promise<CleanupTarget | null> {
    assertId(claim.id); assertId(claim.job_id)
    return this.statement(
      `SELECT o.id, o.claim_revision, o.job_id, o.artifact_id, o.due_at, a.object_key
       FROM conversion_cleanup_obligations o LEFT JOIN conversion_artifacts a ON a.id = o.artifact_id AND a.job_id = o.job_id
       WHERE o.id = ? AND o.job_id = ? AND o.claim_revision = ? AND o.state = 'CLAIMED'`,
      claim.id, claim.job_id, claim.claim_revision,
    ).first<CleanupTarget>()
  }

  async listActiveArtifactKeysForJob(jobId: string): Promise<string[]> {
    assertId(jobId)
    const rows = await this.statement(`SELECT a.object_key AS objectKey FROM conversion_artifacts a
      JOIN conversion_cleanup_obligations o ON o.job_id = a.job_id AND o.artifact_id = a.id
      WHERE a.job_id = ? AND o.state != 'COMPLETED'`, jobId).all<{ objectKey: string }>()
    return rows.results.map((row) => row.objectKey)
  }
}
