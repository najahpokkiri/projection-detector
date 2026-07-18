import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

const config = JSON.parse(await readFile(new URL('../wrangler.jsonc', import.meta.url), 'utf8'))
const rollbackConfig = JSON.parse(await readFile(new URL('../wrangler.rollback.jsonc', import.meta.url), 'utf8'))
const source = await readFile(new URL('../src/index.ts', import.meta.url), 'utf8')
const rollbackSource = await readFile(new URL('../src/rollback.ts', import.meta.url), 'utf8')
const dockerfile = await readFile(new URL('../container/Dockerfile', import.meta.url), 'utf8')
const controlServer = await readFile(new URL('../container/server.py', import.meta.url), 'utf8')
const provision = await readFile(new URL('../../../infra/projectionfinder/provision.mjs', import.meta.url), 'utf8')
const smoke = await readFile(new URL('../../../infra/projectionfinder/smoke.mjs', import.meta.url), 'utf8')

test('PF-201 Worker has no public ingress and disabled server flags', () => {
  assert.equal(config.name, 'projectionfinder-conversion')
  assert.equal(config.compatibility_date, '2026-07-16')
  assert.deepEqual(config.compatibility_flags, ['enable_request_signal'])
  assert.equal(config.workers_dev, false)
  assert.equal(config.routes, undefined)
  assert.equal(config.vars.PUBLIC_INGRESS_ENABLED, '0')
  assert.equal(config.vars.SERVER_SUBMISSIONS_ENABLED, '0')
  assert.equal(config.vars.PF302_SERVER_ENABLED, '0')
  assert.equal(config.vars.INSPECTION_GEOJSON_ENABLED, '0')
  assert.equal(config.vars.INSPECTION_SHAPEFILE_ZIP_ENABLED, '0')
  assert.equal(config.vars.INSPECTION_GEOTIFF_ENABLED, '0')
  assert.equal(config.vars.PF204_ASSIGN_CRS_ENABLED, '0')
  assert.equal(config.vars.PF204_REPAIR_ENABLED, '0')
  assert.equal(config.vars.PF204_REPROJECT_ENABLED, '0')
  assert.equal(config.vars.PF204_CONVERT_ENABLED, '0')
  assert.equal(config.vars.PF204_PACKAGE_ENABLED, '0')
  assert.equal(config.vars.PF205_FINALIZATION_ENABLED, '0')
  assert.equal(config.vars.PF301_CANCEL_ENABLED, '0')
  assert.equal(config.vars.PF301_RETRY_ENABLED, '0')
  assert.equal(config.vars.PF205_IMAGE_DIGEST, `sha256:${'0'.repeat(64)}`)
  assert.match(source, /sleepAfter = '10m'/)
  assert.match(source, /pingEndpoint = '\/healthz'/)
  assert.match(rollbackSource, /sleepAfter = '10m'/)
})

test('PF-201 config binds only the named product resources', () => {
  assert.deepEqual(config.d1_databases.map(({ binding, database_name }) => ({ binding, database_name })), [{ binding: 'CONVERSION_JOBS', database_name: 'projectionfinder-conversion-jobs' }])
  assert.deepEqual(config.r2_buckets, [{ binding: 'CONVERSION_PRIVATE', bucket_name: 'projectionfinder-conversion-private' }])
  assert.deepEqual(config.workflows.map(({ name, binding }) => ({ name, binding })), [{ name: 'projectionfinder-conversion-v1', binding: 'CONVERSION_WORKFLOW' }])
  assert.equal(config.containers[0].instance_type, 'lite')
  assert.equal(config.containers[0].max_instances, 1)
  assert.equal(config.services[0].service, 'projectionfinder-conversion')
})

test('PF-201 pins the approved GDAL base and accepts no raw conversion command', () => {
  assert.match(dockerfile, /ghcr\.io\/osgeo\/gdal:ubuntu-small-3\.13\.1@sha256:836d1646ff9ab30d7db947c7b9690de55f34c2fd7cc5af6086a0854ccb378f59/)
  assert.match(dockerfile, /COPY --chmod=0555/)
  assert.match(dockerfile, /USER 65532:65532/)
  assert.match(source, /action: 'gdal-version'/)
  assert.doesNotMatch(source, /request\.text\(|request\.arrayBuffer\(/)
  assert.match(source, /loadCurrentExecutionInput/)
  assert.match(controlServer, /def pf204_plan/)
  assert.match(controlServer, /\["ogr2ogr", "-f", "GPKG"/)
  assert.doesNotMatch(controlServer, /shell\s*=\s*True/)
})

test('PF-201 operations converge privacy and wait for readiness', () => {
  assert.match(provision, /PF201_R2_DEV_URL_NOT_DISABLED/)
  assert.match(provision, /PF201_R2_CUSTOM_DOMAIN_PRESENT/)
  assert.match(provision, /PF201_R2_CORS_PRESENT_OR_UNVERIFIED/)
  assert.match(provision, /PF201_CONTAINER_NOT_READY/)
  assert.match(provision, /PF201_WORKFLOW_NOT_READY/)
  assert.match(provision, /PF201_WORKER_PUBLIC_INGRESS_DETECTED/)
  assert.match(smoke, /PF201_SMOKE_OUTPUT_MISMATCH/)
  assert.match(smoke, /PF201_SMOKE_PUBLIC_INGRESS_DETECTED/)
  assert.match(controlServer, /settimeout\(3\)/)
  assert.match(controlServer, /daemon_threads = True/)
})

test('PF-201 rollback preserves inert class exports and only the fail-closed Workflow binding', () => {
  assert.equal(rollbackConfig.main, 'src/rollback.ts')
  assert.equal(rollbackConfig.workers_dev, false)
  assert.equal(rollbackConfig.vars.PUBLIC_INGRESS_ENABLED, '0')
  assert.equal(rollbackConfig.vars.SERVER_SUBMISSIONS_ENABLED, '0')
  assert.equal(rollbackConfig.d1_databases, undefined)
  assert.equal(rollbackConfig.r2_buckets, undefined)
  assert.equal(rollbackConfig.services, undefined)
  assert.deepEqual(rollbackConfig.workflows, [{
    binding: 'CONVERSION_WORKFLOW',
    name: 'projectionfinder-conversion-v1',
    class_name: 'ProjectionFinderConversionWorkflow',
  }])
  assert.match(rollbackSource, /class ProjectionFinderConversionContainer/)
  assert.match(rollbackSource, /class ProjectionFinderConversionWorkflow/)
  assert.match(rollbackSource, /PF201_RUNTIME_DISABLED/)
})
