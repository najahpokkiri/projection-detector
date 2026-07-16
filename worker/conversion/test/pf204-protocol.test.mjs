import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import ts from 'typescript'

const source = await readFile(new URL('../src/execution/protocol.ts', import.meta.url), 'utf8')
const domain = await readFile(new URL('../src/domain/pf202.ts', import.meta.url), 'utf8')
const domainJs = ts.transpileModule(domain, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText
const domainUrl = `data:text/javascript;base64,${Buffer.from(domainJs).toString('base64')}`
const javascript = ts.transpileModule(source.replace("from '../domain/pf202'", `from '${domainUrl}'`), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText
const protocol = await import(`data:text/javascript;base64,${Buffer.from(javascript).toString('base64')}`)
const enabled = { assignCrs: true, repair: true, reproject: true, convert: true, package: true }

test('PF-204 preserves five distinct ordered vector operation semantics', () => {
  const plan = { version: 'pf-204-v1', operations: [
    { operation: 'assign_crs', crs: 'EPSG:4326' },
    { operation: 'repair', strategy: 'make_valid' },
    { operation: 'reproject', sourceCrs: 'EPSG:4326', targetCrs: 'EPSG:3857' },
    { operation: 'convert', driver: 'GeoJSON' },
    { operation: 'package', format: 'zip' },
  ] }
  assert.deepEqual(protocol.validateExecutionPlan(plan, enabled), { ok: true, plan })
  assert.deepEqual(protocol.validateExecutionPlan({ ...plan, operations: [plan.operations[3], plan.operations[2]] }, enabled), { ok: false, code: 'PF204_OPERATION_ORDER' })
  assert.deepEqual(protocol.validateExecutionPlan({ ...plan, operations: [{ operation: 'assign_crs', crs: 'EPSG:4326' }, { operation: 'assign_crs', crs: 'EPSG:3857' }] }, enabled), { ok: false, code: 'PF204_OPERATION_ORDER' })
  assert.deepEqual(protocol.validateExecutionPlan({ ...plan, operations: [{ operation: 'reproject', sourceCrs: 'EPSG:4326', targetCrs: 'EPSG:4326' }] }, enabled), { ok: false, code: 'PF204_CRS_UNCONFIRMED' })
})

test('PF-204 denies unknown CRS, disabled operations, raw options, and unapproved drivers', () => {
  assert.deepEqual(protocol.validateExecutionPlan({ version: 'pf-204-v1', operations: [{ operation: 'assign_crs', crs: 'WKT[untrusted]' }] }, enabled), { ok: false, code: 'PF204_CRS_INVALID' })
  assert.deepEqual(protocol.validateExecutionPlan({ version: 'pf-204-v1', operations: [{ operation: 'repair', strategy: 'make_valid', option: '--config=x' }] }, enabled), { ok: false, code: 'PF204_INVALID_REQUEST' })
  assert.deepEqual(protocol.validateExecutionPlan({ version: 'pf-204-v1', operations: [{ operation: 'convert', driver: 'ESRI Shapefile' }] }, enabled), { ok: false, code: 'PF204_DRIVER_DENIED' })
  assert.deepEqual(protocol.validateExecutionPlan({ version: 'pf-204-v1', operations: [{ operation: 'convert', driver: 'GPKG' }] }, { ...enabled, convert: false }), { ok: false, code: 'PF204_OPERATION_DISABLED' })
})
