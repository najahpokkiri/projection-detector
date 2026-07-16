-- PF-102 POC-only D1 schema. This is deliberately separate from production feedback storage.
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS pf102_jobs (
  id TEXT PRIMARY KEY,
  -- Cleared by the 72-hour cleanup after the job reaches EXPIRED.
  owner_capability_hash TEXT,
  state TEXT NOT NULL CHECK (state IN ('UPLOADING', 'READY', 'SUCCEEDED', 'FAILED', 'EXPIRED')),
  expected_bytes INTEGER NOT NULL CHECK (expected_bytes > 0),
  expected_sha256 TEXT NOT NULL CHECK (length(expected_sha256) = 64),
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  cleanup_lease_at TEXT
);

CREATE TABLE IF NOT EXISTS pf102_artifacts (
  id TEXT PRIMARY KEY,
  job_id TEXT NOT NULL REFERENCES pf102_jobs(id) ON DELETE CASCADE,
  object_key TEXT NOT NULL UNIQUE,
  role TEXT NOT NULL CHECK (role IN ('input', 'output', 'receipt')),
  bytes INTEGER NOT NULL CHECK (bytes >= 0),
  sha256 TEXT NOT NULL CHECK (length(sha256) = 64),
  expires_at TEXT NOT NULL,
  deleted_at TEXT
);

CREATE TABLE IF NOT EXISTS pf102_transitions (
  id INTEGER PRIMARY KEY,
  job_id TEXT NOT NULL REFERENCES pf102_jobs(id) ON DELETE CASCADE,
  state TEXT NOT NULL,
  occurred_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS pf102_artifacts_expiry ON pf102_artifacts (expires_at, deleted_at);
CREATE INDEX IF NOT EXISTS pf102_jobs_cleanup ON pf102_jobs (expires_at, cleanup_lease_at);
