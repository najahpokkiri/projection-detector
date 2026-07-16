import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';

export const RETENTION = Object.freeze({
  successfulInputMs: 2 * 60 * 60 * 1000,
  failedOrAbandonedInputMs: 24 * 60 * 60 * 1000,
  jobOutputReceiptCapabilityMs: 72 * 60 * 60 * 1000,
  issuanceMs: 10 * 60 * 1000,
});

export const sha256 = (value) => createHash('sha256').update(value).digest('hex');

function capability() {
  return randomBytes(32).toString('base64url');
}

function equalHash(actual, expected) {
  const left = Buffer.from(actual, 'hex');
  const right = Buffer.from(expected, 'hex');
  return left.length === right.length && timingSafeEqual(left, right);
}

/**
 * In-memory POC of the D1 rows and private R2 object catalogue.  It models
 * the control-plane invariant, rather than exposing an HTTP surface: raw
 * bearer capabilities never enter persistent rows or diagnostic output.
 */
export class PrivateJobStorage {
  constructor({ now = () => Date.now() } = {}) {
    this.now = now;
    this.jobs = new Map();
    this.artifacts = new Map();
    this.objects = new Map();
    this.issuances = new Map();
    this.multipart = new Map();
    this.transitions = [];
  }

  createJob({ expectedBytes, expectedSha256, contentType }) {
    if (!Number.isInteger(expectedBytes) || expectedBytes < 1) throw new Error('invalid expected bytes');
    if (!/^[a-f0-9]{64}$/.test(expectedSha256)) throw new Error('invalid expected sha256');
    if (!contentType || contentType.length > 127) throw new Error('invalid content type');
    const id = randomUUID();
    const ownerCapability = capability();
    const createdAt = this.now();
    const job = {
      id,
      ownerCapabilityHash: sha256(ownerCapability),
      state: 'UPLOADING',
      createdAt,
      expiresAt: createdAt + RETENTION.jobOutputReceiptCapabilityMs,
      expectedBytes,
      expectedSha256,
      contentType,
      cleanupLeaseAt: null,
    };
    this.jobs.set(id, job);
    this.transitions.push({ jobId: id, state: job.state, at: createdAt });
    return { id, ownerCapability, expiresAt: job.expiresAt };
  }

