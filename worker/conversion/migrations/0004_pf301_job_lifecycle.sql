-- PF-301 durable retry and truthful failure projection. Canonical plans are
-- metadata only and become immutable once the first attempt is queued.
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS conversion_execution_plans (
  job_id TEXT PRIMARY KEY NOT NULL REFERENCES conversion_jobs(id) ON DELETE RESTRICT,
  canonical_plan_json TEXT NOT NULL CHECK (json_valid(canonical_plan_json)),
  plan_hash TEXT NOT NULL CHECK (length(plan_hash) = 64 AND plan_hash NOT GLOB '*[^0-9a-f]*'),
  accepted_revision INTEGER NOT NULL CHECK (accepted_revision > 0),
  created_at TEXT NOT NULL CHECK (created_at = strftime('%Y-%m-%dT%H:%M:%fZ', created_at))
);

CREATE TRIGGER IF NOT EXISTS conversion_execution_plans_immutable
BEFORE UPDATE ON conversion_execution_plans
FOR EACH ROW
BEGIN
  SELECT RAISE(ABORT, 'PF301_CANONICAL_PLAN_IMMUTABLE');
END;

CREATE TABLE IF NOT EXISTS conversion_attempt_failures (
  job_id TEXT NOT NULL,
  attempt_no INTEGER NOT NULL CHECK (attempt_no >= 1),
  code TEXT NOT NULL CHECK (length(code) BETWEEN 3 AND 64 AND code NOT GLOB '*[^A-Z0-9_]*'),
  stage TEXT NOT NULL CHECK (stage IN ('create', 'upload', 'inspect', 'confirm', 'queue', 'execute', 'validate', 'finalize', 'download', 'cleanup')),
  retryable INTEGER NOT NULL CHECK (retryable IN (0, 1)),
  user_action TEXT NOT NULL CHECK (user_action IN ('retry', 'correct_input', 'confirm_crs', 'choose_supported_operation', 'contact_support', 'none')),
  correlation_id TEXT NOT NULL CHECK (length(correlation_id) = 36 AND correlation_id = lower(correlation_id)),
  created_at TEXT NOT NULL CHECK (created_at = strftime('%Y-%m-%dT%H:%M:%fZ', created_at)),
  PRIMARY KEY (job_id, attempt_no),
  FOREIGN KEY (job_id, attempt_no) REFERENCES conversion_job_attempts(job_id, attempt_no) ON DELETE RESTRICT
);

CREATE TRIGGER IF NOT EXISTS conversion_attempt_failures_failed_attempt_only
BEFORE INSERT ON conversion_attempt_failures
FOR EACH ROW
WHEN NOT EXISTS (
  SELECT 1 FROM conversion_job_attempts a WHERE a.job_id = NEW.job_id
    AND a.attempt_no = NEW.attempt_no AND a.state = 'FAILED'
)
BEGIN
  SELECT RAISE(ABORT, 'PF301_FAILURE_EVIDENCE_REQUIRES_FAILED_ATTEMPT');
END;
