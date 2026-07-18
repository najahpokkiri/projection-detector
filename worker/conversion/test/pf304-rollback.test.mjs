import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import test from 'node:test'
import { dirname, resolve } from 'node:path'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..')
const script = resolve(root, 'infra/projectionfinder/pf304-rollback.sh')
const source = await readFile(script, 'utf8')

test('PF-304 rollback defaults to a non-mutating exact staging plan', () => {
  const result = spawnSync('bash', [script], { cwd: root, encoding: 'utf8' })
  assert.equal(result.status, 0, result.stderr)
  assert.match(result.stdout, /^PF304_ROLLBACK_PLAN /)
  assert.match(result.stdout, /projectionfinder-api-staging/)
  assert.match(result.stdout, /projectionfinder-conversion-staging-private/)
  assert.match(result.stdout, /projectionfinder-conversion-staging-jobs/)
  assert.equal(result.stderr, '')
})

test('PF-304 rollback --apply requires the exact acknowledgement', () => {
  const environment = { ...process.env }
  delete environment.PF304_ROLLBACK_ACK
  const result = spawnSync('bash', [script, '--apply'], { cwd: root, env: environment, encoding: 'utf8' })
  assert.notEqual(result.status, 0)
  assert.match(result.stderr, /PF304 rollback requires PF304_ROLLBACK_ACK=PF304_DESTROY_ISOLATED_STAGING_V1/)

  environment.PF304_ROLLBACK_ACK = 'PF304_DESTROY_ISOLATED_STAGING_V1-extra'
  const wrong = spawnSync('bash', [script, '--apply'], { cwd: root, env: environment, encoding: 'utf8' })
  assert.notEqual(wrong.status, 0)
  assert.match(wrong.stderr, /PF304 rollback requires PF304_ROLLBACK_ACK=PF304_DESTROY_ISOLATED_STAGING_V1/)
})

test('PF-304 rollback contains only exact staging resource literals and no unsafe delete globs', () => {
  for (const literal of [
    'projectionfinder-api-staging',
    'projectionfinder-conversion-staging',
    'projectionfinder-conversion-staging-jobs',
    'projectionfinder-conversion-staging-private',
  ]) {
    assert.match(source, new RegExp(`['"]${literal}['"]`))
  }

  for (const productionName of [
    'projectionfinder-api',
    'projectionfinder-conversion',
    'projectionfinder-conversion-jobs',
    'projectionfinder-conversion-private',
  ]) {
    assert.doesNotMatch(source, new RegExp(`['"]${productionName}['"]`))
  }

  const destructiveCalls = source.split('\n').filter((line) => line.trimStart().startsWith("run_destroy '"))
  assert.equal(destructiveCalls.length, 4)
  assert.ok(destructiveCalls.every((line) => !line.includes('*')))
  assert.doesNotMatch(source, /(?:delete|r2|d1)[^\n]*\*\s*['"]?\$?\w+/i)
})

test('PF-304 rollback removes ingress Workers before R2 and D1', () => {
  const gateway = source.indexOf("run_destroy 'worker:gateway'")
  const conversion = source.indexOf("run_destroy 'worker:conversion'")
  const r2 = source.indexOf("run_destroy 'r2:bucket'")
  const d1 = source.indexOf("run_destroy 'd1:database'")
  assert.ok(gateway >= 0 && conversion > gateway && r2 > conversion && d1 > r2)
  assert.match(source, /PF304_ROLLBACK_ALREADY_ABSENT/)
  assert.match(source, /PF304_ROLLBACK_FAILED/)
})
