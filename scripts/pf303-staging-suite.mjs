#!/usr/bin/env node

import { createHash, randomUUID } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import { validateCurrentMatrix } from './pf303-contract-validator.mjs'
import { validateReport } from './pf303-report-validator.mjs'

const ACKNOWLEDGEMENT = 'PF303_STAGING_ONLY_V1'
const ALLOWED_ORIGIN = 'https://projectionfinder.com'
const FIXTURE_URL = new URL('../fixtures/projectionfinder/vectors/wgs84-mixed-unicode.geojson', import.meta.url)
const TERMINAL = new Set(['SUCCEEDED', 'FAILED', 'CANCELLED', 'EXPIRED'])
const DEFAULT_CONTROLS = Object.freeze({ concurrency: 8, requestTimeoutMs: 15_000, pollTimeoutMs: 120_000, productionRejected: true })
const LOAD_PLAN = Object.freeze({ concurrentJobs: 8, requiredCompletions: 8, p95WorkflowStartToEndMs: 2_000, authority: 'ADR-007' })
const COST_DIMENSIONS = Object.freeze(['jobs', 'inputBytes', 'outputBytes', 'containerRuntimeMs', 'workflowDurationMs', 'D1Rows', 'R2ObjectHours'])
const SHA256 = /^[a-f0-9]{64}$/
const STAGING_LABEL = /(?:^|\.)(?:staging|preview|dev|test)(?:\.|$)/

export function stagingTarget(value, approvedValue = process.env.PF303_APPROVED_ORIGIN) {
  if (!value) throw new Error('PF303 execution requires an explicit API_BASE')
  if (!approvedValue) throw new Error('PF303 execution requires PF303_APPROVED_ORIGIN from PF-304')
  let parsed
  try { parsed = new URL(value) } catch { throw new Error('API_BASE must be an absolute HTTPS URL') }
  let approved
  try { approved = new URL(approvedValue) } catch { throw new Error('PF303_APPROVED_ORIGIN must be an absolute HTTPS origin') }
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.search || parsed.hash || parsed.pathname !== '/') throw new Error('API_BASE must be a credential-free HTTPS origin')
  const host = parsed.hostname.toLowerCase()
  if (approved.protocol !== 'https:' || approved.username || approved.password || approved.search || approved.hash || approved.pathname !== '/' || approved.origin !== parsed.origin) throw new Error('API_BASE must exactly match PF303_APPROVED_ORIGIN')
  if (!host.endsWith('.projectionfinder.com') || !STAGING_LABEL.test(host) || host.endsWith('.workers.dev')) throw new Error('PF-303 refuses production or unlabelled API targets')
  return parsed.origin
}

const hash = (bytes) => createHash('sha256').update(bytes).digest('hex')
const safeId = (value) => typeof value === 'string' ? value.slice(0, 8) : null
const object = (value) => value && typeof value === 'object' && !Array.isArray(value) ? value : null
const result = (id, status, detail, metrics = {}) => ({ id, status, detail, metrics })
const canonical = (value) => Array.isArray(value) ? value.map(canonical) : object(value) ? Object.fromEntries(Object.keys(value).sort().map((key) => [key, canonical(value[key])])) : value

function coordinates(value, output = []) {
  if (Array.isArray(value) && value.length >= 2 && value.every((part) => typeof part === 'number')) output.push(value)
  else if (Array.isArray(value)) for (const part of value) coordinates(part, output)
  return output
}

function webMercator([longitude, latitude]) {
  const bounded = Math.max(-85.0511287798066, Math.min(85.0511287798066, latitude))
  return [longitude * 20037508.342789244 / 180, Math.log(Math.tan((90 + bounded) * Math.PI / 360)) * 20037508.342789244 / Math.PI]
}