  issueUpload(jobId, ownerCapability) {
    const job = this.#ownedJob(jobId, ownerCapability);
    this.#assertActive(job);
    if (job.state !== 'UPLOADING') throw new Error('upload is not issuable');
    const key = `${job.id}/input/source.bin`;
    return this.#issue({ job, key, method: 'PUT', purpose: 'upload', expected: {
      bytes: job.expectedBytes,
      sha256: job.expectedSha256,
      contentType: job.contentType,
    } });
  }

  receiveDirectPut(issuanceId, { body, contentType }) {
    const issuance = this.#issuance(issuanceId, 'PUT', 'upload');
    const bytes = Buffer.byteLength(body);
    const hash = sha256(body);
    if (bytes !== issuance.expected.bytes || hash !== issuance.expected.sha256 || contentType !== issuance.expected.contentType) {
      throw new Error('upload integrity mismatch');
    }
    this.objects.set(issuance.key, { body: Buffer.from(body), bytes, sha256: hash, contentType, jobId: issuance.jobId });
    issuance.usedAt = this.now();
  }

  completeUpload(jobId, ownerCapability) {
    const job = this.#ownedJob(jobId, ownerCapability);
    this.#assertActive(job);
    const key = `${job.id}/input/source.bin`;
    const object = this.objects.get(key);
    if (!object || object.bytes !== job.expectedBytes || object.sha256 !== job.expectedSha256 || object.contentType !== job.contentType) {
      throw new Error('uploaded object head did not match expected metadata');
    }
    this.#artifact(job, { id: 'input', key, role: 'input', expiresAt: Math.min(job.expiresAt, this.now() + RETENTION.successfulInputMs) });
    this.#transition(job, 'READY');
  }

  publishOutput(jobId, ownerCapability, body, contentType = 'application/geo+json') {
    const job = this.#ownedJob(jobId, ownerCapability);
    this.#assertActive(job);
    if (job.state !== 'READY') throw new Error('output cannot be published before validation-ready state');
    const key = `${job.id}/output/result.geojson`;
    const value = Buffer.from(body);
    this.objects.set(key, { body: value, bytes: value.length, sha256: sha256(value), contentType, jobId: job.id });
    this.#artifact(job, { id: 'output', key, role: 'output', expiresAt: job.expiresAt });
    this.#transition(job, 'SUCCEEDED');
  }

  fail(jobId, ownerCapability) {
    const job = this.#ownedJob(jobId, ownerCapability);
    this.#assertActive(job);
    const artifact = this.artifacts.get(`${job.id}:input`);
    if (artifact) artifact.expiresAt = Math.min(job.expiresAt, this.now() + RETENTION.failedOrAbandonedInputMs);
    this.#transition(job, 'FAILED');
  }

  issueDownload(jobId, ownerCapability, artifactId = 'output') {
    const job = this.#ownedJob(jobId, ownerCapability);
    this.#assertActive(job);
    if (job.state !== 'SUCCEEDED') throw new Error('download is unavailable');
    const artifact = this.artifacts.get(`${job.id}:${artifactId}`);
    if (!artifact || artifact.expiresAt <= this.now()) throw new Error('artifact is unavailable');
    return this.#issue({ job, key: artifact.key, method: 'GET', purpose: 'download' });
  }

  receiveDirectGet(issuanceId) {
    const issuance = this.#issuance(issuanceId, 'GET', 'download');
    const object = this.objects.get(issuance.key);
    if (!object) throw new Error('object is unavailable');
    issuance.usedAt = this.now();
    return Buffer.from(object.body);
  }

  startMultipart(jobId, ownerCapability) {
    const job = this.#ownedJob(jobId, ownerCapability);
    this.#assertActive(job);
    const id = randomUUID();
    this.multipart.set(id, { id, jobId, key: `${job.id}/input/source.bin`, startedAt: this.now() });
    return id;
  }

  abortMultipart(uploadId, jobId, ownerCapability) {
    this.#ownedJob(jobId, ownerCapability);
    const upload = this.multipart.get(uploadId);
    if (!upload || upload.jobId !== jobId) throw new Error('multipart upload is unavailable');
    this.multipart.delete(uploadId);
  }

  cleanup() {
    const at = this.now();
    const deleted = [];
    for (const [artifactKey, artifact] of this.artifacts) {
      if (artifact.expiresAt <= at) {
        this.objects.delete(artifact.key);
        this.artifacts.delete(artifactKey);
        deleted.push(artifact.key);
      }
    }
    for (const job of this.jobs.values()) {
      if (job.expiresAt <= at && job.state !== 'EXPIRED') this.#transition(job, 'EXPIRED');
      if (job.expiresAt <= at) job.ownerCapabilityHash = null;
    }
    for (const [key, object] of this.objects) {
      if (!this.artifacts.has(`${object.jobId}:input`) && !this.artifacts.has(`${object.jobId}:output`)) {
        this.objects.delete(key);
        deleted.push(key);
      }
    }
    return deleted.sort();
  }

  addOrphanForDrill(jobId) {
    const key = `${jobId}/output/orphan.bin`;
    this.objects.set(key, { body: Buffer.from('orphan'), bytes: 6, sha256: sha256('orphan'), contentType: 'application/octet-stream', jobId });
    return key;
  }

  #issue({ job, key, method, purpose, expected = undefined }) {
    const id = randomUUID();
    this.issuances.set(id, {
      id, jobId: job.id, key, method, purpose, expected,
      expiresAt: Math.min(job.expiresAt, this.now() + RETENTION.issuanceMs), usedAt: null,
    });
    return { id, method, expiresAt: this.issuances.get(id).expiresAt, expected };
  }

  #ownedJob(jobId, ownerCapability) {
    const job = this.jobs.get(jobId);
    if (!job || !job.ownerCapabilityHash || !equalHash(sha256(ownerCapability), job.ownerCapabilityHash)) throw new Error('not found');
    return job;
  }

  #assertActive(job) {
    if (job.expiresAt <= this.now() || job.state === 'EXPIRED') throw new Error('expired');
  }

  #issuance(id, method, purpose) {
    const issuance = this.issuances.get(id);
    if (!issuance || issuance.method !== method || issuance.purpose !== purpose || issuance.usedAt || issuance.expiresAt <= this.now()) throw new Error('authorization denied');
    return issuance;
  }

  #artifact(job, artifact) {
    this.artifacts.set(`${job.id}:${artifact.id}`, artifact);
  }

  #transition(job, state) {
    job.state = state;
    this.transitions.push({ jobId: job.id, state, at: this.now() });
  }
}
