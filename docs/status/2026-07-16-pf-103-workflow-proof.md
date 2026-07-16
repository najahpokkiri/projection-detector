# PF-103 durable Workflow orchestration proof

**Date:** 2026-07-16 UTC
**Scope:** task-owned Wave 1 POC only; no production Worker, route, DNS, Pages project, shared resource, or product data was touched.

## Result

**Accepted, bounded. Queue remains absent.** A Cloudflare Workflow durably
orchestrated the retained PF-101 native GDAL Container and PF-102 private D1/R2
resources. Retry, duplicate-trigger replay, termination with rollback, stuck
step cleanup, single-terminal-state enforcement, and an eight-instance load
control all passed. The POC Worker, Workflow, proof tables, and proof objects
were deleted after the run.

This proves orchestration mechanics only. It does not expose a conversion API,
establish production capacity, or accept a public server path.

## Private topology and platform finding

```text
Cloudflare Workflow (no route; API-triggered POC)
  -> external Durable Object binding: GDAL_POC
GdalPocContainer in projectionfinder-poc-pf101-orchestrator
  -> private R2 proof object + D1 state/audit rows
```

PF-101 separately proved gateway -> private Worker Service binding -> Container.
During PF-103, the same active service target consistently failed only when
called inside `WorkflowEntrypoint` with `Error: Worker not found`, while the
PF-101 gateway differential passed immediately against that target. Cloudflare's
current binding documentation says bindings are available on `this.env` in a
Workflow and separately documents cross-Worker Durable Object bindings. The POC
therefore used the documented external `GdalPocContainer` Durable Object binding
directly. The Container remained private and the Workflow had no public route.

References:

- [Bindings in WorkflowEntrypoint](https://developers.cloudflare.com/workers/runtime-apis/bindings/)
- [External Durable Object binding configuration](https://developers.cloudflare.com/workers/wrangler/configuration/#durable-objects)
- [Container class and Durable Object interface](https://developers.cloudflare.com/containers/container-class/)

The service-binding discrepancy is evidence for PF-105/PF-201 topology, not a
claim that service bindings are generally unsupported.

## Local invariants

```sh
npm test
npm run typecheck
/usr/local/bin/with-cloudflare npx wrangler deploy --dry-run --config wrangler.jsonc
```

All passed: **4/4** deterministic invariant tests, TypeScript, and Wrangler
4.110.0 dry-run. The migration uses one `pf103_transitions.job_id` primary key
and an atomic `RUNNING -> terminal` trigger. A competing success/cancellation
test proves exactly one terminal winner. Artifact keys are deterministic and
unscoped identifiers are rejected.

## Live fault and replay evidence

The accepted run used:

```sh
/usr/local/bin/with-cloudflare node poc/workflow-orchestration/live-proof.mjs
```

| Obligation | Accepted observation |
|---|---|
| Successful durable run | `queued -> running -> complete`; four steps completed: claim, private Container invoke, artifact write, terminal record. |
| Replay/idempotency | A distinct Cloudflare instance replayed the same application `job_id` and deterministic object key. D1 ended with exactly **1** replay artifact row and **1** replay terminal row. |
| Retry | First private-Container attempt failed with injected `PF103_RETRY_INJECTED`; the constant 1-second retry succeeded. D1 recorded exactly **2** attempts. |
| Kill/cancel/stuck step | The proof waited until the output object existed, terminated the exact sleeping instance with `rollback: true`, observed `rollingBack -> terminated`, and required rollback outcome `complete`. |
| Cleanup after termination | The pre-termination artifact was removed and the only terminal row became `CANCELLED`; no late success row could coexist. |
| Stable errors | Invalid inputs and Container failures cross the boundary only as bounded `PF103_*` codes; arbitrary argv/commands are never accepted. |

Aggregate state before final POC cleanup was: **11** artifacts, **10**
`SUCCEEDED` terminals, **1** `CANCELLED` terminal, and no duplicate terminal or
replay artifact.

## Throughput and Queue decision

Eight Workflow instances were launched together with a 100 ms Container delay:

| Metric | Observation |
|---|---:|
| Completed | 8 / 8 |
| Wall time | 5,229 ms |
| p95 Workflow start-to-end | 1,561 ms |
| Instances observed in ordinary `queued`/`waiting` control-plane states | 6 |
| Failures, lost work, duplicate artifacts, or orphan rows | 0 |

The PF-101 POC intentionally has `max_instances: 1`, so this is a contention
control, not a production SLO. Ordinary short-lived `queued` observations alone
are not evidence that a Queue/DLQ is needed: all eight jobs completed inside the
bounded proof with no loss, overflow, or fan-out requirement. **Do not create a
Queue for the initial topology.** PF-303/PG-09 must define and then measure a
production admission/backpressure threshold before that decision can reopen;
messages would carry references only.

## Cleanup and rollback evidence

The harness deleted every PF-103 proof object, dropped every `pf103_*` table,
deleted `projectionfinder-poc-pf103-workflow-orchestration`, and deleted
`projectionfinder-poc-pf103-workflow`. Readback proved:

- Worker settings: `404`, Cloudflare code `10007`
- Workflow: `404`, Cloudflare code `10200`
- remaining `pf103-*` R2 objects: **0**
- remaining `pf103_*` D1 tables: **0**

The retained PF-101 Container/private Worker and PF-102 bucket/database were
dependencies only. They were removed after the accepted proof using the exact
cleanup commands in the PF-101 and PF-102 reports. Final readback showed empty
Container and managed-image inventories, no POC R2 bucket or D1 database, and
Cloudflare `404` for both POC Workers and the Workflow. Production rollback is
not required because PF-103 created no production binding, deployment, route,
or public capability.

## Remaining bounds

- Cloudflare's REST status surface briefly returned `404/10400` or `500/10001`
  before new instances became visible. The harness retries only those two
  pre-visibility responses; after the first valid status, disappearance fails.
- The REST restart-from-step path remained queued for the full bounded attempt.
  Product replay was therefore proven with a second instance carrying the same
  application idempotency key, which is the actual duplicate-submit invariant.
- PG-05 remains a later end-to-end upload -> inspect -> confirm -> execute ->
  validate -> download -> expire gate. PF-103 is its durable-orchestration
  substrate proof, not the whole lifecycle acceptance.
