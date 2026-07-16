import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { AwsClient } from '../private-job-storage/vendor/aws4fetch.mjs';

const ROOT = new URL('.', import.meta.url).pathname;
const WRAPPER = '/usr/local/bin/with-cloudflare';
const ACCOUNT = process.env.CLOUDFLARE_ACCOUNT_ID;
const TOKEN = process.env.CLOUDFLARE_API_TOKEN;
const WORKFLOW = 'projectionfinder-poc-pf103-workflow';
const WORKER = 'projectionfinder-poc-pf103-workflow-orchestration';
const DB = 'projectionfinder-poc-pf102-jobs';
const migration = new URL('./migrations/0001_pf103_orchestration.sql', import.meta.url).pathname;
const runSuffix = Date.now().toString(36);
const observed = { instances: {}, counts: null, throughput: null, cleanup: null };

if (!ACCOUNT || !TOKEN) throw new Error('PF103_CLOUDFLARE_PROFILE_UNAVAILABLE');

function command(args, { input } = {}) {
  try {
    return execFileSync(WRAPPER, args, { cwd: ROOT, input, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] });
  } catch (error) {
    const detail = String(error.stderr || error.stdout || '').replace(/[A-Za-z0-9_-]{24,}/g, '[REDACTED]');
    throw new Error(`PF103_CLOUDFLARE_COMMAND_FAILED ${args.slice(0, 4).join(' ')} ${detail.slice(0, 240)}`);
  }
}

function wrangler(args, options) {
  return command(['npx', 'wrangler', ...args], options);
}

async function api(path, init = {}) {
  const response = await fetch(`https://api.cloudflare.com/client/v4/accounts/${ACCOUNT}${path}`, {
    ...init,
    headers: { authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json', ...(init.headers ?? {}) },
  });
  const body = await response.json();
  if (!response.ok || !body.success) throw new Error(`PF103_API_${response.status}_${body.errors?.[0]?.code ?? 'UNKNOWN'}`);
  return body.result;
}

async function apiProbe(path) {
  const response = await fetch(`https://api.cloudflare.com/client/v4/accounts/${ACCOUNT}${path}`, {
    headers: { authorization: `Bearer ${TOKEN}` },
  });
  let body = null;
  try { body = await response.json(); } catch { /* a missing resource is the expected cleanup result */ }
  return { status: response.status, code: body?.errors?.[0]?.code ?? null };
}

async function create(id, params) {
  return api(`/workflows/${WORKFLOW}/instances`, { method: 'POST', body: JSON.stringify({ id, params }) });
}

async function status(id) {
  return api(`/workflows/${WORKFLOW}/instances/${id}`);
}

async function statusProbe(id) {
  const response = await fetch(`https://api.cloudflare.com/client/v4/accounts/${ACCOUNT}/workflows/${WORKFLOW}/instances/${id}`, {
    headers: { authorization: `Bearer ${TOKEN}` },
  });
  const body = await response.json();
  const code = body.errors?.[0]?.code ?? null;
  if ((response.status === 404 && code === 10400) || (response.status === 500 && code === 10001)) {
    return { unavailable: true, status: response.status, code };
  }
  if (!response.ok || !body.success) throw new Error(`PF103_API_${response.status}_${body.errors?.[0]?.code ?? 'UNKNOWN'}`);
  return { unavailable: false, result: body.result };
}

async function waitFor(id, wanted, timeoutMs = 90_000, { tolerateInitialMissing = false } = {}) {
  const deadline = Date.now() + timeoutMs;
  const observedStatuses = [];
  const initialProbeRetries = { missing404: 0, internal500: 0 };
  let seen = false;
  while (Date.now() < deadline) {
    const probe = tolerateInitialMissing && !seen ? await statusProbe(id) : { unavailable: false, result: await status(id) };
    if (probe.unavailable) {
      if (probe.status === 404) initialProbeRetries.missing404 += 1;
      if (probe.status === 500) initialProbeRetries.internal500 += 1;
      await sleep(500);
      continue;
    }
    const current = probe.result;
    seen = true;
    if (observedStatuses.at(-1) !== current.status) observedStatuses.push(current.status);
    if (wanted.includes(current.status)) {
      return { ...current, observedStatuses, initialProbeRetries };
    }
    if (['errored', 'terminated'].includes(current.status) && !wanted.includes(current.status)) {
      throw new Error(`PF103_UNEXPECTED_TERMINAL_${current.status.toUpperCase()}`);
    }
    await sleep(500);
  }
  throw new Error(`PF103_WAIT_TIMEOUT_${id}`);
}

function sql(value) {
  const output = wrangler(['d1', 'execute', DB, '--remote', '--json', '--command', value]);
  const start = output.indexOf('[');
  if (start < 0) throw new Error('PF103_D1_JSON_MISSING');
  return JSON.parse(output.slice(start));
}

function sqlFile(file) {
  return wrangler(['d1', 'execute', DB, '--remote', '--file', file]);
}

const aws = new AwsClient({
  accessKeyId: process.env.R2_ACCESS_KEY_ID,
  secretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
  service: 's3', region: 'auto', retries: 0,
});
const bucketUrl = new URL(`projectionfinder-poc-pf102-private/`, process.env.S3_ENDPOINT_URL);
async function signed(url, init) {
  return fetch(await aws.sign(url, { ...init, aws: { signQuery: true, service: 's3', region: 'auto', allHeaders: true } }));
}
async function objectMissing(key) {
  const response = await signed(new URL(key, bucketUrl), { method: 'HEAD' });
  return response.status === 404;
}
async function waitForObject(key, timeoutMs = 30_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (!await objectMissing(key)) return true;
    await sleep(250);
  }
  throw new Error('PF103_ARTIFACT_WAIT_TIMEOUT');
}
async function deleteObject(key) {
  const response = await signed(new URL(key, bucketUrl), { method: 'DELETE' });
  if (![204, 404].includes(response.status)) throw new Error(`PF103_R2_DELETE_${response.status}`);
}

