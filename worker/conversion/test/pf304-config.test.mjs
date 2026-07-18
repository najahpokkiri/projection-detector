import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

const root = new URL('../../..', import.meta.url)
const configUrl = new URL('../wrangler.staging.jsonc', import.meta.url)
const apiConfigUrl = new URL('../../api/wrangler.staging.jsonc', import.meta.url)
const dockerUrl = new URL('../container/Dockerfile.staging', import.meta.url)

test('PF-304 staging config is isolated, private, and conversion-only', async () => {
  const config = JSON.parse(await readFile(configUrl, 'utf8'))
  assert.equal(config.name, 'projectionfinder-conversion-staging')
  assert.equal(config.workers_dev, false)
  assert.equal(config.vars.PUBLIC_INGRESS_ENABLED, '0')
  assert.equal(config.vars.PF302_SERVER_ENABLED, '1')
  assert.equal(config.vars.PF300_PUBLIC_API_ORIGIN, 'https://api.staging.projectionfinder.com')
  assert.equal(config.d1_databases.length, 1)
  assert.deepEqual(config.d1_databases[0], {
    binding: 'CONVERSION_JOBS',
    database_name: 'projectionfinder-conversion-staging-jobs',
    database_id: config.d1_databases[0].database_id,
  })
  assert.equal(config.d1_databases[0].database_id === '8155f35c-b9f3-4171-a014-4f3a54eca829', false)
  assert.deepEqual(config.r2_buckets, [{ binding: 'CONVERSION_PRIVATE', bucket_name: 'projectionfinder-conversion-staging-private' }])
  assert.deepEqual(config.services, [{ binding: 'CONVERSION_SERVICE', service: 'projectionfinder-conversion-staging' }])
  assert.equal(config.containers[0].image, './container/Dockerfile.staging')
  assert.equal(config.containers[0].instance_type, 'basic')
  assert.equal(config.containers[0].max_instances, 1)
  const apiConfig = JSON.parse(await readFile(apiConfigUrl, 'utf8'))
  assert.deepEqual(apiConfig.ratelimits, [
    { name: 'CONVERSION_CREATE_RATE_LIMIT', namespace_id: '30401', simple: { limit: 80, period: 60 } },
    { name: 'CONVERSION_ACTION_RATE_LIMIT', namespace_id: '30402', simple: { limit: 120, period: 60 } },
  ])
})

test('PF-304 staging image alone enables deterministic timeout and resource fixtures', async () => {
  const docker = await readFile(dockerUrl, 'utf8')
  assert.match(docker, /^ENV PF203_TEST_MODE=1$/m)
  assert.doesNotMatch(await readFile(new URL('../container/Dockerfile', import.meta.url), 'utf8'), /PF203_TEST_MODE/)
})

test('PF-304 provision defaults to a non-mutating plan', () => {
  const output = execFileSync(process.execPath, ['infra/projectionfinder/pf304-provision.mjs'], { cwd: new URL('.', root), encoding: 'utf8' })
  const plan = JSON.parse(output)
  assert.deepEqual(plan, {
    pf304: 'plan-only',
    acknowledgement: 'PF304_STAGING_ACK=PF304_ISOLATED_STAGING_V1',
    database: 'projectionfinder-conversion-staging-jobs',
    bucket: 'projectionfinder-conversion-staging-private',
    worker: 'projectionfinder-conversion-staging',
    migrations: ['0001_pf202_job_state_repository.sql', '0002_pf205_finalization.sql', '0003_pf300_public_job_api.sql', '0004_pf301_job_lifecycle.sql'],
  })
})
