/* PF-304's explicit PF-303 cleanup and readback adapter. */
import { createHash } from 'node:crypto'
import { spawn } from 'node:child_process'

const root = new URL('..', import.meta.url)
const management = new URL('./pf304-staging-management.mjs', import.meta.url)
const wrapper = '/usr/local/bin/with-cloudflare'
const STAGING_ORIGIN = 'https://api.staging.projectionfinder.com'
const USER_ORIGIN = 'https://projectionfinder.com'
const CLEANUP_ACK = 'PF304_STAGING_CLEANUP_V1'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const OWNER_CAPABILITY = /^[a-f0-9]{64}$/

const hash = (bytes) => createHash('sha256').update(bytes).digest('hex')
const markerTiff = (marker) => {
  const data = Buffer.from(`${marker}\0`); const bytes = Buffer.alloc(26)
  bytes.write('II'); bytes.writeUInt16LE(42, 2); bytes.writeUInt32LE(8, 4); bytes.writeUInt16LE(1, 8); bytes.writeUInt16LE(270, 10); bytes.writeUInt16LE(2, 12); bytes.writeUInt32LE(data.length, 14); bytes.writeUInt32LE(26, 18)
  return Buffer.concat([bytes, data])
}
function exactOrigin(origin) { if (origin !== STAGING_ORIGIN) throw new Error('PF304_STAGING_ORIGIN_GUARD') }
function targets(values) {
  const result = values.filter((item) => item && typeof item.jobId === 'string' && UUID.test(item.jobId))
  if (new Set(result.map((item) => item.jobId)).size !== result.length) throw new Error('PF304_TARGET_DEDUP_GUARD')
  return result
}
function redactTargets(values) { return targets(values).map(({ jobId }) => jobId) }
function ownedTargets(values) { return targets(values).filter((item) => typeof item.ownerCapability === 'string' && OWNER_CAPABILITY.test(item.ownerCapability)) }
function managementCall(action, jobIds) {
  return new Promise((resolve, reject) => {
    const child = spawn(wrapper, [process.execPath, management.pathname], { cwd: root, stdio: ['pipe', 'pipe', 'pipe'] })
    let stdout = ''; let stderr = ''
    child.stdout.on('data', (chunk) => { stdout += chunk })
    child.stderr.on('data', (chunk) => { stderr += chunk })
    child.on('error', () => reject(new Error('PF304_MANAGEMENT_START_FAILED')))
    child.on('close', (status) => {
      if (status !== 0) return reject(new Error((stderr.match(/PF304_[A-Z0-9_]+/g)?.at(-1)) ?? 'PF304_MANAGEMENT_FAILED'))
      const line = stdout.split('\n').map((item) => item.trim()).filter((item) => item.startsWith('{')).at(-1)
      try { resolve(JSON.parse(line ?? '')) } catch { reject(new Error('PF304_MANAGEMENT_OUTPUT_INVALID')) }
    })
    child.stdin.end(`${JSON.stringify({ action, jobIds })}\n`)
  })
}
async function apiJson(origin, path, init) {
  const response = await fetch(`${origin}${path}`, { ...init, headers: { origin: USER_ORIGIN, ...(init.headers ?? {}) } })
  const body = await response.json().catch(() => null)
  return { response, body }
}
async function cancelTrackedJobs(origin, cleanupTargets) {
  for (const { jobId, ownerCapability } of ownedTargets(cleanupTargets)) {
    const response = await fetch(`${origin}/v1/conversions/${jobId}/cancel`, {
      method: 'POST',
      headers: { origin: USER_ORIGIN, authorization: `Bearer ${ownerCapability}` },
    })
    // A terminal job returns 409; an owned nonterminal job must be cancelled.
    if (response.status !== 202 && response.status !== 409) throw new Error('PF304_CANCEL_TRACKED_JOB_FAILED')
  }
}
async function timeoutFailure(origin, failureTargets) {
  const bytes = markerTiff('PF203_TEST_DELAY')
  const create = await apiJson(origin, '/v1/conversions', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ bytes: bytes.byteLength, sha256: hash(bytes), contentType: 'image/tiff' }) })
  const jobId = create.body?.job?.id; const ownerCapability = create.body?.ownerCapability; const inputArtifactId = create.body?.job?.artifacts?.[0]
  if (create.response.status !== 201 || !UUID.test(jobId ?? '') || typeof ownerCapability !== 'string' || !UUID.test(inputArtifactId ?? '')) return { observed: false, state: null }
  failureTargets.push({ jobId, ownerCapability, inputArtifactId })
  const uploaded = await fetch(create.body.upload.url, { method: 'PUT', headers: create.body.upload.headers, body: bytes })
  if (!uploaded.ok) return { observed: false, state: null }
  const auth = { authorization: `Bearer ${ownerCapability}` }
  const complete = await apiJson(origin, `/v1/conversions/${jobId}/upload-complete`, { method: 'POST', headers: { ...auth, 'content-type': 'application/json' }, body: JSON.stringify({ artifactId: inputArtifactId, bytes: bytes.byteLength, sha256: hash(bytes) }) })
  if (complete.response.status !== 202) return { observed: false, state: null }
  const inspection = await apiJson(origin, `/v1/conversions/${jobId}/inspection`, { method: 'GET', headers: auth })
  const status = await apiJson(origin, `/v1/conversions/${jobId}`, { method: 'GET', headers: auth })
  return { observed: inspection.response.status >= 500 && status.body?.state === 'FAILED', state: typeof status.body?.state === 'string' ? status.body.state : null }
}