function assertGeoJsonFidelity(input, output) {
  assert(input?.type === 'FeatureCollection' && output?.type === 'FeatureCollection' && Array.isArray(input.features) && Array.isArray(output.features) && input.features.length === output.features.length, 'output feature collection drift')
  for (let index = 0; index < input.features.length; index += 1) {
    const before = input.features[index]; const after = output.features[index]
    assert(before?.id === after?.id && before?.geometry?.type === after?.geometry?.type && JSON.stringify(canonical(before?.properties)) === JSON.stringify(canonical(after?.properties)), 'output semantic invariant drift')
    const expected = coordinates(before.geometry.coordinates).map(webMercator)
    const actual = coordinates(after.geometry.coordinates)
    assert(expected.length === actual.length && actual.every((pair) => pair.length >= 2 && pair.every(Number.isFinite)), 'output coordinate shape drift')
    for (let coordinate = 0; coordinate < expected.length; coordinate += 1) assert(Math.hypot(actual[coordinate][0] - expected[coordinate][0], actual[coordinate][1] - expected[coordinate][1]) <= 0.02, 'output reference tolerance exceeded')
  }
}

function stateEvidence(body, step, states) {
  const item = object(body)
  states.push({ step, state: typeof item?.state === 'string' ? item.state : null, revision: Number.isInteger(item?.revision) ? item.revision : null, correlationId: safeId(item?.correlationId), jobId: safeId(item?.id ?? item?.jobId) })
}

async function request(fetchFn, url, init, timeoutMs) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try { return await fetchFn(url, { ...init, redirect: 'manual', signal: controller.signal }) } finally { clearTimeout(timer) }
}

async function json(response, step) {
  try { return await response.json() } catch { throw new Error(`${step}: invalid JSON`) }
}

function assert(condition, step) { if (!condition) throw new Error(step) }

function workflowMetric(job) {
  const start = Date.parse(job?.workflowStartedAt ?? job?.timing?.workflowStartedAt ?? '')
  const end = Date.parse(job?.completedAt ?? job?.timing?.completedAt ?? '')
  return Number.isFinite(start) && Number.isFinite(end) && end >= start ? end - start : null
}

/**
 * A complete PF-300 lifecycle with intentionally redacted evidence only.
 * It does not emit signed URLs, capabilities, raw response bodies, or file bytes.
 */
