import assert from 'node:assert/strict';
import test from 'node:test';
import { PrivateJobStorage, RETENTION, sha256 } from './private-job-storage.mjs';

function clock(start = Date.parse('2026-07-16T00:00:00Z')) {
  let current = start;
  return { now: () => current, advance: (ms) => { current += ms; } };
}

function create(storage, body = 'input') {
  return storage.createJob({ expectedBytes: Buffer.byteLength(body), expectedSha256: sha256(body), contentType: 'application/geo+json' });
}

test('anonymous ownership is hashed, job-scoped, and cannot enumerate another job', () => {
  const storage = new PrivateJobStorage();
  const a = create(storage);
  const b = create(storage);
  assert.equal(storage.jobs.get(a.id).ownerCapabilityHash, sha256(a.ownerCapability));
  assert.notEqual(storage.jobs.get(a.id).ownerCapabilityHash, a.ownerCapability);
  assert.throws(() => storage.issueUpload(b.id, a.ownerCapability), /not found/);
  assert.throws(() => storage.issueUpload(a.id, b.ownerCapability), /not found/);
});

test('private direct PUT is one-object, one-method, one-use, content-type, size, and checksum bound', () => {
  const storage = new PrivateJobStorage();
  const job = create(storage, 'verified-input');
  const upload = storage.issueUpload(job.id, job.ownerCapability);
  assert.equal(upload.method, 'PUT');
  assert.throws(() => storage.receiveDirectPut(upload.id, { body: 'wrong', contentType: 'application/geo+json' }), /integrity/);
  storage.receiveDirectPut(upload.id, { body: 'verified-input', contentType: 'application/geo+json' });
  assert.throws(() => storage.receiveDirectPut(upload.id, { body: 'verified-input', contentType: 'application/geo+json' }), /authorization denied/);
  storage.completeUpload(job.id, job.ownerCapability);
  assert.equal(storage.jobs.get(job.id).state, 'READY');
});

test('cross-job object substitution is denied at upload completion', () => {
  const storage = new PrivateJobStorage();
  const a = create(storage, 'job-a');
  const b = create(storage, 'job-b');
  const uploadA = storage.issueUpload(a.id, a.ownerCapability);
  storage.receiveDirectPut(uploadA.id, { body: 'job-a', contentType: 'application/geo+json' });
  assert.throws(() => storage.completeUpload(b.id, b.ownerCapability), /head did not match/);
});

test('download is owner-only, object-scoped, single-purpose, and replay resistant', () => {
  const storage = new PrivateJobStorage();
  const a = create(storage);
  const b = create(storage);
  const upload = storage.issueUpload(a.id, a.ownerCapability);
  storage.receiveDirectPut(upload.id, { body: 'input', contentType: 'application/geo+json' });
  storage.completeUpload(a.id, a.ownerCapability);
  storage.publishOutput(a.id, a.ownerCapability, '{"type":"FeatureCollection","features":[]}');
  assert.throws(() => storage.issueDownload(a.id, b.ownerCapability), /not found/);
  const download = storage.issueDownload(a.id, a.ownerCapability);
  assert.equal(storage.receiveDirectGet(download.id).toString(), '{"type":"FeatureCollection","features":[]}');
  assert.throws(() => storage.receiveDirectGet(download.id), /authorization denied/);
});

test('multipart uploads are explicitly aborted', () => {
  const storage = new PrivateJobStorage();
  const job = create(storage);
  const uploadId = storage.startMultipart(job.id, job.ownerCapability);
  storage.abortMultipart(uploadId, job.id, job.ownerCapability);
  assert.equal(storage.multipart.size, 0);
});

test('D1 lifecycle model enforces 2h successful input, 24h failed input, 72h outputs and capability', () => {
  const time = clock();
  const storage = new PrivateJobStorage({ now: time.now });
  const success = create(storage);
  const upload = storage.issueUpload(success.id, success.ownerCapability);
  storage.receiveDirectPut(upload.id, { body: 'input', contentType: 'application/geo+json' });
  storage.completeUpload(success.id, success.ownerCapability);
  storage.publishOutput(success.id, success.ownerCapability, 'output');
  const failed = create(storage);
  const failedUpload = storage.issueUpload(failed.id, failed.ownerCapability);
  storage.receiveDirectPut(failedUpload.id, { body: 'input', contentType: 'application/geo+json' });
  storage.completeUpload(failed.id, failed.ownerCapability);
  storage.fail(failed.id, failed.ownerCapability);
  time.advance(RETENTION.successfulInputMs + 1);
  const earlyDeleted = storage.cleanup();
  assert.ok(earlyDeleted.includes(`${success.id}/input/source.bin`));
  assert.ok(!earlyDeleted.includes(`${success.id}/output/result.geojson`));
  assert.ok(storage.objects.has(`${failed.id}/input/source.bin`));
  time.advance(RETENTION.failedOrAbandonedInputMs - RETENTION.successfulInputMs);
  assert.ok(storage.cleanup().includes(`${failed.id}/input/source.bin`));
  time.advance(RETENTION.jobOutputReceiptCapabilityMs - RETENTION.failedOrAbandonedInputMs);
  storage.cleanup();
  assert.equal(storage.jobs.get(success.id).state, 'EXPIRED');
  assert.equal(storage.jobs.get(success.id).ownerCapabilityHash, null);
  assert.throws(() => storage.issueDownload(success.id, success.ownerCapability), /not found/);
});

test('orphan reconciliation removes an unreferenced private object', () => {
  const storage = new PrivateJobStorage();
  const job = create(storage);
  const orphan = storage.addOrphanForDrill(job.id);
  assert.ok(storage.cleanup().includes(orphan));
  assert.equal(storage.objects.has(orphan), false);
});
