-- PF-300 public API bookkeeping. Only hashes and canonical metadata are stored.
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS conversion_upload_expectations (
  job_id TEXT PRIMARY KEY NOT NULL REFERENCES conversion_jobs(id) ON DELETE CASCADE,
  artifact_id TEXT NOT NULL UNIQUE,
  byte_count INTEGER NOT NULL CHECK (byte_count > 0),
  sha256 TEXT NOT NULL CHECK (length(sha256) = 64 AND sha256 NOT GLOB '*[^0-9a-f]*'),
  content_type TEXT NOT NULL,
  upload_expires_at TEXT NOT NULL,
  completed_at TEXT,
  inspection_json TEXT,
  inspection_revision INTEGER,
  operation_summary_json TEXT,
  CHECK (upload_expires_at = strftime('%Y-%m-%dT%H:%M:%fZ', upload_expires_at)),
  CHECK (completed_at IS NULL OR completed_at = strftime('%Y-%m-%dT%H:%M:%fZ', completed_at)),
  CHECK (inspection_json IS NULL OR json_valid(inspection_json)),
  CHECK ((inspection_json IS NULL) = (inspection_revision IS NULL)),
  CHECK (operation_summary_json IS NULL OR (json_valid(operation_summary_json) AND json_type(operation_summary_json) = 'array'))
);

CREATE TABLE IF NOT EXISTS conversion_download_issuances (
  token_hash TEXT PRIMARY KEY NOT NULL CHECK (length(token_hash) = 64 AND token_hash NOT GLOB '*[^0-9a-f]*'),
  job_id TEXT NOT NULL REFERENCES conversion_jobs(id) ON DELETE CASCADE,
  artifact_id TEXT NOT NULL,
  purpose TEXT NOT NULL CHECK (purpose IN ('download', 'receipt')),
  method TEXT NOT NULL CHECK (method = 'GET'),
  expires_at TEXT NOT NULL,
  consumed_at TEXT,
  created_at TEXT NOT NULL,
  CHECK (expires_at = strftime('%Y-%m-%dT%H:%M:%fZ', expires_at)),
  CHECK (consumed_at IS NULL OR consumed_at = strftime('%Y-%m-%dT%H:%M:%fZ', consumed_at)),
  CHECK (created_at = strftime('%Y-%m-%dT%H:%M:%fZ', created_at))
);

CREATE INDEX IF NOT EXISTS conversion_download_issuances_live
  ON conversion_download_issuances (job_id, artifact_id, expires_at, consumed_at);
