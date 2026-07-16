#!/usr/bin/env node
/** Disposable PF-101 live lane. Every Cloudflare CLI invocation uses the account wrapper. */
import { randomBytes } from 'node:crypto'
import { spawn } from 'node:child_process'

const root = new URL('.', import.meta.url).pathname
const orchestrator = 'projectionfinder-poc-pf101-orchestrator'
const gateway = 'projectionfinder-poc-pf101-gateway'
const wrapper = '/usr/local/bin/with-cloudflare'
const reuse = process.argv.includes('--reuse')

function run(args, input) {
  return new Promise((resolve, reject) => {
    const child = spawn(wrapper, ['npx', 'wrangler', ...args], { cwd: root, stdio: ['pipe', 'pipe', 'pipe'] })
    let output = ''
    child.stdout.on('data', data => { output += data })
    child.stderr.on('data', data => { output += data })
    child.on('error', reject)
    child.on('close', code => code === 0 ? resolve(output) : reject(new Error(`wrangler ${args.join(' ')} failed (${code}): ${output.replaceAll(/[A-Za-z0-9_-]{24,}/g, '[redacted]')}`)))
    child.stdin.end(input)
  })
}

function trace(suffix) {
  return `pf101-12345678-1234-4abc-8def-${suffix}`
}

async function main() {
  process.stderr.write('PF101_STAGE inventory\n')
  const beforeContainers = await run(['containers', 'list', '--json'])
  const beforeImages = await run(['containers', 'images', 'list', '--json'])
  const internal = randomBytes(32).toString('hex')
  const external = randomBytes(32).toString('hex')
  process.stderr.write('PF101_STAGE deploy-orchestrator\n')
  const deployedOrchestrator = reuse ? 'retained' : await run(['deploy', '-c', 'orchestrator.wrangler.jsonc'])
  await run(['secret', 'put', 'PF101_INTERNAL_TOKEN', '--name', orchestrator], internal)
  process.stderr.write('PF101_STAGE deploy-gateway\n')
  const deployedGateway = reuse ? `https://${gateway}.najah.workers.dev` : await run(['deploy', '-c', 'gateway.wrangler.jsonc'])
  await run(['secret', 'put', 'PF101_INTERNAL_TOKEN', '--name', gateway], internal)
  await run(['secret', 'put', 'PF101_EXTERNAL_TOKEN', '--name', gateway], external)
  process.stderr.write('PF101_STAGE invoke\n')
  const url = deployedGateway.match(/https:\/\/[^\s]+\.workers\.dev/)?.[0] ?? `https://${gateway}.najah.workers.dev`
  const call = async (body, token = external) => {
    const response = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', 'x-pf101-external-token': token }, body: JSON.stringify(body) })
    return { status: response.status, body: await response.json() }
  }
  const unauthorized = await call({ trace_id: trace('000000000001'), action: 'gdal-version' }, 'incorrect')
  if (unauthorized.status !== 401 || unauthorized.body.error !== 'PF101_CALLER_UNAUTHORIZED') throw new Error('PF101_LIVE_AUTH_FAILED')
  let success
  let lastError
  process.stderr.write('PF101_STAGE container-ready\n')
  for (let attempt = 0; attempt < 5; attempt += 1) {
    try {
      success = await call({ trace_id: trace('000000000002'), action: 'gdal-version', timeout_ms: 3000 })
      if (success.status === 200) break
      lastError = success
    } catch (error) { lastError = String(error) }
    await new Promise(resolve => setTimeout(resolve, 8_000))
  }
  if (!success || success.status !== 200 || success.body.trace_id !== trace('000000000002')) throw new Error(`PF101_CONTAINER_NOT_READY: ${JSON.stringify(lastError)}`)
  process.stderr.write('PF101_STAGE behavioral\n')
  const started = performance.now()
  const concurrent = await Promise.all(['03', '04', '05'].map(suffix => call({ trace_id: trace(`0000000000${suffix}`), action: 'delay', delay_ms: 100, timeout_ms: 1000 })))
  const concurrency_wall_ms = performance.now() - started
  if (!concurrent.every(result => result.status === 200 && result.body.trace_id.startsWith('pf101-'))) throw new Error('PF101_LIVE_CONCURRENCY_FAILED')
  const timeout = await call({ trace_id: trace('000000000006'), action: 'delay', delay_ms: 100, timeout_ms: 20 })
  const cancellation = await call({ trace_id: trace('000000000007'), action: 'delay', delay_ms: 100, timeout_ms: 1000, cancel_after_ms: 20 })
  const argv = await call({ trace_id: trace('000000000008'), action: 'gdal-version', argv: [';id'] })
  if (timeout.status !== 504 || timeout.body.error !== 'PF101_CONTAINER_TIMEOUT') throw new Error('PF101_LIVE_TIMEOUT_FAILED')
  if (cancellation.status !== 499 || cancellation.body.error !== 'PF101_REQUEST_CANCELLED') throw new Error('PF101_LIVE_CANCEL_FAILED')
  if (argv.status !== 400 || argv.body.error !== 'PF101_ARGUMENTS_NOT_ACCEPTED') throw new Error('PF101_LIVE_ALLOWLIST_FAILED')
  const afterContainers = await run(['containers', 'list', '--json'])
  const afterImages = await run(['containers', 'images', 'list', '--json'])
  process.stderr.write(`${JSON.stringify({
    result: 'passed', gateway, orchestrator, gateway_url: url, success, concurrency_wall_ms: Number(concurrency_wall_ms.toFixed(1)), timeout, cancellation, argv,
    before: { containers: JSON.parse(beforeContainers.match(/\[[\s\S]*\]/)?.[0] ?? '[]').length, images: JSON.parse(beforeImages.match(/\[[\s\S]*\]/)?.[0] ?? '[]').length },
    after: { containers: JSON.parse(afterContainers.match(/\[[\s\S]*\]/)?.[0] ?? '[]').length, images: JSON.parse(afterImages.match(/\[[\s\S]*\]/)?.[0] ?? '[]').length },
    deployments_completed: { orchestrator: Boolean(deployedOrchestrator), gateway: Boolean(deployedGateway) },
  }, null, 2)}\n`)
}

main().catch(error => {
  process.stderr.write(`${error.message}\n`)
  process.exitCode = 1
})
