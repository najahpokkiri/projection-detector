import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

const root = new URL('..', import.meta.url)
const read = (path) => readFile(new URL(path, root), 'utf8')

test('PF-300 keeps public API storage metadata-only and one-time download state additive', async () => {
  const migration = await read('migrations/0003_pf300_public_job_api.sql')
  assert.match(migration, /conversion_upload_expectations/)
  assert.match(migration, /conversion_download_issuances/)
  assert.match(migration, /token_hash TEXT PRIMARY KEY/)
  assert.match(migration, /consumed_at TEXT/)
  assert.match(migration, /operation_summary_json TEXT/)
  assert.match(migration, /json_valid\(inspection_json\)/)
  assert.doesNotMatch(migration, /capability[^_h]/i)
  assert.doesNotMatch(migration, /object_key/)
})

test('PF-301 persists an immutable canonical plan and safe per-attempt failure evidence', async () => {
  const migration = await read('migrations/0004_pf301_job_lifecycle.sql')
  assert.match(migration, /conversion_execution_plans/)
  assert.match(migration, /canonical_plan_json/)
  assert.match(migration, /conversion_execution_plans_immutable/)
  assert.match(migration, /conversion_attempt_failures/)
  assert.match(migration, /PF301_FAILURE_EVIDENCE_REQUIRES_FAILED_ATTEMPT/)
})

test('PF-300 signer uses aws4fetch and binds the bucket plus exact upload metadata', async () => {
  const source = await read('src/public-api.ts')
  for (const required of ['AwsClient', 'R2_BUCKET_NAME', 'content-length', 'content-type', "'if-none-match': '*'", 'x-amz-meta-sha256', 'signQuery: true', 'allHeaders: true', 'UNSIGNED-PAYLOAD']) {
    assert.match(source, new RegExp(required.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')))
  }
  assert.match(source, /crypto\.getRandomValues\(new Uint8Array\(32\)\)/)
  assert.match(source, /UPDATE conversion_download_issuances SET consumed_at/)
  assert.match(source, /j\.state = 'SUCCEEDED'/)
  assert.match(source, /verifyObjectBytes\(object/)
  assert.match(source, /completeUploadState/)
  assert.match(source, /cleanupDueAt = after\(2 \* 60 \* 60\)/)
})

test('PF-300 private Worker remains unroutable and public endpoint flags default off', async () => {
  const [privateConfig, publicConfig] = await Promise.all([read('wrangler.jsonc'), read('../api/wrangler.jsonc')])
  assert.match(privateConfig, /"workers_dev": false/)
  for (const flag of ['PF300_CREATE_ENABLED', 'PF300_UPLOAD_COMPLETE_ENABLED', 'PF300_INSPECTION_ENABLED', 'PF300_SUBMIT_ENABLED', 'PF300_STATUS_ENABLED', 'PF300_RECEIPT_ENABLED', 'PF300_DOWNLOAD_ENABLED', 'PF301_CANCEL_ENABLED', 'PF301_RETRY_ENABLED']) {
    assert.match(publicConfig, new RegExp(`"${flag}": "0"`))
  }
})

test('PF-300 browser upload CORS policy is exact and excludes local or wildcard origins', async () => {
  const policy = JSON.parse(await read('../../infra/projectionfinder/pf300-r2-cors.json'))
  assert.deepEqual(policy, { rules: [{ id: 'pf300-browser-upload', allowed: {
    origins: ['https://projectionfinder.com', 'https://www.projectionfinder.com'],
    methods: ['PUT'],
    headers: ['content-type', 'if-none-match', 'x-amz-content-sha256', 'x-amz-meta-sha256'],
  }, maxAgeSeconds: 600 }] })
})
