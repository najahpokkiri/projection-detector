"""PF-202 migration semantics against an ephemeral SQLite database."""
from pathlib import Path
import sqlite3

schema = Path(__file__).parent.parent.joinpath('migrations/0001_pf202_job_state_repository.sql').read_text()
db = sqlite3.connect(':memory:')
db.execute('PRAGMA foreign_keys = ON')
db.executescript(schema)

tables = {row[0] for row in db.execute("SELECT name FROM sqlite_master WHERE type = 'table'")}
assert {'conversion_jobs', 'conversion_job_attempts', 'conversion_artifacts', 'conversion_job_transitions', 'conversion_cleanup_obligations', 'conversion_cleanup_claims'} <= tables
indexes = {row[0] for row in db.execute("SELECT name FROM sqlite_master WHERE type = 'index'")}
assert {'conversion_jobs_capability_state_updated_idx', 'conversion_cleanup_claimable_idx', 'conversion_job_transitions_attempt_idx'} <= indexes

job = '11111111-1111-1111-1111-111111111111'
attempt = '22222222-2222-2222-2222-222222222222'
now = '2026-07-16T00:00:00.000Z'
later = '2026-07-16T00:01:00.000Z'
hash_a = 'a' * 64
hash_b = 'b' * 64
db.execute("INSERT INTO conversion_jobs (id, capability_hash, idempotency_hash, request_hash, state, revision, current_attempt, operation_summary_json, created_at, updated_at, expires_at) VALUES (?, ?, ?, ?, 'CREATED', 0, 1, '[\"convert\"]', ?, ?, '2026-07-19T00:00:00.000Z')", (job, hash_b, 'c' * 64, '9' * 64, now, now))
db.execute("INSERT INTO conversion_job_attempts (job_id, attempt_no, state, correlation_id, created_at) VALUES (?, 1, 'CREATED', ?, ?)", (job, attempt, now))

def denied(sql, code):
    try:
        db.execute(sql)
    except sqlite3.IntegrityError as error:
        assert code in str(error), error
    else:
        raise AssertionError(f'expected {code}')

denied("INSERT INTO conversion_artifacts (id, job_id, attempt_no, role, object_key, mime_type, byte_count, sha256, driver, access_purpose, expires_at, created_at) VALUES ('33333333-3333-3333-3333-333333333333', '99999999-9999-9999-9999-999999999999', 1, 'output', '99999999-9999-9999-9999-999999999999/output/xx', 'application/octet-stream', 1, 'dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd', 'GPKG', 'download', '2026-07-19T00:00:00.000Z', '2026-07-16T00:00:00.000Z')", 'FOREIGN KEY')
denied("INSERT INTO conversion_jobs (id, capability_hash, idempotency_hash, request_hash, state, revision, current_attempt, operation_summary_json, created_at, updated_at, expires_at) VALUES ('99999999-9999-9999-9999-999999999999', 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb', 'cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc', '8888888888888888888888888888888888888888888888888888888888888888', 'CREATED', 0, 1, '[1,\"bogus\"]', '2026-07-16T00:00:00.000Z', '2026-07-16T00:00:00.000Z', '2026-07-19T00:00:00.000Z')", 'PF202_INVALID_OPERATION_SUMMARY')
denied("INSERT INTO conversion_jobs (id, capability_hash, idempotency_hash, request_hash, state, revision, current_attempt, operation_summary_json, created_at, updated_at, expires_at) VALUES ('999999999-999-9999-9999-999999999999', 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb', 'dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd', '8888888888888888888888888888888888888888888888888888888888888888', 'CREATED', 0, 1, '[\"convert\"]', '2026-07-16T00:00:00.000Z', '2026-07-16T00:00:00.000Z', '2026-07-19T00:00:00.000Z')", 'CHECK constraint failed')
denied("UPDATE conversion_jobs SET previous_state = state, state = 'SUCCEEDED', revision = 1, updated_at = '2026-07-16T00:01:00.000Z' WHERE id = '11111111-1111-1111-1111-111111111111'", 'PF202_DISALLOWED_STATE_UPDATE')

db.execute("UPDATE conversion_jobs SET previous_state = state, state = 'UPLOADING', revision = 1, updated_at = ? WHERE id = ?", (later, job))
db.execute("UPDATE conversion_jobs SET previous_state = state, state = 'READY', revision = 2, updated_at = '2026-07-16T00:02:00.000Z' WHERE id = ?", (job,))
assert db.execute("SELECT state FROM conversion_job_attempts WHERE job_id = ? AND attempt_no = 1", (job,)).fetchone()[0] == 'READY'
denied("UPDATE conversion_jobs SET current_attempt = 2 WHERE id = '11111111-1111-1111-1111-111111111111'", 'PF202_RETRY_ATTEMPT_MISMATCH')
denied("UPDATE conversion_jobs SET previous_state = state, state = 'SUCCEEDED', revision = 3, updated_at = '2026-07-16T00:03:00.000Z' WHERE id = '11111111-1111-1111-1111-111111111111'", 'PF202_DISALLOWED_STATE_UPDATE')
denied("UPDATE conversion_jobs SET previous_state = state, state = 'EXPIRED', capability_hash = NULL, revision = 3, updated_at = '2026-07-19T00:00:00.000Z' WHERE id = '11111111-1111-1111-1111-111111111111'", 'PF202_DISALLOWED_STATE_UPDATE')
denied("INSERT INTO conversion_job_transitions (id, job_id, attempt_no, revision, from_state, to_state, transition_key_hash, request_hash, actor_kind, occurred_at) VALUES ('44444444-4444-4444-4444-444444444444', '11111111-1111-1111-1111-111111111111', 1, 2, 'CREATED', 'READY', 'eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee', 'dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd', 'api', '2026-07-16T00:02:00.000Z')", 'PF202_TRANSITION_CAS_MISMATCH')

