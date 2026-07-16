-- PF-103-only proof tables in the PF-102 task-owned D1 database.
-- All task rows and tables are dropped by live-proof.mjs after evidence capture.
CREATE TABLE IF NOT EXISTS pf103_runs (
  job_id TEXT PRIMARY KEY,
  workflow_instance_id TEXT NOT NULL UNIQUE,
  trace_id TEXT NOT NULL UNIQUE,
  state TEXT NOT NULL CHECK (state IN ('RUNNING', 'SUCCEEDED', 'CANCELLED', 'CLEANED')),
  artifact_key TEXT UNIQUE,
  created_at TEXT NOT NULL,
  terminal_at TEXT
);

CREATE TABLE IF NOT EXISTS pf103_artifacts (
  job_id TEXT PRIMARY KEY REFERENCES pf103_runs(job_id) ON DELETE CASCADE,
  object_key TEXT NOT NULL UNIQUE,
  sha256 TEXT NOT NULL CHECK (length(sha256) = 64),
  trace_id TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS pf103_transitions (
  job_id TEXT PRIMARY KEY REFERENCES pf103_runs(job_id) ON DELETE CASCADE,
  state TEXT NOT NULL CHECK (state IN ('SUCCEEDED', 'CANCELLED', 'CLEANED')),
  occurred_at TEXT NOT NULL
);

-- The state update and terminal audit row are one SQLite transaction. A job can
-- leave RUNNING only once, and the job_id primary key structurally forbids a
-- second terminal outcome even under replay or a late competing callback.
CREATE TRIGGER IF NOT EXISTS pf103_record_terminal
AFTER UPDATE OF state ON pf103_runs
WHEN OLD.state = 'RUNNING' AND NEW.state IN ('SUCCEEDED', 'CANCELLED', 'CLEANED')
BEGIN
  INSERT INTO pf103_transitions (job_id, state, occurred_at)
  VALUES (NEW.job_id, NEW.state, NEW.terminal_at);
END;

CREATE TABLE IF NOT EXISTS pf103_attempts (
  job_id TEXT NOT NULL REFERENCES pf103_runs(job_id) ON DELETE CASCADE,
  step_name TEXT NOT NULL,
  attempt INTEGER NOT NULL CHECK (attempt > 0),
  occurred_at TEXT NOT NULL,
  PRIMARY KEY (job_id, step_name, attempt)
);
