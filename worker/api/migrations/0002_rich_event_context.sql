ALTER TABLE events ADD COLUMN schema_version TEXT NOT NULL DEFAULT '1';
ALTER TABLE events ADD COLUMN environment TEXT NOT NULL DEFAULT '';
ALTER TABLE events ADD COLUMN page_path TEXT NOT NULL DEFAULT '';
ALTER TABLE events ADD COLUMN input_method TEXT NOT NULL DEFAULT '';
ALTER TABLE events ADD COLUMN locale TEXT NOT NULL DEFAULT '';
ALTER TABLE events ADD COLUMN timezone TEXT NOT NULL DEFAULT '';
ALTER TABLE events ADD COLUMN viewport_bucket TEXT NOT NULL DEFAULT '';
ALTER TABLE events ADD COLUMN connection_type TEXT NOT NULL DEFAULT '';
ALTER TABLE events ADD COLUMN candidate_rank INTEGER;
ALTER TABLE events ADD COLUMN score_gap REAL;

CREATE INDEX IF NOT EXISTS idx_events_created_at ON events(created_at);
CREATE INDEX IF NOT EXISTS idx_events_session_created ON events(session_id, created_at);
CREATE INDEX IF NOT EXISTS idx_events_event_created ON events(event, created_at);
