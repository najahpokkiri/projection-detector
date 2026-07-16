-- PF-202 additive, forward-fix-only conversion job state repository.
-- This migration stores metadata and opaque hashes only: never raw file bytes,
-- filenames, capabilities, signed URLs, or user-identifying data.
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS conversion_jobs (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(id) = 36 AND id = lower(id) AND substr(id, 9, 1) = '-' AND substr(id, 14, 1) = '-' AND substr(id, 19, 1) = '-' AND substr(id, 24, 1) = '-' AND replace(id, '-', '') NOT GLOB '*[^0-9a-f]*'),
  capability_hash TEXT CHECK (capability_hash IS NULL OR (length(capability_hash) = 64 AND capability_hash NOT GLOB '*[^0-9a-f]*')),
  idempotency_hash TEXT NOT NULL CHECK (length(idempotency_hash) = 64 AND idempotency_hash NOT GLOB '*[^0-9a-f]*'),
  request_hash TEXT NOT NULL CHECK (length(request_hash) = 64 AND request_hash NOT GLOB '*[^0-9a-f]*'),
  state TEXT NOT NULL CHECK (state IN ('CREATED', 'UPLOADING', 'READY', 'INSPECTING', 'NEEDS_CONFIRMATION', 'QUEUED', 'RUNNING', 'VALIDATING', 'SUCCEEDED', 'CANCELLING', 'CANCELLED', 'FAILED', 'EXPIRED')),
  previous_state TEXT CHECK (previous_state IS NULL OR previous_state IN ('CREATED', 'UPLOADING', 'READY', 'INSPECTING', 'NEEDS_CONFIRMATION', 'QUEUED', 'RUNNING', 'VALIDATING', 'SUCCEEDED', 'CANCELLING', 'CANCELLED', 'FAILED')),
  revision INTEGER NOT NULL DEFAULT 0 CHECK (revision >= 0),
  current_attempt INTEGER NOT NULL DEFAULT 1 CHECK (current_attempt >= 1),
  operation_summary_json TEXT NOT NULL CHECK (json_valid(operation_summary_json) AND json_type(operation_summary_json) = 'array' AND json_array_length(operation_summary_json) > 0),
  created_at TEXT NOT NULL CHECK (created_at = strftime('%Y-%m-%dT%H:%M:%fZ', created_at)),
  updated_at TEXT NOT NULL CHECK (updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', updated_at)),
  expires_at TEXT NOT NULL CHECK (expires_at = strftime('%Y-%m-%dT%H:%M:%fZ', expires_at)),
  terminal_at TEXT CHECK (terminal_at IS NULL OR terminal_at = strftime('%Y-%m-%dT%H:%M:%fZ', terminal_at)),
  CHECK (created_at <= updated_at),
  CHECK (expires_at >= created_at),
  CHECK ((state = 'EXPIRED' AND capability_hash IS NULL) OR (state != 'EXPIRED' AND capability_hash IS NOT NULL)),
  UNIQUE (capability_hash, idempotency_hash)
);

CREATE INDEX IF NOT EXISTS conversion_jobs_capability_state_updated_idx
  ON conversion_jobs (capability_hash, state, updated_at DESC);
CREATE INDEX IF NOT EXISTS conversion_jobs_expiry_idx
  ON conversion_jobs (expires_at);

