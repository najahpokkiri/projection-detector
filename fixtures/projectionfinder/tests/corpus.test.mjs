import assert from 'node:assert/strict'
import test from 'node:test'
import { verifyCorpus } from '../../../scripts/fixture-verify.mjs'

test('PF-005 corpus has deterministic checksums, licensed provenance, and expected probes', async () => {
  const report = await verifyCorpus()
  assert.equal(report.fixtureCount, 26)
  assert.ok(report.tierCounts.F0 >= 10)
  assert.ok(report.tierCounts.F1 >= 5)
  assert.ok(report.tierCounts.F2 >= 7)
  assert.ok(report.tierCounts.F3 >= 1)
})
