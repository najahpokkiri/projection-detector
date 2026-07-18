#!/usr/bin/env node

import { readFile } from 'node:fs/promises'
import Ajv from 'ajv/dist/2020.js'

const root = new URL('..', import.meta.url)
const finite = (value) => typeof value === 'number' && Number.isFinite(value) && value >= 0
const requiredReadback = (value) => value && ['orphanObjects', 'duplicateArtifacts', 'unresolvedJobs'].every((key) => value[key] === 0)
const STATES = new Set(['UPLOADING', 'READY', 'INSPECTING', 'NEEDS_CONFIRMATION', 'QUEUED', 'RUNNING', 'VALIDATING', 'SUCCEEDED'])
const lifecycleEvidence = (item) => {
  if (!(item && item.job && typeof item.job.id === 'string' && item.job.id.length === 8 && typeof item.job.outputId === 'string' && item.job.outputId.length === 8 && typeof item.job.outputSha256 === 'string' && /^[a-f0-9]{64}$/.test(item.job.outputSha256) && Array.isArray(item.states) && item.states.length >= 4 && finite(item.workflowStartToEndMs) && item.metrics && finite(item.metrics.inputBytes) && finite(item.metrics.outputBytes) && finite(item.metrics.containerRuntimeMs))) return false
  return item.states.every((state, index, states) => STATES.has(state?.state) && Number.isInteger(state?.revision) && state.revision >= 0 && state.jobId === item.job.id && (index === 0 || state.revision >= states[index - 1].revision && (state.revision !== states[index - 1].revision || state.state === states[index - 1].state)))
}

export async function validateReport(report) {
  const [schema, matrix] = await Promise.all([
    readFile(new URL('scripts/pf303-report-schema.v1.json', root), 'utf8').then(JSON.parse),
    readFile(new URL('fixtures/projectionfinder/e2e-matrix.v1.json', root), 'utf8').then(JSON.parse),
  ])
  const validate = new Ajv({ strict: false }).compile(schema)
  if (!validate(report)) throw new Error(`PF-303 report invalid: ${JSON.stringify(validate.errors)}`)
  const resultIds = report.results.map((result) => result.id)
  if (new Set(resultIds).size !== resultIds.length) throw new Error('PF-303 report has duplicate result IDs')
  if (report.status === 'passed') {
    const results = new Map(report.results.map((result) => [result.id, result]))
    const invalid = report.results.filter((result) => !['passed', 'observed-only'].includes(result.status))
    if (invalid.length) throw new Error(`PF-303 passed report contains non-passing results: ${invalid.map((result) => result.id).join(', ')}`)
    const required = new Map([
      ['contract-and-fixture-matrix', 'passed'],
      ['api-r2-d1-workflow-container', 'passed'],
      ['load-backpressure', 'passed'],
      ['injected-failures', 'passed'],
      ['cleanup-readback', 'passed'],
      ['cold-warm-observations', 'observed-only'],
      ['cost', 'observed-only'],
    ])
    for (const [id, status] of required) if (results.get(id)?.status !== status) throw new Error(`PF-303 passed report lacks ${status} result: ${id}`)
    if (report.classification.flakes !== 0) throw new Error('PF-303 passed report has unexplained flakes')
    const coldWarm = results.get('cold-warm-observations').metrics
    if (![coldWarm.coldMs, coldWarm.warmMs].every(finite)) throw new Error('PF-303 passed report lacks measured cold/warm timings')
    const cost = results.get('cost').metrics
    for (const key of ['jobs', 'inputBytes', 'outputBytes', 'containerRuntimeMs', 'workflowDurationMs', 'D1Rows', 'R2ObjectHours', 'monthlyUsdForecast']) if (!finite(cost[key])) throw new Error(`PF-303 passed report lacks measured cost dimension: ${key}`)
    const failures = report.evidence.filter((item) => item.kind === 'failure')
    const expectedFailureIds = matrix.failureTable.map((item) => item.id).sort()
    if (failures.length !== expectedFailureIds.length || failures.map((item) => item.id).sort().some((id, index) => id !== expectedFailureIds[index]) || failures.some((item) => item.passed !== true || !requiredReadback(item.readback))) throw new Error('PF-303 passed report lacks five exact zero-residue failure proofs')
    const loads = report.evidence.filter((item) => item.kind === 'load')
    const cold = report.evidence.filter((item) => item.kind === 'cold')
    const warm = report.evidence.filter((item) => item.kind === 'warm')
    const lifecycles = [...cold, ...warm, ...loads]
    if (loads.length !== 8 || cold.length !== 1 || warm.length !== 1 || !lifecycles.every(lifecycleEvidence) || new Set(lifecycles.map((item) => item.job.id)).size !== 10 || new Set(lifecycles.map((item) => item.job.outputId)).size !== 10) throw new Error('PF-303 passed report lacks complete distinct cold, warm, and eight-load evidence')
    const lifecycle = results.get('api-r2-d1-workflow-container').metrics
    const load = results.get('load-backpressure').metrics
    const failuresResult = results.get('injected-failures').metrics
    const cleanup = results.get('cleanup-readback').metrics
    const sum = (key) => lifecycles.reduce((total, item) => total + item.metrics[key], 0)
    const workflowTotal = lifecycles.reduce((total, item) => total + item.workflowStartToEndMs, 0)
    const p95 = [...loads].map((item) => item.workflowStartToEndMs).sort((a, b) => a - b)[7]
    if (lifecycle.runs !== 10 || load.completed !== 8 || !finite(load.p95WorkflowStartToEndMs) || load.p95WorkflowStartToEndMs !== p95 || load.p95WorkflowStartToEndMs > 2000 || failuresResult.cases !== 5 || !requiredReadback(cleanup) || cost.jobs !== 10 || cost.inputBytes !== sum('inputBytes') || cost.outputBytes !== sum('outputBytes') || cost.containerRuntimeMs !== sum('containerRuntimeMs') || cost.workflowDurationMs !== workflowTotal || coldWarm.coldMs !== cold[0].workflowStartToEndMs || coldWarm.warmMs !== warm[0].workflowStartToEndMs) throw new Error('PF-303 passed report lacks reconciled lifecycle, load, failure, cleanup, or cost metrics')
  }
  return true
}

if (import.meta.url === new URL(process.argv[1], 'file:').href) {
  const path = process.argv[2]
  if (!path) throw new Error('usage: pf303-report-validator.mjs <report.json>')
  validateReport(JSON.parse(await readFile(path, 'utf8'))).then(() => console.log(JSON.stringify({ contract: 'pf303-report', status: 'pass' }))).catch((error) => { console.error(error.message); process.exitCode = 1 })
}
