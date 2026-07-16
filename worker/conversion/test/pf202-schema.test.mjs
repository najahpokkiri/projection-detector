import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

const migration = await readFile(new URL('../migrations/0001_pf202_job_state_repository.sql', import.meta.url), 'utf8')
const domain = await readFile(new URL('../src/domain/pf202.ts', import.meta.url), 'utf8')
const checksum = createHash('sha256').update(migration).digest('hex')

test('PF-202 migration checksum is frozen with the typed migration identity', () => {
  assert.equal(checksum, 'b3fb6a57bbe54501a4c2459278401df6e5c816e0a7b9438c28e060fda2e08c12')
  assert.match(domain, /PF202_MIGRATION_ID = '0001_pf202_job_state_repository'/)
  assert.match(domain, new RegExp(`PF202_SCHEMA_SHA256 = '${checksum}'`))
})

test('PF-202 schema is normalized, metadata-only, and indexed for D1 ownership and cleanup work', () => {
  for (const table of ['conversion_jobs', 'conversion_job_attempts', 'conversion_artifacts', 'conversion_job_transitions', 'conversion_cleanup_obligations', 'conversion_cleanup_claims']) {
    assert.match(migration, new RegExp(`CREATE TABLE IF NOT EXISTS ${table}`))
  }
  assert.match(migration, /FOREIGN KEY \(job_id, attempt_no\) REFERENCES conversion_job_attempts/)
  assert.match(migration, /FOREIGN KEY \(artifact_id, job_id\) REFERENCES conversion_artifacts\(id, job_id\)/)
  assert.match(migration, /UNIQUE \(capability_hash, idempotency_hash\)/)
  assert.match(migration, /request_hash TEXT NOT NULL/)
  assert.match(migration, /lease_token_hash TEXT/)
  assert.match(migration, /lease_revision INTEGER NOT NULL/)
  assert.match(migration, /json_array_length\(operation_summary_json\) > 0/)
  assert.match(migration, /substr\(id, 24, 1\) = '-'/)
  assert.match(migration, /NOT GLOB '\*\[\^0-9a-f\]\*'/)
  assert.match(migration, /UNIQUE \(job_id, transition_key_hash\)/)
  assert.match(migration, /conversion_jobs_capability_state_updated_idx/)
  assert.match(migration, /conversion_cleanup_claimable_idx/)
  assert.doesNotMatch(migration, /\braw_bytes\b|\bfilename\b|\bsigned_url\b/i)
})

test('PF-202 database guards require monotonic revisions, valid transitions, outputs, and cleanup before success', () => {
  assert.match(migration, /PF202_TERMINAL_JOB_IMMUTABLE/)
  assert.match(migration, /PF202_REVISION_NOT_MONOTONIC/)
  assert.match(migration, /PF202_EXPIRY_BEFORE_RETENTION/)
  assert.match(migration, /PF202_EXPIRY_REQUIRES_CAPABILITY_ERASURE/)
  assert.match(migration, /PF202_PREVIOUS_STATE_MISMATCH/)
  assert.match(migration, /PF202_WORKFLOW_TRANSITION_REQUIRES_ACTIVE_LEASE/)
  assert.match(migration, /PF202_DISALLOWED_TRANSITION/)
  assert.match(migration, /PF202_SUCCESS_REQUIRES_OUTPUT_ARTIFACT/)
  assert.match(migration, /PF202_SUCCESS_REQUIRES_ARTIFACT_CLEANUP/)
  assert.match(migration, /PF202_CLEANUP_COMPLETION_REQUIRES_CLAIM/)
  assert.match(migration, /PF202_RETRY_ATTEMPT_MISMATCH/)
  assert.match(migration, /PF202_INVALID_OPERATION_SUMMARY/)
  assert.match(migration, /PF202_CAPABILITY_REDACTION_ONLY_AFTER_EXPIRY/)
  assert.match(migration, /OLD\.state IN \('SUCCEEDED', 'CANCELLED', 'FAILED'\) AND NEW\.state = 'EXPIRED'/)
})
