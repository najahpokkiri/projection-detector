-- The POC was initially created with a non-null hash. Rebuild the empty/small
-- POC table so the fixed 72-hour capability-erasure rule is executable.
PRAGMA foreign_keys = OFF;

CREATE TABLE pf102_jobs_next (
  id TEXT PRIMARY KEY,
  owner_capability_hash TEXT,
  state TEXT NOT NULL CHECK (state IN ('UPLOADING', 'READY', 'SUCCEEDED', 'FAILED', 'EXPIRED')),
  expected_bytes INTEGER NOT NULL CHECK (expected_bytes > 0),
  expected_sha256 TEXT NOT NULL CHECK (length(expected_sha256) = 64),
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  cleanup_lease_at TEXT
);

INSERT INTO pf102_jobs_next
  SELECT id, owner_capability_hash, state, expected_bytes, expected_sha256, created_at, expires_at, cleanup_lease_at
  FROM pf102_jobs;
DROP TABLE pf102_jobs;
ALTER TABLE pf102_jobs_next RENAME TO pf102_jobs;
CREATE INDEX IF NOT EXISTS pf102_jobs_cleanup ON pf102_jobs (expires_at, cleanup_lease_at);

PRAGMA foreign_keys = ON;
