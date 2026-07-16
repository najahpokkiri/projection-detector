#!/usr/bin/env node
/* PF-201 product-only provisioning. Run from this repository; it never prints credentials. */
import { execFileSync, spawnSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

const root = resolve(import.meta.dirname, '../..')
const wrapper = '/usr/local/bin/with-cloudflare'
const d1Name = 'projectionfinder-conversion-jobs'
const r2Name = 'projectionfinder-conversion-private'
const workerName = 'projectionfinder-conversion'
const workflowName = 'projectionfinder-conversion-v1'
const configPath = resolve(root, 'worker/conversion/wrangler.jsonc')
const lifecycleDoc = resolve(root, 'infra/projectionfinder/pf-201-lifecycle.md')
const wrangler = resolve(root, 'worker/conversion/node_modules/.bin/wrangler')
const inventoryScript = resolve(root, 'infra/projectionfinder/live-inventory.mjs')
const containerName = 'projectionfinder-conversion-projectionfinderconversioncontainer'

const run = (args) => execFileSync(wrapper, [wrangler, ...args], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
const json = (args) => JSON.parse(run([...args, '--json']))
const sleep = (milliseconds) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, milliseconds)
const workflowRegistration = () => run(['workflows', 'list']).split('\n').find((line) => line.includes(workflowName)) ?? ''
const assertName = (value, expected) => {
  if (value !== expected || !value.startsWith('projectionfinder-conversion')) throw new Error('PF201_EXACT_NAME_GUARD')
}
const databaseId = (rows) => rows.find((row) => row.name === d1Name)?.uuid ?? rows.find((row) => row.name === d1Name)?.id

assertName(d1Name, 'projectionfinder-conversion-jobs')
assertName(r2Name, 'projectionfinder-conversion-private')
assertName(workerName, 'projectionfinder-conversion')
let d1Rows = json(['d1', 'list'])
let d1Id = databaseId(d1Rows)
if (!d1Id) {
  run(['d1', 'create', d1Name])
  d1Rows = json(['d1', 'list'])
  d1Id = databaseId(d1Rows)
}
if (typeof d1Id !== 'string' || !/^[0-9a-f-]{36}$/i.test(d1Id)) throw new Error('PF201_D1_ID_UNRESOLVED')

const bucketList = run(['r2', 'bucket', 'list'])
if (!new RegExp(`^name:\\s+${r2Name}$`, 'm').test(bucketList)) run(['r2', 'bucket', 'create', r2Name])
let lifecycle = run(['r2', 'bucket', 'lifecycle', 'list', r2Name])
const ensureLifecycle = (name, expectedAction, addArgs) => {
  const block = lifecycle.split(/\n\s*\n/).find((candidate) => candidate.includes(`name:     ${name}`))
  const matches = block?.includes('prefix:   (all prefixes)') && block.includes(`action:   ${expectedAction}`)
  if (matches) return
  if (block) run(['r2', 'bucket', 'lifecycle', 'remove', r2Name, '--name', name])
  run(['r2', 'bucket', 'lifecycle', 'add', r2Name, name, '', ...addArgs, '--force'])
  lifecycle = run(['r2', 'bucket', 'lifecycle', 'list', r2Name])
}
ensureLifecycle('pf201-abort-incomplete-multipart-uploads', 'Abort incomplete multipart uploads after 1 days', ['--abort-multipart-days', '1'])
ensureLifecycle('pf201-expire-private-objects-72h', 'Expire objects after 3 days', ['--expire-days', '3'])

const devUrl = run(['r2', 'bucket', 'dev-url', 'get', r2Name])
if (!devUrl.includes('Public access via the r2.dev URL is disabled.')) {
  run(['r2', 'bucket', 'dev-url', 'disable', r2Name])
  if (!run(['r2', 'bucket', 'dev-url', 'get', r2Name]).includes('Public access via the r2.dev URL is disabled.')) throw new Error('PF201_R2_DEV_URL_NOT_DISABLED')
}
const domains = run(['r2', 'bucket', 'domain', 'list', r2Name])
if (!domains.includes('There are no custom domains connected to this bucket.')) throw new Error('PF201_R2_CUSTOM_DOMAIN_PRESENT')
const cors = spawnSync(wrapper, [wrangler, 'r2', 'bucket', 'cors', 'list', r2Name], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
if (cors.status === 0 || !`${cors.stdout}${cors.stderr}`.includes('10059')) throw new Error('PF201_R2_CORS_PRESENT_OR_UNVERIFIED')

const config = readFileSync(configPath, 'utf8')
const parsedConfig = JSON.parse(config)
const d1Binding = parsedConfig.d1_databases?.find(({ database_name }) => database_name === d1Name)
if (!d1Binding) throw new Error('PF201_CONFIG_D1_BINDING_GUARD')
if (d1Binding.database_id !== d1Id) {
  d1Binding.database_id = d1Id
  writeFileSync(configPath, `${JSON.stringify(parsedConfig, null, 2)}\n`)
}

const workflowBeforeDeploy = workflowRegistration()
run(['deploy', '--config', configPath, '--containers-rollout', 'immediate'])
let container
for (let attempt = 0; attempt < 30; attempt += 1) {
  container = json(['containers', 'list']).find(({ name }) => name === containerName)
  if (container && ['ready', 'active'].includes(container.state)) break
  sleep(2_000)
}
if (!container || !['ready', 'active'].includes(container.state) || container.instances !== 1) throw new Error('PF201_CONTAINER_NOT_READY')

let workflowAfterDeploy = workflowRegistration()
for (let attempt = 0; attempt < 30 && workflowAfterDeploy === workflowBeforeDeploy; attempt += 1) {
  sleep(2_000)
  workflowAfterDeploy = workflowRegistration()
}
if (!workflowAfterDeploy || workflowAfterDeploy === workflowBeforeDeploy || !workflowAfterDeploy.includes(workerName) || !workflowAfterDeploy.includes('ProjectionFinderConversionWorkflow')) throw new Error('PF201_WORKFLOW_NOT_READY')

const inventory = JSON.parse(execFileSync(process.execPath, [inventoryScript], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }))
if (inventory.conversion.workers_dev || inventory.conversion.preview_urls || inventory.conversion.routes.length || inventory.conversion.custom_domains.length) throw new Error('PF201_WORKER_PUBLIC_INGRESS_DETECTED')

console.log(JSON.stringify({ pf201: 'provisioned-ready-private', worker: workerName, d1: { name: d1Name, id: d1Id }, r2: r2Name, container: { id: container.id, state: container.state, image: container.image }, lifecycle_document: lifecycleDoc }))