async function prefixedObjectCount() {
  const url = new URL('projectionfinder-poc-pf102-private?list-type=2&prefix=pf103-', process.env.S3_ENDPOINT_URL);
  const response = await signed(url, { method: 'GET' });
  if (!response.ok) throw new Error(`PF103_R2_LIST_${response.status}`);
  return ((await response.text()).match(/<Key>/g) ?? []).length;
}

function payload(job, mode = 'success', delay_ms) {
  return { job_id: job, trace_id: `pf101-${createHash('sha256').update(job).digest('hex').slice(0, 32)}`, mode, ...(delay_ms ? { delay_ms } : {}) };
}

async function cleanup(jobs) {
  for (const job of jobs) await deleteObject(`${job}/output/pf103-proof.json`);
  sql('DROP TABLE IF EXISTS pf103_attempts; DROP TABLE IF EXISTS pf103_transitions; DROP TABLE IF EXISTS pf103_artifacts; DROP TABLE IF EXISTS pf103_runs;');
  let workerDeleted = false;
  let workflowDeleted = false;
  try { wrangler(['delete', WORKER, '--force']); workerDeleted = true; } catch { /* verify absence below */ }
  try { wrangler(['workflows', 'delete', WORKFLOW]); workflowDeleted = true; } catch { /* verify absence below */ }
  const workerProbe = await apiProbe(`/workers/scripts/${WORKER}/settings`);
  const workflowProbe = await apiProbe(`/workflows/${WORKFLOW}`);
  const tableRows = sql("SELECT name FROM sqlite_master WHERE type='table' AND name LIKE 'pf103_%'");
  const remainingObjects = await prefixedObjectCount();
  if (workerProbe.status !== 404 || workflowProbe.status !== 404 || tableRows[0]?.results?.length !== 0 || remainingObjects !== 0) {
    throw new Error('PF103_CLEANUP_VERIFICATION_FAILED');
  }
  observed.cleanup = {
    pf103WorkerDeleteCommandAccepted: workerDeleted,
    pf103WorkflowDeleteCommandAccepted: workflowDeleted,
    workerProbe,
    workflowProbe,
    r2ProofObjectsDeleted: jobs.length,
    remainingPf103Objects: remainingObjects,
    remainingPf103Tables: tableRows[0]?.results?.length ?? null,
  };
}

