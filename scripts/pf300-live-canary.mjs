#!/usr/bin/env node

import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'

const API_BASE = (process.env.API_BASE ?? 'https://api.projectionfinder.com').replace(/\/$/, '')
const ALLOWED_ORIGIN = 'https://projectionfinder.com'
const FIXTURE_URL = new URL('../fixtures/projectionfinder/vectors/wgs84-mixed-unicode.geojson', import.meta.url)
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-5][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i
const SHA = /^[a-f0-9]{64}$/
const TOKEN_URL = /\/v1\/downloads\/([a-f0-9]{64})$/i
const TERMINAL = new Set(['SUCCEEDED', 'FAILED', 'CANCELLED', 'EXPIRED'])
const POLL_TIMEOUT_MS = boundedNumber(process.env.POLL_TIMEOUT_MS, 120_000, 10_000, 300_000)
const REQUEST_TIMEOUT_MS = boundedNumber(process.env.REQUEST_TIMEOUT_MS, 15_000, 2_000, 60_000)

function boundedNumber(value, fallback, minimum, maximum) {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? Math.min(maximum, Math.max(minimum, parsed)) : fallback
}

function idLabel(value) {
  return typeof value === 'string' && value.length >= 8 ? `${value.slice(0, 8)}...` : 'none'
}

function hashBytes(bytes) {
  return createHash('sha256').update(bytes).digest('hex')
}

function object(value) {
  return value && typeof value === 'object' && !Array.isArray(value) ? value : null
}

function safeCode(body) {
  const value = object(body)?.code
  return typeof value === 'string' && /^[A-Z0-9_]{2,64}$/.test(value) ? value : 'UNSPECIFIED'
}

class CanaryError extends Error {
  constructor(step, status = 0, body = null, state = null) {
    super(step)
    this.step = step
    this.status = status
    this.code = safeCode(body)
    this.state = typeof state === 'string' && /^[A-Z_]{2,32}$/.test(state) ? state : null
  }
}

function fail(step, response, body = null, state = null) {
  throw new CanaryError(step, response?.status ?? 0, body, state)
}

function expect(condition, step, response = null, body = null, state = null) {
  if (!condition) fail(step, response, body, state)
}

async function call(url, init = {}, step) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
  try {
    return await fetch(url, { ...init, redirect: 'manual', signal: controller.signal })
  } catch {
    throw new CanaryError(step)
  } finally {
    clearTimeout(timer)
  }
}

async function json(response, step) {
  let body = null
  try { body = await response.json() } catch { fail(step, response) }
  return body
}

async function api(path, init, step) {
  return call(`${API_BASE}${path}`, {
    ...init,
    headers: { origin: ALLOWED_ORIGIN, ...(init.headers ?? {}) },
  }, step)
}

function bearer(capability) {
  return { authorization: `Bearer ${capability}` }
}

function print(step, values = {}) {
  const fields = [`step=${step}`]
  for (const [key, value] of Object.entries(values)) {
    if (value === undefined || value === null) continue
    fields.push(`${key}=${String(value).replace(/[^A-Za-z0-9_.:-]/g, '')}`)
  }
  console.log(fields.join(' '))
}

async function preflightUpload(url, headers, step) {
  const response = await call(url, {
    method: 'OPTIONS',
    headers: {
      origin: ALLOWED_ORIGIN,
      'access-control-request-method': 'PUT',
      'access-control-request-headers': headers,
    },
  }, step)
  return response
}

