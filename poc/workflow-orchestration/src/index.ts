import { WorkflowEntrypoint, type WorkflowEvent, type WorkflowStep } from 'cloudflare:workers';

type Mode = 'success' | 'retry' | 'stuck';
type Payload = { job_id: string; trace_id: string; mode: Mode; delay_ms?: number };

interface Env {
  GDAL_POC: DurableObjectNamespace;
  PF102_DB: D1Database;
  PF102_BUCKET: R2Bucket;
}

const jobId = /^pf103-[a-z0-9-]{1,80}$/;
const traceId = /^pf101-[a-f0-9-]{8,80}$/;
const now = () => new Date().toISOString();
const outputKey = (job: string) => `${job}/output/pf103-proof.json`;

function input(value: unknown): Payload {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('PF103_INVALID_INPUT');
  const parsed = value as Payload;
  if (!jobId.test(parsed.job_id) || !traceId.test(parsed.trace_id) || !['success', 'retry', 'stuck'].includes(parsed.mode ?? '')) throw new Error('PF103_INVALID_INPUT');
  if (parsed.delay_ms !== undefined && (!Number.isInteger(parsed.delay_ms) || parsed.delay_ms < 0 || parsed.delay_ms > 3_000)) throw new Error('PF103_INVALID_INPUT');
  return parsed;
}

async function terminal(env: Env, job: string, state: 'SUCCEEDED' | 'CANCELLED' | 'CLEANED') {
  // The migration trigger writes the single terminal audit row atomically with
  // the only winning RUNNING -> terminal update.
  await env.PF102_DB.prepare(
    "UPDATE pf103_runs SET state = ?, terminal_at = ? WHERE job_id = ? AND state = 'RUNNING'"
  ).bind(state, now(), job).run();
}

export class Pf103Workflow extends WorkflowEntrypoint<Env, Payload> {
  async run(event: WorkflowEvent<Payload>, step: WorkflowStep) {
    const payload = input(event.payload);
    const key = outputKey(payload.job_id);

    await step.do('claim-job', async () => {
      await this.env.PF102_DB.prepare(
        "INSERT OR IGNORE INTO pf103_runs (job_id, workflow_instance_id, trace_id, state, artifact_key, created_at) VALUES (?, ?, ?, 'RUNNING', ?, ?)"
      ).bind(payload.job_id, event.instanceId, payload.trace_id, key, now()).run();
      return { job_id: payload.job_id, trace_id: payload.trace_id };
    });

    await step.do('invoke-private-container', { retries: { limit: 1, delay: '1 second', backoff: 'constant' } }, async (ctx) => {
      await this.env.PF102_DB.prepare(
        'INSERT OR IGNORE INTO pf103_attempts (job_id, step_name, attempt, occurred_at) VALUES (?, ?, ?, ?)'
      ).bind(payload.job_id, 'invoke-private-container', ctx.attempt, now()).run();
      if (payload.mode === 'retry' && ctx.attempt === 1) throw new Error('PF103_RETRY_INJECTED');
      const container = this.env.GDAL_POC.getByName('pf101-singleton');
      const response = await container.fetch(new Request('http://gdal-poc/v1/execute', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-pf101-trace-id': payload.trace_id },
        body: JSON.stringify({ trace_id: payload.trace_id, action: payload.delay_ms ? 'delay' : 'gdal-version', delay_ms: payload.delay_ms, timeout_ms: 3_000 }),
      }));
      if (!response.ok) throw new Error(`PF103_CONTAINER_${response.status}`);
      const body = await response.json() as { trace_id?: string };
      if (body.trace_id !== payload.trace_id) throw new Error('PF103_TRACE_MISMATCH');
      return { trace_id: body.trace_id };
    });

    await step.do('write-artifact', async () => {
      const body = JSON.stringify({ job_id: payload.job_id, trace_id: payload.trace_id, kind: 'pf103-proof' });
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(body));
      const sha256 = [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
      await this.env.PF102_BUCKET.put(key, body, { httpMetadata: { contentType: 'application/json' } });
      await this.env.PF102_DB.prepare(
        'INSERT OR IGNORE INTO pf103_artifacts (job_id, object_key, sha256, trace_id, created_at) VALUES (?, ?, ?, ?, ?)'
      ).bind(payload.job_id, key, sha256, payload.trace_id, now()).run();
      return { key };
    }, {
      rollback: async () => {
        await this.env.PF102_BUCKET.delete(key);
        await terminal(this.env, payload.job_id, 'CANCELLED');
      },
      rollbackConfig: { retries: { limit: 1, delay: '1 second', backoff: 'constant' } },
    });

    if (payload.mode === 'stuck') await step.sleep('fault-stuck-step', '30 seconds');

    await step.do('record-terminal', async () => {
      await terminal(this.env, payload.job_id, 'SUCCEEDED');
      return { state: 'SUCCEEDED', trace_id: payload.trace_id };
    });
    return { job_id: payload.job_id, trace_id: payload.trace_id, state: 'SUCCEEDED' };
  }
}

export default { fetch: () => new Response(null, { status: 404 }) };
