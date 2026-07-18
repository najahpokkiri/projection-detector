#!/usr/bin/env node
/*
 * PF-304's privileged staging helper. Invoke only through with-cloudflare.
 * It accepts job identifiers, never owner capabilities, signed URLs, or file bytes.
 */
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'

const ACCOUNT_ID = '273beb17528520d93846cfb8a765b5fa'
const DATABASE_NAME = 'projectionfinder-conversion-staging-jobs'
const BUCKET_NAME = 'projectionfinder-conversion-staging-private'
const WORKER_NAME = 'projectionfinder-conversion-staging'
const CONFIG_URL = new URL('../worker/conversion/wrangler.staging.jsonc', import.meta.url)
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const TERMINAL = new Set(['SUCCEEDED', 'FAILED', 'CANCELLED', 'EXPIRED'])

function fail(code) { throw new Error(code) }
function hash(value) { return createHash('sha256').update(value).digest('hex') }
function placeholders(values) { return values.map(() => '?').join(',') }
function validateJobIds(value) {
  if (!Array.isArray(value) || value.length > 64 || new Set(value).size !== value.length || !value.every((item) => typeof item === 'string' && UUID.test(item))) fail('PF304_JOB_SCOPE_GUARD')
  return value
}

async function stagingConfig() {
  const config = JSON.parse(await readFile(CONFIG_URL, 'utf8'))
  const binding = config.d1_databases?.find((item) => item.database_name === DATABASE_NAME)
  if (config.name !== WORKER_NAME || config.workers_dev !== false || config.vars?.R2_BUCKET_NAME !== BUCKET_NAME || !binding || !UUID.test(binding.database_id) || /^0{8}-0{4}-0{4}-0{4}-0{12}$/.test(binding.database_id)) fail('PF304_STAGING_CONFIG_GUARD')
  return { databaseId: binding.database_id }
}