CREATE TABLE IF NOT EXISTS conversion_job_attempts (
  job_id TEXT NOT NULL,
  attempt_no INTEGER NOT NULL CHECK (attempt_no >= 1),
  state TEXT NOT NULL CHECK (state IN ('CREATED', 'UPLOADING', 'READY', 'INSPECTING', 'NEEDS_CONFIRMATION', 'QUEUED', 'RUNNING', 'VALIDATING', 'SUCCEEDED', 'CANCELLING', 'CANCELLED', 'FAILED', 'EXPIRED')),
  correlation_id TEXT NOT NULL CHECK (length(correlation_id) = 36 AND correlation_id = lower(correlation_id) AND substr(correlation_id, 9, 1) = '-' AND substr(correlation_id, 14, 1) = '-' AND substr(correlation_id, 19, 1) = '-' AND substr(correlation_id, 24, 1) = '-' AND replace(correlation_id, '-', '') NOT GLOB '*[^0-9a-f]*'),
  lease_owner_hash TEXT CHECK (lease_owner_hash IS NULL OR (length(lease_owner_hash) = 64 AND lease_owner_hash NOT GLOB '*[^0-9a-f]*')),
  lease_token_hash TEXT CHECK (lease_token_hash IS NULL OR (length(lease_token_hash) = 64 AND lease_token_hash NOT GLOB '*[^0-9a-f]*')),
  lease_revision INTEGER NOT NULL DEFAULT 0 CHECK (lease_revision >= 0),
  lease_expires_at TEXT CHECK (lease_expires_at IS NULL OR lease_expires_at = strftime('%Y-%m-%dT%H:%M:%fZ', lease_expires_at)),
  created_at TEXT NOT NULL CHECK (created_at = strftime('%Y-%m-%dT%H:%M:%fZ', created_at)),
  started_at TEXT CHECK (started_at IS NULL OR started_at = strftime('%Y-%m-%dT%H:%M:%fZ', started_at)),
  finished_at TEXT CHECK (finished_at IS NULL OR finished_at = strftime('%Y-%m-%dT%H:%M:%fZ', finished_at)),
  PRIMARY KEY (job_id, attempt_no),
  FOREIGN KEY (job_id) REFERENCES conversion_jobs(id) ON DELETE RESTRICT,
  CHECK ((lease_owner_hash IS NULL AND lease_token_hash IS NULL AND lease_expires_at IS NULL) OR (lease_owner_hash IS NOT NULL AND lease_token_hash IS NOT NULL AND lease_expires_at IS NOT NULL)),
  CHECK (finished_at IS NULL OR started_at IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS conversion_job_attempts_lease_idx
  ON conversion_job_attempts (state, lease_expires_at);

CREATE TABLE IF NOT EXISTS conversion_artifacts (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(id) = 36 AND id = lower(id) AND substr(id, 9, 1) = '-' AND substr(id, 14, 1) = '-' AND substr(id, 19, 1) = '-' AND substr(id, 24, 1) = '-' AND replace(id, '-', '') NOT GLOB '*[^0-9a-f]*'),
  job_id TEXT NOT NULL,
  attempt_no INTEGER NOT NULL CHECK (attempt_no >= 1),
  role TEXT NOT NULL CHECK (role IN ('input', 'output', 'receipt', 'manifest', 'preview', 'sidecar')),
  object_key TEXT NOT NULL CHECK (length(object_key) BETWEEN 3 AND 512 AND object_key NOT LIKE '%..%' AND object_key NOT LIKE '/%'),
  mime_type TEXT NOT NULL CHECK (length(mime_type) BETWEEN 1 AND 127),
  byte_count INTEGER NOT NULL CHECK (byte_count >= 0),
  sha256 TEXT NOT NULL CHECK (length(sha256) = 64 AND sha256 NOT GLOB '*[^0-9a-f]*'),
  driver TEXT NOT NULL CHECK (length(driver) BETWEEN 1 AND 64),
  access_purpose TEXT NOT NULL CHECK (access_purpose IN ('upload', 'download', 'internal_processing', 'evidence')),
  relation TEXT CHECK (relation IS NULL OR length(relation) <= 128),
  expires_at TEXT NOT NULL CHECK (expires_at = strftime('%Y-%m-%dT%H:%M:%fZ', expires_at)),
  created_at TEXT NOT NULL CHECK (created_at = strftime('%Y-%m-%dT%H:%M:%fZ', created_at)),
  CHECK (substr(object_key, 1, length(job_id) + 1) = job_id || '/'),
  CHECK (
    (role = 'input' AND substr(object_key, 1, length(job_id) + 7) = job_id || '/input/' AND length(object_key) >= length(job_id) + 9) OR
    (role = 'output' AND substr(object_key, 1, length(job_id) + 8) = job_id || '/output/' AND length(object_key) >= length(job_id) + 10) OR
    (role IN ('receipt', 'manifest') AND substr(object_key, 1, length(job_id) + 9) = job_id || '/receipt/' AND length(object_key) >= length(job_id) + 11) OR
    (role IN ('preview', 'sidecar') AND substr(object_key, 1, length(job_id) + 9) = job_id || '/preview/' AND length(object_key) >= length(job_id) + 11)
  ),
  FOREIGN KEY (job_id, attempt_no) REFERENCES conversion_job_attempts(job_id, attempt_no) ON DELETE RESTRICT,
  UNIQUE (job_id, object_key),
  UNIQUE (id, job_id),
  UNIQUE (job_id, attempt_no, role, sha256)
);

CREATE INDEX IF NOT EXISTS conversion_artifacts_job_role_idx
  ON conversion_artifacts (job_id, role, expires_at);

CREATE TABLE IF NOT EXISTS conversion_cleanup_obligations (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(id) = 36 AND id = lower(id) AND substr(id, 9, 1) = '-' AND substr(id, 14, 1) = '-' AND substr(id, 19, 1) = '-' AND substr(id, 24, 1) = '-' AND replace(id, '-', '') NOT GLOB '*[^0-9a-f]*'),
  job_id TEXT NOT NULL,
  artifact_id TEXT,
  target_kind TEXT NOT NULL CHECK (target_kind IN ('job', 'artifact')),
  reason TEXT NOT NULL CHECK (reason IN ('success_retention', 'failure_retention', 'abandoned_retention', 'expiry', 'orphan_reconciliation')),
  due_at TEXT NOT NULL CHECK (due_at = strftime('%Y-%m-%dT%H:%M:%fZ', due_at)),
  state TEXT NOT NULL DEFAULT 'PENDING' CHECK (state IN ('PENDING', 'CLAIMED', 'COMPLETED')),
  claim_revision INTEGER NOT NULL DEFAULT 0 CHECK (claim_revision >= 0),
  claim_owner_hash TEXT CHECK (claim_owner_hash IS NULL OR (length(claim_owner_hash) = 64 AND claim_owner_hash NOT GLOB '*[^0-9a-f]*')),
  claim_token_hash TEXT CHECK (claim_token_hash IS NULL OR (length(claim_token_hash) = 64 AND claim_token_hash NOT GLOB '*[^0-9a-f]*')),
  claim_expires_at TEXT CHECK (claim_expires_at IS NULL OR claim_expires_at = strftime('%Y-%m-%dT%H:%M:%fZ', claim_expires_at)),
  completed_at TEXT CHECK (completed_at IS NULL OR completed_at = strftime('%Y-%m-%dT%H:%M:%fZ', completed_at)),
  created_at TEXT NOT NULL CHECK (created_at = strftime('%Y-%m-%dT%H:%M:%fZ', created_at)),
  FOREIGN KEY (job_id) REFERENCES conversion_jobs(id) ON DELETE RESTRICT,
  FOREIGN KEY (artifact_id, job_id) REFERENCES conversion_artifacts(id, job_id) ON DELETE RESTRICT,
  CHECK ((target_kind = 'job' AND artifact_id IS NULL) OR (target_kind = 'artifact' AND artifact_id IS NOT NULL)),
  CHECK ((claim_owner_hash IS NULL AND claim_token_hash IS NULL AND claim_expires_at IS NULL) OR (claim_owner_hash IS NOT NULL AND claim_token_hash IS NOT NULL AND claim_expires_at IS NOT NULL)),
  UNIQUE (artifact_id)
);

