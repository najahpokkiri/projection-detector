import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import test from 'node:test'

test('PF-205 runtime evidence has independent memory/disk peak coverage', () => {
  const result = spawnSync('python3', ['test/pf205-runtime-evidence.test.py', '-q'], { cwd: new URL('..', import.meta.url), encoding: 'utf8' })
  assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`)
})
