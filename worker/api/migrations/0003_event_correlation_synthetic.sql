-- PF-001: persist the cross-surface marker used to exclude QA canaries from
-- product analytics without relying on correlation-ID naming conventions.
ALTER TABLE events ADD COLUMN synthetic INTEGER NOT NULL DEFAULT 0 CHECK (synthetic IN (0, 1));

CREATE INDEX IF NOT EXISTS idx_events_synthetic_created ON events(synthetic, created_at);
