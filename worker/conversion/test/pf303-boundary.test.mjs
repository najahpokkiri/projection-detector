import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

const root = new URL('..', import.meta.url)

function runBoundarySuite(file, testNames) {
  const env = { ...process.env }
  delete env.NODE_TEST_CONTEXT
  const run = spawnSync(process.execPath, ['--test', `test/${file}`], { cwd: root, env, encoding: 'utf8' })
  assert.equal(run.status, 0, `${file} failed:\n${run.stdout}\n${run.stderr}`)
  const output = `${run.stdout}\n${run.stderr}`
  assert.match(output, /# pass [1-9][0-9]*/)
  for (const testName of testNames) assert.match(output, new RegExp(`(?:^|\\n)(?:ok|not ok) \\d+ - ${testName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:\\n|$)`))
}

test('PF-303 declared state and injected-failure rows each execute their deterministic proof', async () => {
  const matrix = JSON.parse(await readFile(new URL('../../../fixtures/projectionfinder/e2e-matrix.v1.json', import.meta.url), 'utf8'))
  const rows = [...matrix.stateObligations, ...matrix.failureTable]
  const proofsByFile = new Map()
  for (const { proofs } of rows) for (const proof of proofs) proofsByFile.set(proof.file, [...(proofsByFile.get(proof.file) ?? []), proof.test])
  assert.deepEqual([...proofsByFile.keys()].sort(), ['config.test.mjs', 'pf202-repository.test.mjs', 'pf203-protocol.test.mjs', 'pf204-container.test.mjs', 'pf204-service.test.mjs', 'pf204-workflow.test.mjs', 'pf205-workflow.test.mjs'])
  for (const [file, testNames] of proofsByFile) runBoundarySuite(file, new Set(testNames))
})
