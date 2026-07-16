/*
 * Live POC probe. Run only through /usr/local/bin/with-cloudflare so the
 * account-owned credentials stay process-scoped. It prints no bearer token,
 * access key, secret, signed URL, or object payload.
 */
import { createHash } from 'node:crypto';
import { AwsClient } from './vendor/aws4fetch.mjs';

const bucket = process.argv[2];
if (!bucket) throw new Error('usage: node live-r2-proof.mjs <task-owned-bucket>');
for (const name of ['S3_ENDPOINT_URL', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY']) {
  if (!process.env[name]) throw new Error(`missing ${name}`);
}

const base = `${process.env.S3_ENDPOINT_URL}/${bucket}`;
const aws = new AwsClient({
  accessKeyId: process.env.R2_ACCESS_KEY_ID,
  secretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
  service: 's3',
  region: 'auto',
  retries: 0,
});
const sha256 = (value) => createHash('sha256').update(value).digest('hex');
const signed = (url, init) => aws.sign(url, {
  ...init,
  aws: { signQuery: true, service: 's3', region: 'auto', allHeaders: true },
});

const runId = `pf102-${Date.now().toString(36)}`;
const key = `${runId}/output/proof.txt`;
const otherKey = `${runId}/output/other.txt`;
const objectUrl = `${base}/${key}`;
const payload = 'pf102-private-storage-proof';
const contentType = 'text/plain';
const checksum = sha256(payload);
const lifecycleXml = '<?xml version="1.0" encoding="UTF-8"?><LifecycleConfiguration><Rule><ID>pf102-abort-multipart</ID><Status>Enabled</Status><Filter><Prefix></Prefix></Filter><AbortIncompleteMultipartUpload><DaysAfterInitiation>1</DaysAfterInitiation></AbortIncompleteMultipartUpload></Rule><Rule><ID>pf102-expire-poc-objects-72h</ID><Status>Enabled</Status><Filter><Prefix></Prefix></Filter><Expiration><Days>3</Days></Expiration></Rule></LifecycleConfiguration>';
const checks = {};

checks.privateAnonymousGet = (await fetch(objectUrl)).status;
checks.lifecyclePut = (await aws.fetch(`${base}?lifecycle`, { method: 'PUT', headers: { 'content-type': 'application/xml' }, body: lifecycleXml })).status;
const lifecycle = await aws.fetch(`${base}?lifecycle`, { method: 'GET' });
checks.lifecycleConfigured = lifecycle.ok && (await lifecycle.text()).includes('pf102-abort-multipart');

const upload = await signed(objectUrl, { method: 'PUT', headers: { 'content-type': contentType, 'x-amz-meta-pf102-sha256': checksum }, body: payload });
checks.presignedPut = (await fetch(upload)).status;
const head = await aws.fetch(objectUrl, { method: 'HEAD' });
checks.headStatus = head.status;
checks.headBytes = Number(head.headers.get('content-length'));
checks.headChecksumMatches = head.headers.get('x-amz-meta-pf102-sha256') === checksum;
checks.methodDenied = (await fetch(upload.url, { method: 'GET' })).status;
const changedObject = new URL(upload.url); changedObject.pathname = `/${bucket}/${otherKey}`;
checks.objectDenied = (await fetch(changedObject)).status;

const expiredUrl = new URL(objectUrl); expiredUrl.searchParams.set('X-Amz-Expires', '1');
const expired = await signed(expiredUrl, { method: 'GET' });
await new Promise((resolve) => setTimeout(resolve, 1600));
checks.expiredDownloadDenied = (await fetch(expired)).status;

const multipartKey = `${runId}/input/multipart.bin`;
const multipart = await aws.fetch(`${base}/${multipartKey}?uploads`, { method: 'POST' });
checks.multipartCreated = multipart.status;
const uploadId = /<UploadId>([^<]+)<\/UploadId>/.exec(await multipart.text())?.[1];
checks.multipartAbort = uploadId
  ? (await aws.fetch(`${base}/${multipartKey}?uploadId=${encodeURIComponent(uploadId)}`, { method: 'DELETE' })).status
  : 'not-issued';
await aws.fetch(objectUrl, { method: 'DELETE' });

console.log(JSON.stringify({ bucket, runId, checks }, null, 2));