async function api(path, { method = 'GET', body, query } = {}) {
  if (process.env.CLOUDFLARE_ACCOUNT_ID !== ACCOUNT_ID || !process.env.CLOUDFLARE_API_TOKEN) fail('PF304_CLOUDFLARE_PROFILE_GUARD')
  const url = new URL(`https://api.cloudflare.com/client/v4${path}`)
  for (const [key, value] of Object.entries(query ?? {})) if (value !== undefined) url.searchParams.set(key, String(value))
  const response = await fetch(url, {
    method,
    headers: { authorization: `Bearer ${process.env.CLOUDFLARE_API_TOKEN}`, ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const payload = await response.json().catch(() => null)
  if (!response.ok || !payload?.success) fail(`PF304_CLOUDFLARE_API_${response.status}`)
  return payload
}

async function d1(body) {
  const { databaseId } = await stagingConfig()
  const payload = await api(`/accounts/${ACCOUNT_ID}/d1/database/${databaseId}/query`, { method: 'POST', body })
  const results = Array.isArray(payload.result) ? payload.result : [payload.result]
  return results.flatMap((item) => Array.isArray(item?.results) ? item.results : [])
}

async function r2Objects(prefix) {
  const objects = []
  let cursor
  do {
    const payload = await api(`/accounts/${ACCOUNT_ID}/r2/buckets/${BUCKET_NAME}/objects`, { query: { prefix, per_page: 1000, cursor } })
    objects.push(...(Array.isArray(payload.result) ? payload.result : []))
    cursor = payload.result_info?.is_truncated ? payload.result_info.cursor : undefined
  } while (cursor)
  return objects
}

async function scopedObjects(jobIds) {
  return (await Promise.all(jobIds.map((jobId) => r2Objects(`${jobId}/`)))).flat()
}

async function failureReadback(jobIds) {
  if (!jobIds.length) return { orphanObjects: 0, duplicateArtifacts: 0, unresolvedJobs: 0 }
  const values = placeholders(jobIds)
  const [artifacts, duplicates, unresolved, objects] = await Promise.all([
    d1({ sql: `SELECT object_key FROM conversion_artifacts WHERE job_id IN (${values})`, params: jobIds }),
    d1({ sql: `SELECT COALESCE(SUM(n - 1), 0) AS count FROM (SELECT count(*) AS n FROM conversion_artifacts WHERE job_id IN (${values}) GROUP BY job_id, object_key HAVING count(*) > 1)`, params: jobIds }),
    d1({ sql: `SELECT state FROM conversion_jobs WHERE id IN (${values})`, params: jobIds }),
    scopedObjects(jobIds),
  ])
  const known = new Set(artifacts.map((item) => item.object_key))
  return {
    orphanObjects: objects.filter((item) => !known.has(item.key)).length,
    duplicateArtifacts: Number(duplicates[0]?.count ?? 0),
    unresolvedJobs: unresolved.filter((item) => !TERMINAL.has(item.state)).length,
  }
}

async function cleanupReadback(jobIds) {
  if (!jobIds.length) return { orphanObjects: 0, duplicateArtifacts: 0, unresolvedJobs: 0 }
  const values = placeholders(jobIds)
  const [duplicates, unresolved, pending, objects] = await Promise.all([
    d1({ sql: `SELECT COALESCE(SUM(n - 1), 0) AS count FROM (SELECT count(*) AS n FROM conversion_artifacts WHERE job_id IN (${values}) GROUP BY job_id, object_key HAVING count(*) > 1)`, params: jobIds }),
    d1({ sql: `SELECT state FROM conversion_jobs WHERE id IN (${values})`, params: jobIds }),
    d1({ sql: `SELECT count(*) AS count FROM conversion_cleanup_obligations WHERE job_id IN (${values}) AND state != 'COMPLETED'`, params: jobIds }),
    scopedObjects(jobIds),
  ])
  return {
    orphanObjects: objects.length,
    duplicateArtifacts: Number(duplicates[0]?.count ?? 0),
    unresolvedJobs: unresolved.filter((item) => !TERMINAL.has(item.state)).length + Number(pending[0]?.count ?? 0),
  }
}

async function completeCleanupObligations(jobIds) {
  if (!jobIds.length) return
  const values = placeholders(jobIds)
  const obligations = await d1({ sql: `SELECT id FROM conversion_cleanup_obligations WHERE job_id IN (${values}) AND state = 'PENDING'`, params: jobIds })
  for (const { id } of obligations) {
    const now = new Date()
    const completedAt = now.toISOString()
    const expiresAt = new Date(now.getTime() + 5 * 60_000).toISOString()
    const owner = hash(`pf304-staging-cleanup-owner:${id}:${completedAt}`)
    const token = hash(`pf304-staging-cleanup-token:${id}:${completedAt}`)
    await d1({ batch: [
      { sql: "UPDATE conversion_cleanup_obligations SET state = 'CLAIMED', claim_revision = claim_revision + 1, claim_owner_hash = ?, claim_token_hash = ?, claim_expires_at = ? WHERE id = ? AND state = 'PENDING'", params: [owner, token, expiresAt, id] },
      { sql: 'INSERT INTO conversion_cleanup_claims (obligation_id, claim_revision, claim_owner_hash, claim_token_hash, claimed_at, lease_expires_at) SELECT id, claim_revision, claim_owner_hash, claim_token_hash, ?, claim_expires_at FROM conversion_cleanup_obligations WHERE id = ? AND state = \'CLAIMED\' AND claim_token_hash = ?', params: [completedAt, id, token] },
      { sql: "UPDATE conversion_cleanup_obligations SET state = 'COMPLETED', completed_at = ? WHERE id = ? AND state = 'CLAIMED' AND claim_token_hash = ?", params: [completedAt, id, token] },
    ] })
  }
}

async function cleanup(jobIds) {
  const initial = await failureReadback(jobIds)
  if (initial.unresolvedJobs !== 0) fail('PF304_CLEANUP_REQUIRES_TERMINAL_JOBS')
  const objects = await scopedObjects(jobIds)
  for (let offset = 0; offset < objects.length; offset += 1000) {
    const keys = objects.slice(offset, offset + 1000).map((item) => item.key)
    if (keys.length) await api(`/accounts/${ACCOUNT_ID}/r2/buckets/${BUCKET_NAME}/objects`, { method: 'DELETE', body: keys })
  }
  await completeCleanupObligations(jobIds)
  return cleanupReadback(jobIds)
}

async function lifecycle(jobIds) {
  if (!jobIds.length) return { jobs: 0, attempts: 0, succeeded: 0 }
  const values = placeholders(jobIds)
  const [jobs, attempts] = await Promise.all([
    d1({ sql: `SELECT state FROM conversion_jobs WHERE id IN (${values})`, params: jobIds }),
    d1({ sql: `SELECT job_id, count(*) AS count FROM conversion_job_attempts WHERE job_id IN (${values}) GROUP BY job_id`, params: jobIds }),
  ])
  return { jobs: jobs.length, attempts: attempts.reduce((total, item) => total + Number(item.count), 0), succeeded: jobs.filter((item) => item.state === 'SUCCEEDED').length }
}

async function cost(jobIds) {
  if (!jobIds.length) return { D1Rows: 0, R2ObjectHours: 0, monthlyUsdForecast: 0 }
  const values = placeholders(jobIds)
  const tables = ['conversion_jobs', 'conversion_job_attempts', 'conversion_artifacts', 'conversion_cleanup_obligations', 'conversion_cleanup_claims', 'conversion_job_transitions', 'conversion_upload_expectations', 'conversion_download_issuances', 'conversion_execution_plans', 'conversion_attempt_failures']
  const rows = await d1({ batch: tables.map((table) => {
    const scope = table === 'conversion_jobs'
      ? `id IN (${values})`
      : table === 'conversion_cleanup_claims'
        ? `obligation_id IN (SELECT id FROM conversion_cleanup_obligations WHERE job_id IN (${values}))`
        : `job_id IN (${values})`
    return { sql: `SELECT count(*) AS count FROM ${table} WHERE ${scope}`, params: jobIds }
  }) })
  const now = Date.now()
  const objects = await scopedObjects(jobIds)
  const objectHours = objects.reduce((total, item) => total + Math.max(0, now - Date.parse(item.last_modified ?? '')) / 3_600_000, 0)
  // This is a measured current-stage storage forecast only. It deliberately excludes
  // product entitlement, egress, and future traffic; PF-304 records those separately.
  const stageStorageUsd = objects.reduce((total, item) => total + Number(item.size ?? 0), 0) / (1024 ** 3) * 0.015
  return { D1Rows: rows.reduce((total, item) => total + Number(item.count ?? 0), 0), R2ObjectHours: objectHours, monthlyUsdForecast: stageStorageUsd }
}

async function main() {
  let source = ''
  for await (const chunk of process.stdin) source += chunk
  const input = JSON.parse(source)
  const jobIds = validateJobIds(input.jobIds ?? [])
  const action = input.action
  let result
  if (action === 'failure-readback') result = await failureReadback(jobIds)
  else if (action === 'cleanup-readback') result = await cleanupReadback(jobIds)
  else if (action === 'cleanup') result = await cleanup(jobIds)
  else if (action === 'lifecycle') result = await lifecycle(jobIds)
  else if (action === 'cost') result = await cost(jobIds)
  else fail('PF304_ACTION_GUARD')
  console.log(JSON.stringify(result))
}

main().catch((error) => { console.error(error instanceof Error ? error.message : 'PF304_MANAGEMENT_FAILED'); process.exitCode = 1 })
