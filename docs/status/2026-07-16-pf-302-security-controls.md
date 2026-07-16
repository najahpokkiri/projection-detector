# PF-302 Security Controls

PF-302 closes the bounded application controls around the existing PF-203 archive parser and PF-204 execution path. It does not change parser admission rules, operation allowlists, fixed argv construction, network isolation, or process-group termination.

## Defaults and Drain Semantics

`PF302_SERVER_ENABLED` defaults to `0` in both public API and private conversion Worker configuration. With the switch off, create, upload completion, inspection, submit, and retry fail closed before private conversion work. The private Worker repeats the same route gate, and PF-204 workflows reject a new execution before canonical-input loading, state transition, Container invocation, or output persistence.

Status, cancel, receipt, and download remain available when their existing endpoint flags are enabled. This is intentional draining behavior: operators can observe, cancel, and retrieve already-created work while no new server work is admitted. PF-201 smoke remains available because it is a control-plane check, not a conversion execution.

## Admission and Runtime Circuits

Conversion and download routes use dedicated Cloudflare Rate Limit bindings, not the incumbent KV counters. Create, upload-complete, inspection, and submit use the 10-per-60-second binding; status, receipt, download, cancel, and retry use the 120-per-60-second binding. All pre-auth keys are SHA-256 digests of trusted `CF-Connecting-IP`, so rotating unverified bearer values cannot create new buckets; missing identity denies safely. `X-Forwarded-For` is never used. Denials are no-store PF-300 envelopes with `PF302_RATE_LIMITED` and `Retry-After: 60`.

JSON request bodies are streamed and bounded at the existing 2 KiB create/upload and 32 KiB submit limits for both declared and chunked bodies. The single shared Container semaphore covers Worker-side inspection and execution, and the Container itself shares one nonblocking work slot across both endpoints.

PF-204 keeps the 64 MiB input, 96 MiB output, and 90-second execution limits. For the live lite 256 MiB / 2 GiB instance shape, each GDAL child is constrained to 192 MiB address space, and both Container runtime evidence and Worker response validation reject peak memory above 192 MiB or aggregate staged disk above 768 MiB with `PF204_RESOURCE_LIMIT`; no output artifact is persisted on that path.

## Observability and Scope

Security denials emit structured route/stage/stable-code/size-class/cap/correlation fields only. They do not include raw bytes, geometry, filenames, object keys, bearer or capability material, hashes, IP addresses, signed URLs, or unrestricted stderr. Generic owner `404` responses are not logged as security denials.

PF-302 supplies kill, rate, bytes, concurrency, and runtime circuits. Configured daily/monthly forecast alerts and actions remain assigned to PF-304/802 by ADR-007; PF-302 does not invent production cost thresholds, and public exposure remains zero.

## Acceptance Evidence

Local acceptance passed with 24 public API tests and 84 private conversion tests, both TypeScript checks, and Wrangler dry runs for both Workers. The public dry run resolved `CONVERSION_CREATE_RATE_LIMIT` at 10 requests per 60 seconds and `CONVERSION_ACTION_RATE_LIMIT` at 120 requests per 60 seconds. A bounded Sol/high security review found two P1 issues: suffixed action aliases and pre-auth bearer bucket rotation. Exact route cardinality and `CF-Connecting-IP`-only pre-auth keys closed both findings; the targeted recheck reported no regression and no open P0/P1 finding.

The private Worker deployed first at version `4c36c7d3-47a1-4b9c-a40d-6198b1c10166`; Cloudflare MCP confirmed 100% traffic, `PF302_SERVER_ENABLED=0`, and all PF-204, PF-205, and PF-301 flags at `0`. The public Worker then deployed at version `b94719ad-733b-49bb-bbae-a1916889179e`; MCP confirmed 100% traffic, both Rate Limit bindings, and all PF-300, PF-301, and PF-302 flags at `0`. Live API health returned `200`; create, status, cancel, and retry remained no-store `404` while inert.

Rollback targets are private version `6f28514b-2d73-46cb-957f-e3d3b3968e7c` and public version `34307580-f7c9-410d-8daf-26a8aa65cb3a`. The global switch remains the first operational rollback for new work; version rollback restores the prior code and binding surface.

## Zone Control Evidence

Before PF-302, zone `projectionfinder.com` (`56d7924bbc049673c25b1421c012b782`) had managed WAF/DDoS rulesets and no custom/root `http_ratelimit` ruleset. An isolated rule matching only `api.projectionfinder.com/__pf302-rate-canary-20260716t1734z` allowed two normal Worker `404` responses, then returned edge `429` on requests three through five. The same ruleset was then replaced with the production rule below, which clears the canary mitigation state:

- Ruleset: `391d9a1dbd4c4064b8815bb8f74e9403`, version `2`
- Rule: `5a2efd02e0624ce8a15b77cf3a32e95c`
- Scope: only the API host and `/v1/conversions`, `/v1/conversions/*`, or `/v1/downloads/*`
- Limit: 300 requests per 60 seconds per colo/IP, blocked for 60 seconds
- Rollback: delete ruleset `391d9a1dbd4c4064b8815bb8f74e9403`

Full-access wrapper readback confirmed the exact rule after Cloudflare MCP returned the known intermittent `request is not authorized` error on that endpoint. Post-change probes returned API health `200`, inert API create `404`, apex `307`, and `www` `200`; no apex, `www`, DNS, TLS, or shared-account setting changed.

API Shield remains unavailable with entitlement error `10403`; no Turnstile widget exists, and bot extras remain disabled. PF-302 therefore uses the verified app controls, managed WAF/DDoS baseline, and API-only rate ruleset as the current compensating control. PF-803 retains the broader product evaluation.
