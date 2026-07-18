#!/usr/bin/env node
/* Isolated PF-304 staging provisioning. It never reads or prints secret values. */
import { execFileSync, spawnSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

const root = resolve(import.meta.dirname, '../..')
const wrapper = '/usr/local/bin/with-cloudflare'
const wrangler = resolve(root, 'worker/conversion/node_modules/.bin/wrangler')
const configPath = resolve(root, 'worker/conversion/wrangler.staging.jsonc')
const corsPath = resolve(root, 'infra/projectionfinder/pf300-r2-cors.json')
const databaseName = 'projectionfinder-conversion-staging-jobs'
const bucketName = 'projectionfinder-conversion-staging-private'
const workerName = 'projectionfinder-conversion-staging'
const acknowledgement = 'PF304_ISOLATED_STAGING_V1'
const migrations = ['0001_pf202_job_state_repository.sql', '0002_pf205_finalization.sql', '0003_pf300_public_job_api.sql', '0004_pf301_job_lifecycle.sql']

function assertExact(value, expected) {
  if (value !== expected || !value.startsWith('projectionfinder-conversion-staging')) throw new Error('PF304_EXACT_STAGING_NAME_GUARD')
}

function run(args, options = {}) {
  return execFileSync(wrapper, [wrangler, ...args], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], ...options })
}

function command(args, options = {}) {
  const { input, ...spawnOptions } = options
  const result = spawnSync(wrapper, [wrangler, ...args], { cwd: root, encoding: 'utf8', input, stdio: [input === undefined ? 'ignore' : 'pipe', 'pipe', 'pipe'], ...spawnOptions })
  if (result.status !== 0) throw new Error(`PF304_WRANGLER_FAILED ${args.slice(0, 3).join(' ')}`)
  return result.stdout
}

function parseJson(args) { return JSON.parse(run([...args, '--json'])) }
function databaseId(rows) { return rows.find((row) => row.name === databaseName)?.uuid ?? rows.find((row) => row.name === databaseName)?.id }

function updateConfig(id) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new Error('PF304_D1_ID_UNRESOLVED')
  const config = JSON.parse(readFileSync(configPath, 'utf8'))
  if (config.name !== workerName || config.workers_dev !== false || config.vars?.PUBLIC_INGRESS_ENABLED !== '0') throw new Error('PF304_CONFIG_PRIVATE_GUARD')
  const binding = config.d1_databases?.find((entry) => entry.database_name === databaseName)
  if (!binding) throw new Error('PF304_CONFIG_D1_GUARD')
  if (binding.database_id !== id) writeFileSync(configPath, `${JSON.stringify({ ...config, d1_databases: config.d1_databases.map((entry) => entry === binding ? { ...entry, database_id: id } : entry) }, null, 2)}\n`)
}

function ensureLifecycle() {
  let lifecycle = run(['r2', 'bucket', 'lifecycle', 'list', bucketName])
  const ensure = (name, action, args) => {
    const block = lifecycle.split(/\n\s*\n/).find((entry) => entry.includes(`name:     ${name}`))
    if (block?.includes('prefix:   (all prefixes)') && block.includes(`action:   ${action}`)) return
    if (block) command(['r2', 'bucket', 'lifecycle', 'remove', bucketName, '--name', name])
    command(['r2', 'bucket', 'lifecycle', 'add', bucketName, name, '', ...args, '--force'])
    lifecycle = run(['r2', 'bucket', 'lifecycle', 'list', bucketName])
  }
  ensure('pf304-abort-incomplete-multipart-uploads', 'Abort incomplete multipart uploads after 1 days', ['--abort-multipart-days', '1'])
  ensure('pf304-expire-private-objects-72h', 'Expire objects after 3 days', ['--expire-days', '3'])
}

function putSecret(name, source) {
  const value = process.env[source]
  if (!value) throw new Error(`PF304_MISSING_PROFILE_SECRET ${source}`)
  command(['secret', 'put', name, '--config', configPath], { input: value })
}

const apply = process.argv.includes('--apply')
assertExact(databaseName, 'projectionfinder-conversion-staging-jobs')
assertExact(bucketName, 'projectionfinder-conversion-staging-private')
assertExact(workerName, 'projectionfinder-conversion-staging')

if (!apply) {
  console.log(JSON.stringify({ pf304: 'plan-only', acknowledgement: `PF304_STAGING_ACK=${acknowledgement}`, database: databaseName, bucket: bucketName, worker: workerName, migrations }))
  process.exit(0)
}
if (process.env.PF304_STAGING_ACK !== acknowledgement) throw new Error(`PF304 provisioning requires PF304_STAGING_ACK=${acknowledgement}`)

let databases = parseJson(['d1', 'list'])
let id = databaseId(databases)
if (!id) {
  command(['d1', 'create', databaseName])
  databases = parseJson(['d1', 'list'])
  id = databaseId(databases)
}
updateConfig(id)

const bucketList = run(['r2', 'bucket', 'list'])
if (!new RegExp(`^name:\\s+${bucketName}$`, 'm').test(bucketList)) command(['r2', 'bucket', 'create', bucketName])
ensureLifecycle()
if (!run(['r2', 'bucket', 'dev-url', 'get', bucketName]).includes('Public access via the r2.dev URL is disabled.')) {
  command(['r2', 'bucket', 'dev-url', 'disable', bucketName])
}
command(['r2', 'bucket', 'cors', 'set', bucketName, '--file', corsPath])

for (const migration of migrations) command(['d1', 'execute', databaseName, '--remote', '--file', resolve(root, 'worker/conversion/migrations', migration), '--config', configPath])
putSecret('R2_ACCESS_KEY_ID', 'R2_ACCESS_KEY_ID')
putSecret('R2_SECRET_ACCESS_KEY', 'R2_SECRET_ACCESS_KEY')
putSecret('R2_S3_ENDPOINT', 'S3_ENDPOINT_URL')

console.log(JSON.stringify({ pf304: 'resources-provisioned', database: { name: databaseName, id }, bucket: bucketName, worker: workerName, migrations: migrations.length, next: 'deploy conversion then staging gateway' }))
