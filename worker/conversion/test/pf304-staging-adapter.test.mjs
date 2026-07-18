import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

const root = new URL('../../../', import.meta.url)
const adapterUrl = new URL('../../../scripts/pf304-staging-adapter.mjs', import.meta.url)
const managementUrl = new URL('../../../scripts/pf304-staging-management.mjs', import.meta.url)
const { PF304_CLEANUP_ACK, createPf303CleanupAdapter } = await import(adapterUrl)

test('PF-304 staging adapter hard-binds the approved stage origin and explicit cleanup acknowledgement', () => {
  assert.equal(PF304_CLEANUP_ACK, 'PF304_STAGING_CLEANUP_V1')
  assert.throws(() => createPf303CleanupAdapter({ origin: 'https://api.projectionfinder.com' }), /PF304_STAGING_ORIGIN_GUARD/)
  const adapter = createPf303CleanupAdapter({ origin: 'https://api.staging.projectionfinder.com' })
  assert.equal(typeof adapter.cleanup, 'function')
  assert.equal(typeof adapter.readback, 'function')
  assert.equal(typeof adapter.verifyFailureTable, 'function')
  assert.equal(typeof adapter.measureCost, 'function')
})

test('PF-304 privileged management is stage-scoped and never accepts capabilities or arbitrary resources', async () => {
  const source = await readFile(managementUrl, 'utf8')
  assert.match(source, /projectionfinder-conversion-staging-jobs/)
  assert.match(source, /projectionfinder-conversion-staging-private/)
  assert.match(source, /projectionfinder-conversion-staging/)
  assert.match(source, /PF304_JOB_SCOPE_GUARD/)
  assert.match(source, /r2\/buckets\/\$\{BUCKET_NAME\}\/objects/)
  assert.doesNotMatch(source, /projectionfinder-conversion-private(?!-staging)/)
  assert.doesNotMatch(source, /ownerCapability|signedUrl|upload\.url/)
})

test('PF-304 adapter keeps unobserved cancellation and tamper races non-passing', async () => {
  const source = await readFile(adapterUrl, 'utf8')
  assert.match(source, /'late-success-after-cancel'.+passed: false/s)
  assert.match(source, /'tampered-output'.+passed: false/s)
  assert.match(source, /PF203_TEST_DELAY/)
})

test('PF-304 cleanup cancels only tracked stage jobs before redacted management cleanup', async () => {
  const source = await readFile(adapterUrl, 'utf8')
  assert.match(source, /const OWNER_CAPABILITY = \/\^\[a-f0-9\]\{64\}\$\//)
  assert.match(source, /async function cancelTrackedJobs[\s\S]*authorization: `Bearer \$\{ownerCapability\}`/)
  assert.match(source, /await cancelTrackedJobs\(origin, cleanupTargets\)\n      const readback = await managementCall\('cleanup', redactTargets\(allTargets\(cleanupTargets\)\)\)/)
  assert.doesNotMatch(source, /managementCall\([^\n]+ownerCapability/)
})