db.execute("INSERT INTO conversion_artifacts (id, job_id, attempt_no, role, object_key, mime_type, byte_count, sha256, driver, access_purpose, expires_at, created_at) VALUES ('55555555-5555-5555-5555-555555555555', ?, 1, 'output', ?, 'application/geopackage+sqlite3', 1, ?, 'GPKG', 'download', '2026-07-19T00:00:00.000Z', ?)", (job, f'{job}/output/result.gpkg', 'f' * 64, now))
other_job = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'
db.execute("INSERT INTO conversion_jobs (id, capability_hash, idempotency_hash, request_hash, state, revision, current_attempt, operation_summary_json, created_at, updated_at, expires_at) VALUES (?, ?, ?, ?, 'CREATED', 0, 1, '[\"convert\"]', ?, ?, '2026-07-19T00:00:00.000Z')", (other_job, '3' * 64, '4' * 64, '5' * 64, now, now))
db.execute("INSERT INTO conversion_job_attempts (job_id, attempt_no, state, correlation_id, created_at) VALUES (?, 1, 'CREATED', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', ?)", (other_job, now))
denied("INSERT INTO conversion_cleanup_obligations (id, job_id, artifact_id, target_kind, reason, due_at, created_at) VALUES ('77777777-7777-7777-7777-777777777777', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '55555555-5555-5555-5555-555555555555', 'artifact', 'success_retention', '2026-07-19T00:00:00.000Z', '2026-07-16T00:00:00.000Z')", 'FOREIGN KEY')
db.execute("INSERT INTO conversion_cleanup_obligations (id, job_id, artifact_id, target_kind, reason, due_at, created_at) VALUES ('66666666-6666-6666-6666-666666666666', ?, '55555555-5555-5555-5555-555555555555', 'artifact', 'success_retention', '2026-07-19T00:00:00.000Z', ?)", (job, now))
denied("UPDATE conversion_cleanup_obligations SET state = 'COMPLETED', completed_at = '2026-07-19T00:00:00.000Z' WHERE id = '66666666-6666-6666-6666-666666666666'", 'PF202_CLEANUP_COMPLETION_REQUIRES_CLAIM')
db.execute("UPDATE conversion_cleanup_obligations SET state = 'CLAIMED', claim_revision = 1, claim_owner_hash = ?, claim_token_hash = ?, claim_expires_at = '2026-07-19T00:01:00.000Z' WHERE id = '66666666-6666-6666-6666-666666666666'", ('1' * 64, '2' * 64))
denied("UPDATE conversion_cleanup_obligations SET state = 'COMPLETED', completed_at = '2026-07-19T00:00:00.000Z' WHERE id = '66666666-6666-6666-6666-666666666666'", 'PF202_CLEANUP_COMPLETION_REQUIRES_CLAIM')

db.execute("UPDATE conversion_jobs SET previous_state = state, state = 'FAILED', revision = 3, updated_at = '2026-07-16T00:03:00.000Z' WHERE id = ?", (job,))
denied("UPDATE conversion_jobs SET capability_hash = NULL WHERE id = '11111111-1111-1111-1111-111111111111'", 'PF202_CAPABILITY_REDACTION_ONLY_AFTER_EXPIRY')
denied("UPDATE conversion_jobs SET previous_state = state, state = 'EXPIRED', capability_hash = NULL, revision = 4, updated_at = '2026-07-16T00:04:00.000Z' WHERE id = '11111111-1111-1111-1111-111111111111'", 'PF202_EXPIRY_BEFORE_RETENTION')
db.execute("UPDATE conversion_jobs SET previous_state = state, state = 'EXPIRED', capability_hash = NULL, revision = 4, updated_at = '2026-07-19T00:00:00.000Z' WHERE id = ?", (job,))
assert db.execute("SELECT state FROM conversion_job_attempts WHERE job_id = ? AND attempt_no = 1", (job,)).fetchone()[0] == 'FAILED'
assert db.execute("SELECT capability_hash FROM conversion_jobs WHERE id = ?", (job,)).fetchone()[0] is None
denied("UPDATE conversion_jobs SET previous_state = state, state = 'FAILED', revision = 5, updated_at = '2026-07-19T00:01:00.000Z' WHERE id = '11111111-1111-1111-1111-111111111111'", 'PF202_TERMINAL_JOB_IMMUTABLE')
print('PF-202 ephemeral SQLite schema constraints: pass')