export async function runLifecycle(origin, controls, { fetchFn = fetch, onCreated = () => {}, onDownloaded = () => {} } = {}) {
  const bytes = new Uint8Array(await readFile(FIXTURE_URL))
  const inputGeoJson = JSON.parse(new TextDecoder().decode(bytes))
  const expected = { bytes: bytes.byteLength, sha256: hash(bytes), contentType: 'application/geo+json' }
  const states = []
  const api = (path, init, timeout = controls.requestTimeoutMs) => request(fetchFn, `${origin}${path}`, { ...init, headers: { origin: ALLOWED_ORIGIN, ...(init.headers ?? {}) } }, timeout)
  const createdResponse = await api('/v1/conversions', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(expected) })
  const created = await json(createdResponse, 'create')
  assert(createdResponse.status === 201 && object(created?.job) && object(created?.upload), 'create failed')
  stateEvidence(created.job, 'create', states)
  const jobId = created.job.id; const owner = created.ownerCapability; const inputId = created.job.artifacts?.[0]
  assert(typeof jobId === 'string' && typeof owner === 'string' && SHA256.test(owner) && typeof inputId === 'string', 'create shape failed')
  await onCreated({ jobId, ownerCapability: owner, inputArtifactId: inputId })
  const auth = { authorization: `Bearer ${owner}` }
  const uploaded = await request(fetchFn, created.upload.url, { method: 'PUT', headers: created.upload.headers, body: bytes }, controls.requestTimeoutMs)
  assert(uploaded.status >= 200 && uploaded.status < 300, 'signed upload failed')
  const completedResponse = await api(`/v1/conversions/${jobId}/upload-complete`, { method: 'POST', headers: { ...auth, 'content-type': 'application/json' }, body: JSON.stringify({ artifactId: inputId, bytes: expected.bytes, sha256: expected.sha256 }) })
  const completed = await json(completedResponse, 'complete')
  const completeCode = typeof completed?.code === 'string' && /^[A-Z0-9_]{1,64}$/.test(completed.code) ? completed.code : 'unknown'
  assert(completedResponse.status === 202 && completed?.state === 'READY', `complete failed (${completedResponse.status}:${completeCode})`)
  stateEvidence(completed, 'complete', states)
  const inspectionResponse = await api(`/v1/conversions/${jobId}/inspection`, { method: 'GET', headers: auth })
  const inspection = await json(inspectionResponse, 'inspect')
  const inspectionCode = typeof inspection?.code === 'string' && /^[A-Z0-9_]{1,64}$/.test(inspection.code) ? inspection.code : 'unknown'
  assert(inspectionResponse.status === 200 && inspection?.jobId === jobId, `inspect failed (${inspectionResponse.status}:${inspectionCode})`)
  const confirmedSourceCrs = inspection?.crs?.authority ?? inspection?.crs?.candidates?.find((candidate) => typeof candidate?.authority === 'string')?.authority
  assert(typeof confirmedSourceCrs === 'string', 'inspect did not provide a source CRS')
  const readyResponse = await api(`/v1/conversions/${jobId}`, { method: 'GET', headers: auth })
  const ready = await json(readyResponse, 'ready')
  assert(readyResponse.status === 200 && ready?.state === 'NEEDS_CONFIRMATION' && Number.isInteger(ready?.revision), 'ready state failed')
  stateEvidence(ready, 'ready', states)
  const idempotencyKey = `pf303-${randomUUID()}`
  const submission = { version: '1.0', jobId, inputArtifactId: inputId, confirmedSourceCrs, targetCrs: 'EPSG:3857', operations: [{ kind: 'reproject', options: {}, confirmed: true }, { kind: 'convert', options: { driver: 'GeoJSON' }, confirmed: true }], output: { format: 'geojson', options: {}, package: null, compression: null }, runtime: 'server', cloudConsent: true, clientRevision: ready.revision, idempotencyKey }
  const submitInit = { method: 'POST', headers: { ...auth, 'content-type': 'application/json', 'idempotency-key': idempotencyKey }, body: JSON.stringify(submission) }
  const submittedResponse = await api(`/v1/conversions/${jobId}/submit`, submitInit)
  const submitted = await json(submittedResponse, 'submit')
  assert(submittedResponse.status === 202 && submitted?.state === 'QUEUED', 'submit failed')
  stateEvidence(submitted, 'submit', states)
  const replayResponse = await api(`/v1/conversions/${jobId}/submit`, submitInit)
  const replay = await json(replayResponse, 'replay')
  assert(replayResponse.status === 202 && replay?.id === jobId && !['FAILED', 'CANCELLED', 'EXPIRED'].includes(replay?.state), 'submit replay failed')
  assert(replay?.attempt === submitted?.attempt, 'submit replay duplicated attempt')
  stateEvidence(replay, 'replay', states)
  const deadline = Date.now() + controls.pollTimeoutMs
  let finalJob = submitted
  while (!TERMINAL.has(finalJob?.state) && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 1_000))
    const response = await api(`/v1/conversions/${jobId}`, { method: 'GET', headers: auth })
    if (response.status === 304) continue
    finalJob = await json(response, 'poll')
    assert(response.status === 200 && finalJob?.id === jobId, 'poll failed')
    stateEvidence(finalJob, 'poll', states)
  }
  assert(finalJob?.state === 'SUCCEEDED', `terminal state ${finalJob?.state ?? 'missing'}`)
  const revisions = states.filter((item) => Number.isInteger(item.revision))
  for (let index = 1; index < revisions.length; index += 1) assert(revisions[index].revision >= revisions[index - 1].revision && (revisions[index].revision !== revisions[index - 1].revision || revisions[index].state === revisions[index - 1].state), 'state revision was not monotonic')
  assert(new Set(finalJob?.artifacts ?? []).size === (finalJob?.artifacts ?? []).length && finalJob?.attempt === submitted?.attempt, 'terminal attempt or artifact cardinality drift')
  const receiptResponse = await api(`/v1/conversions/${jobId}/receipt`, { method: 'GET', headers: auth })
  const receipt = await json(receiptResponse, 'receipt')
  const output = receipt?.outputs?.[0]
  assert(receiptResponse.status === 200 && receipt?.jobId === jobId && receipt?.outcome === 'succeeded' && receipt?.outputs?.length === 1 && typeof output?.id === 'string' && SHA256.test(output?.sha256 ?? '') && receipt?.fidelity?.tier === 'F2' && receipt?.fidelity?.passed === true && Array.isArray(receipt?.fidelity?.losses) && receipt.fidelity.losses.length === 0, 'receipt fidelity/hash join failed')
  const issueResponse = await api(`/v1/conversions/${jobId}/downloads/${output.id}`, { method: 'POST', headers: auth })
  const issued = await json(issueResponse, 'download issue')
  assert(issueResponse.status === 200 && issued?.method === 'GET' && typeof issued?.url === 'string', 'download issue failed')
  const consumed = await request(fetchFn, issued.url, { method: 'GET' }, controls.requestTimeoutMs)
  const outputBytes = new Uint8Array(await consumed.arrayBuffer())
  assert(consumed.status === 200 && hash(outputBytes) === output.sha256, 'download hash join failed')
  let outputGeoJson
  try { outputGeoJson = JSON.parse(new TextDecoder().decode(outputBytes)) } catch { throw new Error('download was not GeoJSON') }
  await onDownloaded({ input: inputGeoJson, output: outputGeoJson })
  assertGeoJsonFidelity(inputGeoJson, outputGeoJson)
  const replayDownload = await request(fetchFn, issued.url, { method: 'GET' }, controls.requestTimeoutMs)
  assert(replayDownload.status === 404, 'download replay was not denied')
  return { job: { id: safeId(jobId), outputId: safeId(output.id), outputSha256: output.sha256, receiptCorrelationId: safeId(receipt?.correlationId) }, states, workflowStartToEndMs: workflowMetric(finalJob), metrics: { inputBytes: bytes.byteLength, outputBytes: outputBytes.byteLength, containerRuntimeMs: receipt?.resources?.durationMs } }
}

