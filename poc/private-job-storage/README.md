# PF-102 private job storage POC

This POC is intentionally isolated from `worker/api/**` and production resources. It proves the control-plane rules locally and uses task-owned Cloudflare resources only for a disposable R2/D1 substrate check.

## Contracts implemented

- Anonymous jobs retain only `SHA-256(capability)`; a 256-bit bearer capability is returned once and is never persisted or logged.
- Issuance is job/object/method/purpose/expiry bound. The model treats each issued direct URL as single use to make replay denial explicit.
- Upload completion accepts only the job's generated input key after byte length, SHA-256, and content type match.
- Retention is fixed: successful input 2h after validation, failed/abandoned input 24h, and job/output/receipt/capability 72h. Application cleanup gives the hour-level guarantee; R2 lifecycle aborts incomplete multipart uploads after one day and caps this POC bucket at three days. R2 lifecycle rules are prefix/day based and run asynchronously, so they cannot replace application cleanup for the 2h/24h contracts with the frozen `<job-id>/(input|output|receipt)` key layout.

## Local proof

```sh
node --test poc/private-job-storage/private-job-storage.test.mjs
```

## Live POC (resource creation and D1 commands are run externally through `with-cloudflare`)

```sh
/usr/local/bin/with-cloudflare node poc/private-job-storage/live-r2-proof.mjs projectionfinder-poc-pf102-private
```

The script neither prints credentials nor signed URLs. It asserts an unauthenticated endpoint is denied, installs/reads lifecycle policy, validates a direct signed PUT plus object HEAD, checks altered method/object signatures fail, checks a short-lived download fails after expiry, and starts/aborts a multipart upload. It deletes its proof object; the retained empty bucket/database are reserved solely for PF-103 and must be deleted after that dependent POC.

`vendor/aws4fetch.mjs` is the MIT-licensed `aws4fetch` 1.0.20 signing implementation, retained locally with its license so the live probe needs no package install or repository dependency change.

`migrations/0002-capability-expiry.sql` is required only for the live POC database created before the nullable capability-erasure correction. Production implementation must use its own additive migration path in the later PF-202-owned area.