CREATE INDEX IF NOT EXISTS conversion_cleanup_claimable_idx
  ON conversion_cleanup_obligations (state, due_at, claim_expires_at);
CREATE INDEX IF NOT EXISTS conversion_cleanup_job_idx
  ON conversion_cleanup_obligations (job_id, state);
CREATE UNIQUE INDEX IF NOT EXISTS conversion_cleanup_active_token_idx
  ON conversion_cleanup_obligations (claim_token_hash) WHERE claim_token_hash IS NOT NULL;

CREATE TABLE IF NOT EXISTS conversion_cleanup_claims (
  obligation_id TEXT NOT NULL,
  claim_revision INTEGER NOT NULL CHECK (claim_revision > 0),
  claim_owner_hash TEXT NOT NULL CHECK (length(claim_owner_hash) = 64 AND claim_owner_hash NOT GLOB '*[^0-9a-f]*'),
  claim_token_hash TEXT NOT NULL UNIQUE CHECK (length(claim_token_hash) = 64 AND claim_token_hash NOT GLOB '*[^0-9a-f]*'),
  claimed_at TEXT NOT NULL CHECK (claimed_at = strftime('%Y-%m-%dT%H:%M:%fZ', claimed_at)),
  lease_expires_at TEXT NOT NULL CHECK (lease_expires_at = strftime('%Y-%m-%dT%H:%M:%fZ', lease_expires_at)),
  completed_at TEXT CHECK (completed_at IS NULL OR completed_at = strftime('%Y-%m-%dT%H:%M:%fZ', completed_at)),
  PRIMARY KEY (obligation_id, claim_revision),
  FOREIGN KEY (obligation_id) REFERENCES conversion_cleanup_obligations(id) ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS conversion_cleanup_claims_owner_idx
  ON conversion_cleanup_claims (claim_owner_hash, lease_expires_at);

CREATE TABLE IF NOT EXISTS conversion_job_transitions (
  id TEXT NOT NULL UNIQUE CHECK (length(id) = 36 AND id = lower(id) AND substr(id, 9, 1) = '-' AND substr(id, 14, 1) = '-' AND substr(id, 19, 1) = '-' AND substr(id, 24, 1) = '-' AND replace(id, '-', '') NOT GLOB '*[^0-9a-f]*'),
  job_id TEXT NOT NULL,
  attempt_no INTEGER NOT NULL CHECK (attempt_no >= 1),
  revision INTEGER NOT NULL CHECK (revision > 0),
  from_state TEXT NOT NULL CHECK (from_state IN ('CREATED', 'UPLOADING', 'READY', 'INSPECTING', 'NEEDS_CONFIRMATION', 'QUEUED', 'RUNNING', 'VALIDATING', 'SUCCEEDED', 'CANCELLING', 'CANCELLED', 'FAILED', 'EXPIRED')),
  to_state TEXT NOT NULL CHECK (to_state IN ('CREATED', 'UPLOADING', 'READY', 'INSPECTING', 'NEEDS_CONFIRMATION', 'QUEUED', 'RUNNING', 'VALIDATING', 'SUCCEEDED', 'CANCELLING', 'CANCELLED', 'FAILED', 'EXPIRED')),
  transition_key_hash TEXT NOT NULL CHECK (length(transition_key_hash) = 64 AND transition_key_hash NOT GLOB '*[^0-9a-f]*'),
  request_hash TEXT NOT NULL CHECK (length(request_hash) = 64 AND request_hash NOT GLOB '*[^0-9a-f]*'),
  actor_kind TEXT NOT NULL CHECK (actor_kind IN ('api', 'workflow', 'cleanup', 'system')),
  execution_lease_owner_hash TEXT CHECK (execution_lease_owner_hash IS NULL OR (length(execution_lease_owner_hash) = 64 AND execution_lease_owner_hash NOT GLOB '*[^0-9a-f]*')),
  execution_lease_token_hash TEXT CHECK (execution_lease_token_hash IS NULL OR (length(execution_lease_token_hash) = 64 AND execution_lease_token_hash NOT GLOB '*[^0-9a-f]*')),
  execution_lease_revision INTEGER CHECK (execution_lease_revision IS NULL OR execution_lease_revision > 0),
  occurred_at TEXT NOT NULL CHECK (occurred_at = strftime('%Y-%m-%dT%H:%M:%fZ', occurred_at)),
  PRIMARY KEY (job_id, revision),
  FOREIGN KEY (job_id, attempt_no) REFERENCES conversion_job_attempts(job_id, attempt_no) ON DELETE RESTRICT,
  CHECK (
    ((from_state = 'QUEUED' AND to_state = 'RUNNING') OR
     (from_state = 'RUNNING' AND to_state IN ('VALIDATING', 'FAILED')) OR
     (from_state = 'VALIDATING' AND to_state IN ('SUCCEEDED', 'FAILED')))
    AND actor_kind = 'workflow'
    AND execution_lease_owner_hash IS NOT NULL AND execution_lease_token_hash IS NOT NULL AND execution_lease_revision IS NOT NULL
    OR
    NOT ((from_state = 'QUEUED' AND to_state = 'RUNNING') OR
         (from_state = 'RUNNING' AND to_state IN ('VALIDATING', 'FAILED')) OR
         (from_state = 'VALIDATING' AND to_state IN ('SUCCEEDED', 'FAILED')))
    AND actor_kind != 'workflow'
    AND execution_lease_owner_hash IS NULL AND execution_lease_token_hash IS NULL AND execution_lease_revision IS NULL
  ),
  UNIQUE (job_id, transition_key_hash)
);

CREATE INDEX IF NOT EXISTS conversion_job_transitions_attempt_idx
  ON conversion_job_transitions (job_id, attempt_no, occurred_at);

CREATE TRIGGER IF NOT EXISTS conversion_jobs_operations_guard
BEFORE INSERT ON conversion_jobs
FOR EACH ROW
BEGIN
  SELECT CASE WHEN EXISTS (
    SELECT 1 FROM json_each(NEW.operation_summary_json)
    WHERE type != 'text' OR value NOT IN ('assign_crs', 'repair', 'reproject', 'convert', 'package', 'compress_lossless', 'reduce_lossy')
  ) THEN RAISE(ABORT, 'PF202_INVALID_OPERATION_SUMMARY') END;
END;

CREATE TRIGGER IF NOT EXISTS conversion_jobs_identity_immutable
BEFORE UPDATE OF idempotency_hash, request_hash, operation_summary_json, created_at ON conversion_jobs
FOR EACH ROW
BEGIN
  SELECT RAISE(ABORT, 'PF202_JOB_IDENTITY_IMMUTABLE');
END;

CREATE TRIGGER IF NOT EXISTS conversion_jobs_capability_redaction_guard
BEFORE UPDATE OF capability_hash ON conversion_jobs
FOR EACH ROW
BEGIN
  SELECT CASE WHEN NOT (
    NEW.capability_hash IS OLD.capability_hash OR (
      OLD.capability_hash IS NOT NULL AND NEW.capability_hash IS NULL
      AND NEW.state = 'EXPIRED' AND NEW.updated_at >= OLD.expires_at
    )
  ) THEN RAISE(ABORT, 'PF202_CAPABILITY_REDACTION_ONLY_AFTER_EXPIRY') END;
END;

CREATE TRIGGER IF NOT EXISTS conversion_jobs_monotonic_revision
BEFORE UPDATE OF revision, state, previous_state, updated_at, terminal_at ON conversion_jobs
FOR EACH ROW
BEGIN
  SELECT CASE WHEN OLD.state = 'EXPIRED'
    THEN RAISE(ABORT, 'PF202_TERMINAL_JOB_IMMUTABLE') END;
  SELECT CASE WHEN NEW.revision != OLD.revision + 1
    THEN RAISE(ABORT, 'PF202_REVISION_NOT_MONOTONIC') END;
  SELECT CASE WHEN NEW.updated_at < OLD.updated_at
    THEN RAISE(ABORT, 'PF202_UPDATED_AT_REGRESSED') END;
  SELECT CASE WHEN NEW.previous_state IS NOT OLD.state
    THEN RAISE(ABORT, 'PF202_PREVIOUS_STATE_MISMATCH') END;
  SELECT CASE WHEN NEW.state = 'EXPIRED' AND NEW.updated_at < OLD.expires_at
    THEN RAISE(ABORT, 'PF202_EXPIRY_BEFORE_RETENTION') END;
  SELECT CASE WHEN NEW.state = 'EXPIRED' AND NEW.capability_hash IS NOT NULL
    THEN RAISE(ABORT, 'PF202_EXPIRY_REQUIRES_CAPABILITY_ERASURE') END;
  SELECT CASE WHEN NOT (
    (OLD.state = 'CREATED' AND NEW.state IN ('UPLOADING', 'CANCELLING')) OR
    (OLD.state = 'UPLOADING' AND NEW.state IN ('READY', 'CANCELLING')) OR
    (OLD.state = 'READY' AND NEW.state IN ('INSPECTING', 'FAILED', 'CANCELLING')) OR
    (OLD.state = 'INSPECTING' AND NEW.state IN ('NEEDS_CONFIRMATION', 'FAILED', 'CANCELLING')) OR
    (OLD.state = 'NEEDS_CONFIRMATION' AND NEW.state IN ('QUEUED', 'CANCELLING')) OR
    (OLD.state = 'QUEUED' AND NEW.state IN ('RUNNING', 'FAILED', 'CANCELLING')) OR
    (OLD.state = 'RUNNING' AND NEW.state IN ('VALIDATING', 'FAILED', 'CANCELLING')) OR
    (OLD.state = 'VALIDATING' AND NEW.state IN ('SUCCEEDED', 'FAILED', 'CANCELLING')) OR
    (OLD.state = 'CANCELLING' AND NEW.state = 'CANCELLED') OR
    (OLD.state IN ('SUCCEEDED', 'CANCELLED', 'FAILED') AND NEW.state = 'EXPIRED') OR
    (OLD.state = 'FAILED' AND NEW.state = 'QUEUED' AND NEW.current_attempt = OLD.current_attempt + 1)
  ) THEN RAISE(ABORT, 'PF202_DISALLOWED_STATE_UPDATE') END;
  SELECT CASE WHEN NEW.state = 'SUCCEEDED' AND NOT EXISTS (
    SELECT 1 FROM conversion_artifacts WHERE job_id = NEW.id
      AND attempt_no = NEW.current_attempt AND role = 'output'
  ) THEN RAISE(ABORT, 'PF202_SUCCESS_REQUIRES_OUTPUT_ARTIFACT') END;
  SELECT CASE WHEN NEW.state = 'SUCCEEDED' AND EXISTS (
    SELECT 1 FROM conversion_artifacts a WHERE a.job_id = NEW.id
      AND a.attempt_no = NEW.current_attempt AND NOT EXISTS (
      SELECT 1 FROM conversion_cleanup_obligations o WHERE o.artifact_id = a.id AND o.job_id = a.job_id
    )
  ) THEN RAISE(ABORT, 'PF202_SUCCESS_REQUIRES_ARTIFACT_CLEANUP') END;
END;

CREATE TRIGGER IF NOT EXISTS conversion_job_transitions_guard
BEFORE INSERT ON conversion_job_transitions
FOR EACH ROW
BEGIN
  SELECT CASE WHEN NEW.from_state = NEW.to_state THEN RAISE(ABORT, 'PF202_NOOP_TRANSITION') END;
  SELECT CASE WHEN NOT EXISTS (
    SELECT 1 FROM conversion_jobs j WHERE j.id = NEW.job_id AND j.state = NEW.to_state
      AND j.previous_state = NEW.from_state AND j.revision = NEW.revision AND j.current_attempt = NEW.attempt_no
  ) THEN RAISE(ABORT, 'PF202_TRANSITION_CAS_MISMATCH') END;
  SELECT CASE WHEN NOT (
    (NEW.from_state = 'CREATED' AND NEW.to_state IN ('UPLOADING', 'CANCELLING')) OR
    (NEW.from_state = 'UPLOADING' AND NEW.to_state IN ('READY', 'CANCELLING')) OR
    (NEW.from_state = 'READY' AND NEW.to_state IN ('INSPECTING', 'FAILED', 'CANCELLING')) OR
    (NEW.from_state = 'INSPECTING' AND NEW.to_state IN ('NEEDS_CONFIRMATION', 'FAILED', 'CANCELLING')) OR
    (NEW.from_state = 'NEEDS_CONFIRMATION' AND NEW.to_state IN ('QUEUED', 'CANCELLING')) OR
    (NEW.from_state = 'QUEUED' AND NEW.to_state IN ('RUNNING', 'FAILED', 'CANCELLING')) OR
    (NEW.from_state = 'RUNNING' AND NEW.to_state IN ('VALIDATING', 'FAILED', 'CANCELLING')) OR
    (NEW.from_state = 'VALIDATING' AND NEW.to_state IN ('SUCCEEDED', 'FAILED', 'CANCELLING')) OR
    (NEW.from_state = 'CANCELLING' AND NEW.to_state = 'CANCELLED') OR
    (NEW.from_state IN ('SUCCEEDED', 'CANCELLED', 'FAILED') AND NEW.to_state = 'EXPIRED') OR
    (NEW.from_state = 'FAILED' AND NEW.to_state = 'QUEUED')
  ) THEN RAISE(ABORT, 'PF202_DISALLOWED_TRANSITION') END;
  SELECT CASE WHEN NEW.actor_kind = 'workflow' AND NOT EXISTS (
    SELECT 1 FROM conversion_job_attempts a WHERE a.job_id = NEW.job_id AND a.attempt_no = NEW.attempt_no
      AND a.lease_owner_hash = NEW.execution_lease_owner_hash
      AND a.lease_token_hash = NEW.execution_lease_token_hash
      AND a.lease_revision = NEW.execution_lease_revision
      AND a.lease_expires_at > NEW.occurred_at
  ) THEN RAISE(ABORT, 'PF202_WORKFLOW_TRANSITION_REQUIRES_ACTIVE_LEASE') END;
END;

CREATE TRIGGER IF NOT EXISTS conversion_job_retry_attempt_guard
BEFORE UPDATE OF current_attempt ON conversion_jobs
FOR EACH ROW WHEN NEW.current_attempt != OLD.current_attempt
BEGIN
  SELECT CASE WHEN NOT (
    OLD.state = 'FAILED' AND NEW.state = 'QUEUED'
    AND NEW.current_attempt = OLD.current_attempt + 1
    AND EXISTS (
      SELECT 1 FROM conversion_job_attempts a WHERE a.job_id = NEW.id
        AND a.attempt_no = NEW.current_attempt AND a.state = 'QUEUED'
    )
  ) THEN RAISE(ABORT, 'PF202_RETRY_ATTEMPT_MISMATCH') END;
END;

CREATE TRIGGER IF NOT EXISTS conversion_attempt_state_sync
AFTER UPDATE OF state ON conversion_jobs
FOR EACH ROW WHEN NOT (
  NEW.state = 'EXPIRED' AND OLD.state IN ('SUCCEEDED', 'CANCELLED', 'FAILED')
)
BEGIN
  UPDATE conversion_job_attempts SET state = NEW.state
  WHERE job_id = NEW.id AND attempt_no = NEW.current_attempt;
END;

CREATE TRIGGER IF NOT EXISTS conversion_cleanup_completion_guard
BEFORE UPDATE OF state, completed_at ON conversion_cleanup_obligations
FOR EACH ROW WHEN NEW.state = 'COMPLETED'
BEGIN
  SELECT CASE WHEN OLD.state != 'CLAIMED' OR NEW.claim_owner_hash IS NULL
    OR NEW.completed_at IS NULL OR OLD.claim_expires_at <= NEW.completed_at
    OR NOT EXISTS (
      SELECT 1 FROM conversion_cleanup_claims c WHERE c.obligation_id = OLD.id
        AND c.claim_revision = OLD.claim_revision
        AND c.claim_owner_hash = OLD.claim_owner_hash
        AND c.claim_token_hash = OLD.claim_token_hash
        AND c.lease_expires_at = OLD.claim_expires_at
    )
    THEN RAISE(ABORT, 'PF202_CLEANUP_COMPLETION_REQUIRES_CLAIM') END;
END;

CREATE TRIGGER IF NOT EXISTS conversion_cleanup_claim_history_completion
AFTER UPDATE OF state, completed_at ON conversion_cleanup_obligations
FOR EACH ROW WHEN NEW.state = 'COMPLETED'
BEGIN
  UPDATE conversion_cleanup_claims SET completed_at = NEW.completed_at
  WHERE obligation_id = NEW.id AND claim_revision = NEW.claim_revision;
END;