export async function settleLifecycleBatch(promises) {
  const outcomes = await Promise.allSettled(promises)
  const failure = outcomes.find((outcome) => outcome.status === 'rejected')
  if (failure) throw failure.reason
  return outcomes.map((outcome) => outcome.value)
}

function incompleteReport(report, id, detail) {
  report.status = 'incomplete'
  report.results.push(result(id, 'incomplete', detail))
  report.evidence.push({ kind: 'incomplete', id })
  return report
}

export function failureTablePass(failureEvidence, expectedIds) {
  if (!Array.isArray(failureEvidence) || failureEvidence.length !== expectedIds.length) return false
  const ids = failureEvidence.map((item) => item?.id).sort()
  const zeroResidue = (item) => [item?.readback?.orphanObjects, item?.readback?.duplicateArtifacts, item?.readback?.unresolvedJobs].every((value) => Number.isInteger(value) && value === 0)
  return new Set(ids).size === ids.length && ids.every((id, index) => id === expectedIds[index]) && failureEvidence.every((item) => item?.passed === true && zeroResidue(item))
}

export function dryPlan() {
  return {
    schemaVersion: 'projectionfinder-pf303-report/v1', suite: 'PF-303', mode: 'dry-plan', status: 'planned', target: 'dry-plan', controls: { ...DEFAULT_CONTROLS }, loadPlan: { ...LOAD_PLAN }, costDimensions: [...COST_DIMENSIONS], classification: { retries: 0, flakes: 0, deterministicFailures: 0 }, cleanup: null, evidence: [],
    results: [result('contract-and-fixture-matrix', 'planned', 'all capability cells and fixture hash/invariant joins'), result('api-r2-d1-workflow-container', 'planned', 'create, signed PUT, complete, inspect, submit, poll, receipt, download, replay'), result('injected-failures', 'planned', 'five finite failure cases with cleanup verification'), result('cold-warm-observations', 'observed-only', 'capture measured cold/warm values; PF-303 introduces no threshold'), result('load-backpressure', 'planned', 'ADR-007 eight controls: 8/8 and p95 <= 2000 ms when workflow timing is available'), result('cost', 'observed-only', 'capture measured dimensions; USD 250/400/500 actions remain authority values')],
  }
}

