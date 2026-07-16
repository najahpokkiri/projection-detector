import assert from 'node:assert/strict';
import test from 'node:test';
import { applyTerminalRequests, artifactKey, nextTerminal, sanitizedCode } from '../src/invariants.mjs';

test('artifact key is deterministic for replay and rejects unscoped identifiers', () => {
  assert.equal(artifactKey('pf103-replay-01'), artifactKey('pf103-replay-01'));
  assert.throws(() => artifactKey('../production'), /PF103_INVALID_JOB_ID/);
});

test('a terminal transition is write-once across replay and cleanup', () => {
  assert.equal(nextTerminal('RUNNING', 'SUCCEEDED'), 'SUCCEEDED');
  assert.equal(nextTerminal('SUCCEEDED', 'SUCCEEDED'), 'SUCCEEDED');
  assert.equal(nextTerminal('CANCELLED', 'CLEANED'), 'CANCELLED');
  assert.throws(() => nextTerminal('RUNNING', 'FAILED'), /PF103_INVALID_TERMINAL_STATE/);
});

test('competing success and cancellation callbacks persist exactly one terminal winner', () => {
  assert.deepEqual(applyTerminalRequests('RUNNING', ['CANCELLED', 'SUCCEEDED', 'CLEANED']), {
    state: 'CANCELLED',
    transitions: ['CANCELLED'],
  });
  assert.deepEqual(applyTerminalRequests('RUNNING', ['SUCCEEDED', 'CANCELLED']), {
    state: 'SUCCEEDED',
    transitions: ['SUCCEEDED'],
  });
});

test('container failures are stable sanitized codes', () => {
  assert.equal(sanitizedCode(200), null);
  assert.equal(sanitizedCode(504), 'PF103_CONTAINER_504');
});