export function createPf303CleanupAdapter({ origin }) {
  exactOrigin(origin)
  const failureTargets = []
  const allTargets = (cleanupTargets) => targets([...cleanupTargets, ...failureTargets])
  const witness = async (cleanupTargets) => managementCall('failure-readback', redactTargets(allTargets(cleanupTargets)))
  return {
    async cleanup({ cleanupTargets }) {
      if (process.env.PF304_CLEANUP_ACK !== CLEANUP_ACK) throw new Error(`PF304 cleanup requires PF304_CLEANUP_ACK=${CLEANUP_ACK}`)
      await cancelTrackedJobs(origin, cleanupTargets)
      const readback = await managementCall('cleanup', redactTargets(allTargets(cleanupTargets)))
      if (Object.values(readback).some((value) => value !== 0)) throw new Error('PF304_CLEANUP_RESIDUE')
    },
    async readback({ cleanupTargets }) { return managementCall('cleanup-readback', redactTargets(allTargets(cleanupTargets))) },
    async measureCost({ cleanupTargets }) { return managementCall('cost', redactTargets(allTargets(cleanupTargets))) },
    async verifyFailureTable({ cleanupTargets, failureIds }) {
      const byId = new Map()
      const lifecycle = await managementCall('lifecycle', redactTargets(targets(cleanupTargets)))
      const duplicateReadback = await witness(cleanupTargets)
      byId.set('duplicate-submit', { id: 'duplicate-submit', passed: lifecycle.jobs === 10 && lifecycle.succeeded === 10 && lifecycle.attempts === 10 && Object.values(duplicateReadback).every((value) => value === 0), state: 'SUCCEEDED', readback: duplicateReadback })
      const oversized = await apiJson(origin, '/v1/conversions', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ bytes: 16 * 1024 * 1024 + 1, sha256: hash('pf304-oversized'), contentType: 'application/geo+json' }) })
      const resourceReadback = await witness(cleanupTargets)
      byId.set('resource-denial', { id: 'resource-denial', passed: oversized.response.status === 400 && Object.values(resourceReadback).every((value) => value === 0), state: null, readback: resourceReadback })
      const timeout = await timeoutFailure(origin, failureTargets)
      const timeoutReadback = await witness(cleanupTargets)
      byId.set('container-timeout', { id: 'container-timeout', passed: timeout.observed && Object.values(timeoutReadback).every((value) => value === 0), state: timeout.state, readback: timeoutReadback })
      // These races must be witnessed at RUNNING/VALIDATING. PF-304 does not turn an
      // unobserved race into a passing row; the live suite reports it as failed.
      const unavailable = await witness(cleanupTargets)
      byId.set('late-success-after-cancel', { id: 'late-success-after-cancel', passed: false, state: null, readback: unavailable })
      byId.set('tampered-output', { id: 'tampered-output', passed: false, state: null, readback: unavailable })
      return failureIds.map((id) => byId.get(id) ?? { id, passed: false, state: null, readback: unavailable })
    },
  }
}

export const PF304_CLEANUP_ACK = CLEANUP_ACK