/** Adapter is an explicit PF-304-provided API, never an arbitrary shell command. */
export async function executeStaging(origin, controls = DEFAULT_CONTROLS, { fetchFn = fetch, cleanupAdapter = null, approvedOrigin = process.env.PF303_APPROVED_ORIGIN } = {}) {
  const target = stagingTarget(origin, approvedOrigin)
  const report = { ...dryPlan(), mode: 'staging-execute', status: 'failed', target: 'https://staging-origin.redacted', controls: { ...controls }, results: [], cleanup: { invoked: false, readback: null }, evidence: [] }
  if (!cleanupAdapter || typeof cleanupAdapter.cleanup !== 'function' || typeof cleanupAdapter.readback !== 'function' || typeof cleanupAdapter.verifyFailureTable !== 'function' || typeof cleanupAdapter.measureCost !== 'function') return incompleteReport(report, 'cleanup-adapter', 'PF-304 must supply cleanup, readback, injected-failure, and cost adapter methods')
  const cleanupTargets = []
  const lifecycleMetrics = []
  const track = async (identity) => { cleanupTargets.push(identity) }
  try {
    const matrix = await validateCurrentMatrix()
    report.results.push(result('contract-and-fixture-matrix', 'passed', `${matrix.cells} cells and ${matrix.failures} failures`))
    const cold = await runLifecycle(target, controls, { fetchFn, onCreated: track }); lifecycleMetrics.push(cold.metrics)
    const warm = await runLifecycle(target, controls, { fetchFn, onCreated: track }); lifecycleMetrics.push(warm.metrics)
    report.evidence.push({ kind: 'cold', ...cold }, { kind: 'warm', ...warm })
    const load = await settleLifecycleBatch(Array.from({ length: LOAD_PLAN.concurrentJobs }, async () => { const item = await runLifecycle(target, controls, { fetchFn, onCreated: track }); lifecycleMetrics.push(item.metrics); return item }))
    report.evidence.push(...load.map((item) => ({ kind: 'load', ...item })))
    const workflowDurations = load.map((item) => item.workflowStartToEndMs).filter(Number.isFinite).sort((a, b) => a - b)
    const p95 = workflowDurations.length === LOAD_PLAN.concurrentJobs ? workflowDurations[Math.ceil(workflowDurations.length * 0.95) - 1] : null
    report.results.push(result('api-r2-d1-workflow-container', 'passed', 'ten full lifecycle runs completed with state, replay, fidelity, and hash joins', { runs: lifecycleMetrics.length }))
    report.results.push(result('cold-warm-observations', 'observed-only', 'measured cold/warm workflow duration; no new PF-303 threshold', { coldMs: cold.workflowStartToEndMs, warmMs: warm.workflowStartToEndMs }))
    if (p95 === null) incompleteReport(report, 'load-backpressure', 'workflow start-to-end timing was unavailable; ADR-007 p95 was not applied')
    else report.results.push(result('load-backpressure', p95 <= LOAD_PLAN.p95WorkflowStartToEndMs ? 'passed' : 'failed', 'eight full lifecycle controls', { completed: load.length, p95WorkflowStartToEndMs: p95 }))
    const failureEvidence = await cleanupAdapter.verifyFailureTable({ origin: target, cleanupTargets, failureIds: matrix.failureIds })
    if (!Array.isArray(failureEvidence)) incompleteReport(report, 'injected-failures', 'PF-304 injected-failure evidence is unavailable')
    const failurePass = failureTablePass(failureEvidence, matrix.failureIds)
    report.evidence.push(...(Array.isArray(failureEvidence) ? failureEvidence.map((item) => ({ kind: 'failure', id: item.id, passed: item.passed === true, state: item.state ?? null, readback: object(item.readback) })) : []))
    report.results.push(result('injected-failures', failurePass ? 'passed' : 'failed', 'adapter supplied five isolated failure/readback proofs', { cases: Array.isArray(failureEvidence) ? failureEvidence.length : 0 }))
    const measuredCost = await cleanupAdapter.measureCost({ origin: target, cleanupTargets, lifecycleMetrics })
    const costMetrics = {
      jobs: lifecycleMetrics.length,
      inputBytes: lifecycleMetrics.reduce((sum, item) => sum + item.inputBytes, 0),
      outputBytes: lifecycleMetrics.reduce((sum, item) => sum + item.outputBytes, 0),
      containerRuntimeMs: lifecycleMetrics.reduce((sum, item) => sum + item.containerRuntimeMs, 0),
      workflowDurationMs: [cold, warm, ...load].reduce((sum, item) => sum + (item.workflowStartToEndMs ?? 0), 0),
      D1Rows: measuredCost?.D1Rows,
      R2ObjectHours: measuredCost?.R2ObjectHours,
      monthlyUsdForecast: measuredCost?.monthlyUsdForecast,
    }
    const costMeasured = Object.values(costMetrics).every((value) => typeof value === 'number' && Number.isFinite(value) && value >= 0)
    report.results.push(result('cost', 'observed-only', 'measured dimensions; USD 250/400/500 actions remain ADR-007 authority', costMetrics))
    const coldWarmMeasured = [cold.workflowStartToEndMs, warm.workflowStartToEndMs].every((value) => typeof value === 'number' && Number.isFinite(value) && value >= 0)
    if (!costMeasured) incompleteReport(report, 'cost-measurement', 'PF-304 cost adapter did not return finite non-negative D1Rows, R2ObjectHours, and monthlyUsdForecast')
    if (!coldWarmMeasured) incompleteReport(report, 'cold-warm-measurement', 'cold/warm Workflow start-to-end timing was unavailable')
    if (p95 !== null && p95 <= LOAD_PLAN.p95WorkflowStartToEndMs && failurePass && costMeasured && coldWarmMeasured) report.status = 'passed'
    else if (report.status !== 'incomplete') report.status = 'failed'
  } catch (error) {
    report.classification.deterministicFailures += 1
    const detail = error instanceof Error ? error.message.slice(0, 160) : 'unknown failure'
    report.results.push(result('lifecycle', 'failed', detail))
    // A failed staging execution still needs a schema-valid, redacted report.
    report.evidence.push({ kind: 'lifecycle-failure', detail })
    if (report.status !== 'incomplete') report.status = 'failed'
  } finally {
    try {
      await cleanupAdapter.cleanup({ origin: target, cleanupTargets })
      report.cleanup.invoked = true
      const readback = await cleanupAdapter.readback({ origin: target, cleanupTargets })
      report.cleanup.readback = { orphanObjects: Number(readback?.orphanObjects), duplicateArtifacts: Number(readback?.duplicateArtifacts), unresolvedJobs: Number(readback?.unresolvedJobs) }
      if (![report.cleanup.readback.orphanObjects, report.cleanup.readback.duplicateArtifacts, report.cleanup.readback.unresolvedJobs].every((value) => Number.isInteger(value) && value === 0)) {
        report.status = 'failed'; report.results.push(result('cleanup-readback', 'failed', 'cleanup readback reported remaining staging residue', report.cleanup.readback))
      } else report.results.push(result('cleanup-readback', 'passed', 'D1/R2 readback reports zero orphans, duplicates, and unresolved jobs', report.cleanup.readback))
    } catch (error) {
      report.status = 'failed'; report.results.push(result('cleanup-readback', 'failed', error instanceof Error ? error.message.slice(0, 160) : 'cleanup adapter failed'))
    }
  }
  return report
}

