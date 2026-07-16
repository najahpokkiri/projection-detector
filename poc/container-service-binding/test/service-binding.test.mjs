import assert from 'node:assert/strict'
import test from 'node:test'
import { ContainerEmulator, GatewayWorkerEmulator, PrivateOrchestratorEmulator } from '../protocol.mjs'

function system() {
  const events = []
  const container = new ContainerEmulator(events)
  const orchestrator = new PrivateOrchestratorEmulator({ internalToken: 'internal-proof-token', container, events })
  const gateway = new GatewayWorkerEmulator({ externalToken: 'external-proof-token', internalToken: 'internal-proof-token', service: orchestrator, events })
  return { events, container, gateway, orchestrator }
}

function command(suffix, overrides = {}) {
  return { trace_id: `pf101-12345678-1234-4abc-8def-${suffix}`, action: 'gdal-version', ...overrides }
}

test('authenticated service call preserves one exact trace across Worker and Container', async () => {
  const { events, gateway } = system()
  const input = command('000000000001')
  const result = await gateway.fetch({ externalToken: 'external-proof-token', input })
  assert.equal(result.status, 200)
  assert.equal(result.body.trace_id, input.trace_id)
  assert.equal(result.body.gdal_version, 'GDAL 3.13.1')
  const correlated = events.filter(event => event.trace_id === input.trace_id)
  assert.deepEqual(correlated.map(event => `${event.boundary}:${event.event}`), [
    'gateway:authenticated-call', 'worker:service-binding-received', 'container:received', 'container:completed', 'worker:response',
  ])
})

test('private boundary denies an unauthenticated service call', async () => {
  const { orchestrator } = system()
  await assert.rejects(() => orchestrator.fetch({ internalToken: 'wrong', input: command('000000000002') }), { code: 'PF101_INTERNAL_UNAUTHORIZED' })
})

test('three delay actions execute concurrently in one bounded Container instance', async () => {
  const { container, gateway } = system()
  const started = performance.now()
  const responses = await Promise.all(['03', '04', '05'].map(suffix => gateway.fetch({
    externalToken: 'external-proof-token',
    input: command(`0000000000${suffix}`, { action: 'delay', delay_ms: 60, timeout_ms: 200 }),
  })))
  const elapsed = performance.now() - started
  assert.deepEqual(responses.map(response => response.status), [200, 200, 200])
  assert.equal(container.maxActive, 3)
  assert.ok(elapsed < 150, `parallel delay actions should not serialize: ${elapsed}ms`)
})

test('timeout and explicit cancellation map to sanitized, stable errors', async () => {
  const { events, gateway } = system()
  const timeoutTrace = command('000000000006', { action: 'delay', delay_ms: 80, timeout_ms: 15 })
  const timeout = await gateway.fetch({ externalToken: 'external-proof-token', input: timeoutTrace })
  assert.deepEqual(timeout, { status: 504, body: { error: 'PF101_CONTAINER_TIMEOUT' } })
  const cancelledTrace = command('000000000007', { action: 'delay', delay_ms: 80, timeout_ms: 200, cancel_after_ms: 15 })
  const cancelled = await gateway.fetch({ externalToken: 'external-proof-token', input: cancelledTrace })
  assert.deepEqual(cancelled, { status: 499, body: { error: 'PF101_REQUEST_CANCELLED' } })
  assert.equal(events.filter(event => event.boundary === 'container' && event.event === 'cancelled').length, 2)
})

test('the action vocabulary rejects raw argv and unknown actions before the Container boundary', async () => {
  const { events, gateway } = system()
  const argv = await gateway.fetch({ externalToken: 'external-proof-token', input: command('000000000008', { argv: [';id'] }) })
  const unknown = await gateway.fetch({ externalToken: 'external-proof-token', input: command('000000000009', { action: 'shell' }) })
  assert.deepEqual(argv, { status: 400, body: { error: 'PF101_ARGUMENTS_NOT_ACCEPTED' } })
  assert.deepEqual(unknown, { status: 400, body: { error: 'PF101_ACTION_NOT_ALLOWED' } })
  assert.equal(events.some(event => event.boundary === 'container'), false)
})