async function main() {
  const fixture = new Uint8Array(await readFile(FIXTURE_URL))
  const fixtureSha = hashBytes(fixture)
  const expected = { bytes: fixture.byteLength, sha256: fixtureSha, contentType: 'application/geo+json' }
  print('fixture', { hash: fixtureSha })

  const allowedPreflight = await api('/v1/conversions', {
    method: 'OPTIONS',
    headers: {
      'access-control-request-method': 'POST',
      'access-control-request-headers': 'content-type,authorization,idempotency-key',
    },
  }, 'cors-allowed')
  expect(allowedPreflight.status === 204 && allowedPreflight.headers.get('access-control-allow-origin') === ALLOWED_ORIGIN, 'cors-allowed', allowedPreflight)
  print('cors-allowed', { status: allowedPreflight.status })

  const badOrigin = await call(`${API_BASE}/v1/conversions`, {
    method: 'OPTIONS',
    headers: {
      origin: 'https://not-allowed.invalid',
      'access-control-request-method': 'POST',
      'access-control-request-headers': 'content-type',
    },
  }, 'cors-bad-origin')
  expect(badOrigin.status === 403, 'cors-bad-origin', badOrigin)
  print('cors-bad-origin', { status: badOrigin.status })

  const createResponse = await api('/v1/conversions', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(expected),
  }, 'create')
  const created = await json(createResponse, 'create')
  const createdJob = object(created)?.job
  const upload = object(created)?.upload
  const ownerCapability = created?.ownerCapability
  expect(createResponse.status === 201 && object(created) && object(createdJob) && object(upload), 'create', createResponse, created)
  expect(UUID.test(createdJob.id) && createdJob.state === 'UPLOADING', 'create-shape', createResponse, created, createdJob.state)
  expect(UUID.test(createdJob.artifacts?.[0] ?? '') && typeof ownerCapability === 'string' && SHA.test(ownerCapability), 'create-shape', createResponse, created, createdJob.state)
  expect(typeof upload.url === 'string' && upload.method === 'PUT' && object(upload.expected), 'create-shape', createResponse, created, createdJob.state)
  expect(upload.expected.bytes === expected.bytes && upload.expected.sha256 === expected.sha256 && upload.expected.contentType === expected.contentType, 'create-shape', createResponse, created)
  const jobId = createdJob.id
  const inputArtifactId = createdJob.artifacts[0]
  print('create', { status: createResponse.status, id: idLabel(jobId), artifact: idLabel(inputArtifactId), state: createdJob.state, hash: fixtureSha })

  const peerCreateResponse = await api('/v1/conversions', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(expected),
  }, 'create-peer')
  const peerCreated = await json(peerCreateResponse, 'create-peer')
  const peerJob = object(peerCreated)?.job
  const peerCapability = peerCreated?.ownerCapability
  expect(peerCreateResponse.status === 201 && object(peerJob) && UUID.test(peerJob.id) && typeof peerCapability === 'string' && SHA.test(peerCapability), 'create-peer', peerCreateResponse, peerCreated)
  const crossJobResponse = await api(`/v1/conversions/${jobId}`, {
    method: 'GET',
    headers: bearer(peerCapability),
  }, 'cross-job-owner')
  expect(crossJobResponse.status === 404, 'cross-job-owner', crossJobResponse)
  print('cross-job-owner', { status: crossJobResponse.status, id: idLabel(jobId) })
  if (process.env.CROSS_JOB_ONLY === '1') {
    print('summary', { id: idLabel(jobId), state: 'PASS' })
    return
  }

  const wrongOwner = '0'.repeat(64)
  const wrongOwnerResponse = await api(`/v1/conversions/${jobId}`, {
    method: 'GET',
    headers: bearer(wrongOwner),
  }, 'wrong-owner')
  expect(wrongOwnerResponse.status === 404, 'wrong-owner', wrongOwnerResponse)
  print('wrong-owner', { status: wrongOwnerResponse.status, id: idLabel(jobId) })

  const signedHeaders = upload.headers
  const uploadHeaderNames = Object.keys(signedHeaders).join(',')
  const allowedUploadPreflight = await preflightUpload(upload.url, uploadHeaderNames, 'upload-cors-allowed')
  expect(allowedUploadPreflight.status >= 200 && allowedUploadPreflight.status < 300, 'upload-cors-allowed', allowedUploadPreflight)
  print('upload-cors-allowed', { status: allowedUploadPreflight.status, id: idLabel(jobId) })

  const disallowedUploadPreflight = await preflightUpload(upload.url, `${uploadHeaderNames},x-pf300-disallowed`, 'upload-cors-disallowed')
  expect(disallowedUploadPreflight.status === 403, 'upload-cors-disallowed', disallowedUploadPreflight)
  print('upload-cors-disallowed', { status: disallowedUploadPreflight.status, id: idLabel(jobId) })

  const putResponse = await call(upload.url, {
    method: 'PUT',
    headers: signedHeaders,
    body: fixture,
  }, 'upload')
  expect(putResponse.status >= 200 && putResponse.status < 300, 'upload', putResponse)
  print('upload', { status: putResponse.status, id: idLabel(jobId), hash: fixtureSha })

  const duplicatePut = await call(upload.url, {
    method: 'PUT',
    headers: signedHeaders,
    body: fixture,
  }, 'upload-duplicate')
  expect(duplicatePut.status === 412, 'upload-duplicate', duplicatePut)
  print('upload-duplicate', { status: duplicatePut.status, id: idLabel(jobId) })

  const wrongChecksum = `${fixtureSha.slice(0, -1)}${fixtureSha.endsWith('0') ? '1' : '0'}`
  const badCompleteResponse = await api(`/v1/conversions/${jobId}/upload-complete`, {
    method: 'POST',
    headers: { ...bearer(ownerCapability), 'content-type': 'application/json' },
    body: JSON.stringify({ artifactId: inputArtifactId, bytes: expected.bytes, sha256: wrongChecksum }),
  }, 'complete-checksum-mismatch')
  const badComplete = await json(badCompleteResponse, 'complete-checksum-mismatch')
  expect(badCompleteResponse.status === 409 && safeCode(badComplete) === 'UPLOAD_EXPECTATION_CONFLICT', 'complete-checksum-mismatch', badCompleteResponse, badComplete)
  print('complete-checksum-mismatch', { status: badCompleteResponse.status, id: idLabel(jobId), hash: wrongChecksum })

  const completeResponse = await api(`/v1/conversions/${jobId}/upload-complete`, {
    method: 'POST',
    headers: { ...bearer(ownerCapability), 'content-type': 'application/json' },
    body: JSON.stringify({ artifactId: inputArtifactId, bytes: expected.bytes, sha256: fixtureSha }),
  }, 'complete')
  const complete = await json(completeResponse, 'complete')
  expect(completeResponse.status === 202 && object(complete)?.state === 'READY', 'complete', completeResponse, complete, complete?.state)
  print('complete', { status: completeResponse.status, id: idLabel(jobId), state: complete.state })

  const nonterminalReceipt = await api(`/v1/conversions/${jobId}/receipt`, {
    method: 'GET',
    headers: bearer(ownerCapability),
  }, 'receipt-nonterminal')
  expect(nonterminalReceipt.status === 404, 'receipt-nonterminal', nonterminalReceipt)
  print('receipt-nonterminal', { status: nonterminalReceipt.status, id: idLabel(jobId) })

  const nonterminalDownload = await api(`/v1/conversions/${jobId}/downloads/${inputArtifactId}`, {
    method: 'POST',
    headers: bearer(ownerCapability),
  }, 'download-nonterminal')
  expect(nonterminalDownload.status === 404, 'download-nonterminal', nonterminalDownload)
  print('download-nonterminal', { status: nonterminalDownload.status, artifact: idLabel(inputArtifactId) })

  const inspectionResponse = await api(`/v1/conversions/${jobId}/inspection`, {
    method: 'GET',
    headers: bearer(ownerCapability),
  }, 'inspection')
  const inspection = await json(inspectionResponse, 'inspection')
  expect(inspectionResponse.status === 200 && object(inspection)?.jobId === jobId && object(inspection.input)?.artifactId === inputArtifactId, 'inspection', inspectionResponse, inspection)
  const crs = object(inspection.crs)
  const confirmedSourceCrs = typeof crs?.authority === 'string' ? crs.authority : crs?.candidates?.find((candidate) => typeof candidate?.authority === 'string')?.authority
  expect(typeof confirmedSourceCrs === 'string' && /^[A-Z0-9_]+:[A-Za-z0-9._-]+$/.test(confirmedSourceCrs), 'inspection-crs', inspectionResponse, inspection)
  print('inspection', { status: inspectionResponse.status, id: idLabel(jobId), state: 'NEEDS_CONFIRMATION' })

  const readyStatusResponse = await api(`/v1/conversions/${jobId}`, {
    method: 'GET',
    headers: bearer(ownerCapability),
  }, 'status-confirmation')
  const readyStatus = await json(readyStatusResponse, 'status-confirmation')
  expect(readyStatusResponse.status === 200 && readyStatus.state === 'NEEDS_CONFIRMATION', 'status-confirmation', readyStatusResponse, readyStatus, readyStatus?.state)
  print('status-confirmation', { status: readyStatusResponse.status, id: idLabel(jobId), state: readyStatus.state })

  const idempotencyKey = `pf300-canary-${Date.now()}`
  const submitRequest = {
    version: '1.0',
    jobId,
    inputArtifactId,
    confirmedSourceCrs,
    targetCrs: 'EPSG:3857',
    operations: [{ kind: 'reproject', options: {}, confirmed: true }],
    output: { format: 'geojson', options: {}, package: null, compression: null },
    runtime: 'server',
    cloudConsent: true,
    clientRevision: readyStatus.revision,
    idempotencyKey,
  }
  const submitInit = {
    method: 'POST',
    headers: { ...bearer(ownerCapability), 'content-type': 'application/json', 'idempotency-key': idempotencyKey },
    body: JSON.stringify(submitRequest),
  }
  const submitResponse = await api(`/v1/conversions/${jobId}/submit`, submitInit, 'submit')
  const submitted = await json(submitResponse, 'submit')
  expect(submitResponse.status === 202 && object(submitted)?.state === 'QUEUED', 'submit', submitResponse, submitted, submitted?.state)
  print('submit', { status: submitResponse.status, id: idLabel(jobId), state: submitted.state })

  const replayResponse = await api(`/v1/conversions/${jobId}/submit`, submitInit, 'submit-replay')
  const replay = await json(replayResponse, 'submit-replay')
  expect(replayResponse.status === 202 && replay.id === jobId && !['FAILED', 'CANCELLED', 'EXPIRED'].includes(replay.state), 'submit-replay', replayResponse, replay, replay?.state)
  print('submit-replay', { status: replayResponse.status, id: idLabel(jobId), state: replay.state })

  const conflictRequest = { ...submitRequest, targetCrs: 'EPSG:3395' }
  const conflictResponse = await api(`/v1/conversions/${jobId}/submit`, {
    ...submitInit,
    body: JSON.stringify(conflictRequest),
  }, 'submit-conflict')
  const conflict = await json(conflictResponse, 'submit-conflict')
  expect(conflictResponse.status === 409 && safeCode(conflict) === 'IDEMPOTENCY_CONFLICT', 'submit-conflict', conflictResponse, conflict)
  print('submit-conflict', { status: conflictResponse.status, id: idLabel(jobId) })

  const deadline = Date.now() + POLL_TIMEOUT_MS
  let finalJob = submitted
  while (!TERMINAL.has(finalJob?.state) && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 1_000))
    const statusResponse = await api(`/v1/conversions/${jobId}`, {
      method: 'GET',
      headers: bearer(ownerCapability),
    }, 'poll')
    if (statusResponse.status === 304) continue
    const statusBody = await json(statusResponse, 'poll')
    expect(statusResponse.status === 200 && object(statusBody)?.id === jobId, 'poll', statusResponse, statusBody, statusBody?.state)
    finalJob = statusBody
    print('poll', { status: statusResponse.status, id: idLabel(jobId), state: finalJob.state })
  }
  expect(finalJob?.state === 'SUCCEEDED', 'terminal', null, null, finalJob?.state)

  const receiptResponse = await api(`/v1/conversions/${jobId}/receipt`, {
    method: 'GET',
    headers: bearer(ownerCapability),
  }, 'receipt')
  const receipt = await json(receiptResponse, 'receipt')
  expect(receiptResponse.status === 200 && receipt.jobId === jobId && receipt.outcome === 'succeeded' && Array.isArray(receipt.outputs) && receipt.outputs.length > 0, 'receipt', receiptResponse, receipt)
  const output = object(receipt.outputs[0])
  expect(UUID.test(output?.id ?? '') && SHA.test(output?.sha256 ?? ''), 'receipt-output', receiptResponse, receipt)
  print('receipt', { status: receiptResponse.status, id: idLabel(jobId), artifact: idLabel(output.id), hash: output.sha256 })

  const issueResponse = await api(`/v1/conversions/${jobId}/downloads/${output.id}`, {
    method: 'POST',
    headers: bearer(ownerCapability),
  }, 'download-issue')
  const issue = await json(issueResponse, 'download-issue')
  expect(issueResponse.status === 200 && issue.method === 'GET' && typeof issue.url === 'string', 'download-issue', issueResponse, issue)
  const downloadUrl = new URL(issue.url)
  expect(downloadUrl.origin === new URL(API_BASE).origin, 'download-issue-origin', issueResponse, issue)
  const tokenMatch = downloadUrl.pathname.match(TOKEN_URL)
  expect(tokenMatch, 'download-issue-shape', issueResponse, issue)
  print('download-issue', { status: issueResponse.status, id: idLabel(jobId), artifact: idLabel(output.id) })

  const consumeResponse = await call(downloadUrl, { method: 'GET' }, 'download-consume')
  const downloaded = new Uint8Array(await consumeResponse.arrayBuffer())
  const downloadedSha = hashBytes(downloaded)
  expect(consumeResponse.status === 200 && downloadedSha === output.sha256, 'download-consume', consumeResponse, null)
  print('download-consume', { status: consumeResponse.status, artifact: idLabel(output.id), hash: downloadedSha })

  const replayDownload = await call(downloadUrl, { method: 'GET' }, 'download-replay')
  expect(replayDownload.status === 404, 'download-replay', replayDownload)
  print('download-replay', { status: replayDownload.status, artifact: idLabel(output.id) })
  print('summary', { id: idLabel(jobId), state: 'PASS' })
}

try {
  await main()
} catch (error) {
  const failure = error instanceof CanaryError ? error : new CanaryError('uncaught')
  const fields = { status: failure.status, state: failure.state, id: undefined, artifact: undefined, hash: undefined }
  print(`FAIL-${failure.step}`, fields)
  process.exitCode = 1
}