async function loadCleanupAdapter(origin) {
  const moduleUrl = process.env.PF303_CLEANUP_ADAPTER
  if (!moduleUrl) return null
  const module = await import(moduleUrl)
  return module.createPf303CleanupAdapter?.({ origin }) ?? null
}

async function main() {
  const execute = process.argv.includes('--execute')
  const report = execute
    ? (process.env.PF303_STAGING_ACK === ACKNOWLEDGEMENT ? await executeStaging(process.env.API_BASE, DEFAULT_CONTROLS, { cleanupAdapter: await loadCleanupAdapter(stagingTarget(process.env.API_BASE)) }) : (() => { throw new Error(`--execute requires PF303_STAGING_ACK=${ACKNOWLEDGEMENT}`) })())
    : dryPlan()
  await validateReport(report)
  if (process.env.PF303_REPORT_PATH) await writeFile(process.env.PF303_REPORT_PATH, `${JSON.stringify(report, null, 2)}\n`, { mode: 0o600 })
  console.log(JSON.stringify(report))
  if (report.status !== 'planned' && report.status !== 'passed') process.exitCode = 1
}

if (import.meta.url === new URL(process.argv[1], 'file:').href) main().catch((error) => { console.error(`PF-303 staging suite: ${error.message}`); process.exitCode = 1 })