const jobs = [];
let proofFailure = null;
try {
  // Each Cloudflare CLI/API operation in this harness runs under with-cloudflare.
  console.log('PF103_STAGE=d1-migration');
  sqlFile(migration);
  console.log('PF103_STAGE=deploy');
  wrangler(['deploy', '--config', 'wrangler.jsonc']);
  console.log('PF103_STAGE=success-replay');

  const success = `pf103-success-${runSuffix}`; jobs.push(success);
  const successInstance = await create(success, payload(success));
  observed.instances.success = await waitFor(successInstance.id, ['complete'], 90_000, { tolerateInitialMissing: true });
  observed.instances.success.jobId = success;
  const replayInstance = await create(success, payload(success));
  if (replayInstance.id === successInstance.id) throw new Error('PF103_REPLAY_INSTANCE_NOT_DISTINCT');
  observed.instances.replay = await waitFor(replayInstance.id, ['complete'], 90_000, { tolerateInitialMissing: true });
  observed.instances.replay.jobId = success;
  observed.instances.replay.replaysCloudflareInstanceId = successInstance.id;

  const retry = `pf103-retry-${runSuffix}`; jobs.push(retry);
  console.log('PF103_STAGE=retry');
  const retryInstance = await create(retry, payload(retry, 'retry'));
  observed.instances.retry = await waitFor(retryInstance.id, ['complete'], 90_000, { tolerateInitialMissing: true });
  observed.instances.retry.jobId = retry;

  const stuck = `pf103-stuck-${runSuffix}`; jobs.push(stuck);
  console.log('PF103_STAGE=stuck-cancel');
  const stuckInstance = await create(stuck, payload(stuck, 'stuck'));
  await waitForObject(`${stuck}/output/pf103-proof.json`);
  await api(`/workflows/${WORKFLOW}/instances/${stuckInstance.id}/status`, { method: 'PATCH', body: JSON.stringify({ status: 'terminate', rollback: true }) });
  observed.instances.stuck = await waitFor(stuckInstance.id, ['terminated']);
  observed.instances.stuck.jobId = stuck;
  observed.instances.stuck_artifact_present_before_termination = true;
  observed.instances.stuck_artifact_removed = await objectMissing(`${stuck}/output/pf103-proof.json`);

  const concurrent = Array.from({ length: 8 }, (_, index) => `pf103-load-${runSuffix}-${index}`); jobs.push(...concurrent);
  console.log('PF103_STAGE=throughput');
  const launchedAt = Date.now();
  const loadInstances = await Promise.all(concurrent.map(async (job) => ({ job, instance: await create(job, payload(job, 'success', 100)) })));
  const loaded = await Promise.all(loadInstances.map(async ({ job, instance }) => ({
    ...await waitFor(instance.id, ['complete'], 90_000, { tolerateInitialMissing: true }),
    jobId: job,
  })));
  const wallMs = Date.now() - launchedAt;
  const durations = loaded.map((row) => Date.parse(row.ended_on ?? row.end) - Date.parse(row.started_on ?? row.start)).sort((a, b) => a - b);
  observed.throughput = {
    parallelInstances: concurrent.length,
    requestedDelayMs: 100,
    wallMs,
    completed: loaded.length,
    backpressureObserved: loaded.filter((row) => row.observedStatuses.some((value) => value === 'queued' || value === 'waiting')).length,
    p95InstanceMs: durations[Math.ceil(durations.length * 0.95) - 1],
  };

  const result = sql("SELECT (SELECT COUNT(*) FROM pf103_artifacts) AS artifacts, (SELECT COUNT(*) FROM pf103_transitions WHERE state = 'SUCCEEDED') AS succeeded, (SELECT COUNT(*) FROM pf103_transitions WHERE state = 'CANCELLED') AS cancelled, (SELECT COUNT(*) FROM pf103_attempts WHERE job_id LIKE 'pf103-retry-%') AS retry_attempts, (SELECT COUNT(*) FROM pf103_artifacts WHERE job_id LIKE 'pf103-success-%') AS replay_artifacts, (SELECT COUNT(*) FROM pf103_transitions WHERE job_id LIKE 'pf103-success-%' AND state = 'SUCCEEDED') AS replay_terminal;");
  observed.counts = result[0]?.results?.[0] ?? null;
  if (observed.counts?.retry_attempts !== 2 || observed.counts?.replay_artifacts !== 1 || observed.counts?.replay_terminal !== 1 || observed.counts?.cancelled !== 1 || !observed.instances.stuck_artifact_removed) throw new Error('PF103_INVARIANT_FAILED');
  console.log(JSON.stringify({ pf103: 'live-proof-pass', observed }, null, 2));
} catch (error) {
  proofFailure = error;
  console.log(JSON.stringify({ pf103: 'live-proof-failed', code: String(error.message).slice(0, 160) }, null, 2));
} finally {
  try {
    await cleanup(jobs);
    console.log(JSON.stringify({ pf103: 'cleanup-complete', cleanup: observed.cleanup }, null, 2));
  } catch (error) {
    console.log(JSON.stringify({ pf103: 'cleanup-failed', code: 'PF103_CLEANUP_FAILED' }, null, 2));
    if (!proofFailure) throw error;
  }
}
if (proofFailure) throw proofFailure;
