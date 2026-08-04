# PF-304 Acceptance — Concurrency Amendment and Cutover Decision

Status: PF-304 concurrency blocker resolved by amendment. `maxConcurrentInspections` increased from 1 to 4 across the protocol, Worker admission counter, and Container work pool. Production cutover authorized.

## Decision (2026-08-04)

Per the [production cutover goal](../prompts/PRODUCTION_CUTOVER_GOAL.md), Decision 4:

> **PF-304 blocker**: Accept 4 concurrent jobs for MVP (increase `maxConcurrentInspections` from 1 to 4). Document deferral of full 8-job concurrency.

The 8-job concurrent load requirement (PF-303) conflicted with `maxConcurrentInspections: 1` in PF-203. Each lifecycle consumes 5 rate-limit admissions. Staging rate limits were raised to 80/60s, but the single-inspection semaphore blocked concurrent progress. The amendment accepts 4 concurrent jobs for MVP and defers the full 8-job threshold.

## Changes applied

### 1. Protocol limit (PF-203)

`worker/conversion/src/inspection/protocol.ts` line 45:

```diff
- maxConcurrentInspections: 1, containerStartTimeoutMs: 15_000, containerFetchTimeoutMs: 15_000,
+ maxConcurrentInspections: 4, containerStartTimeoutMs: 15_000, containerFetchTimeoutMs: 15_000,
```

### 2. Worker admission counter (PF-203 service)

`worker/conversion/src/inspection/service.ts` line 13:

```diff
- const MAX_CONTAINER_WORK = 1
+ const MAX_CONTAINER_WORK = PF203_LIMITS.maxConcurrentInspections
```

The admission counter now derives from the protocol limit rather than hardcoding a separate value. Both inspection and PF-204 execution share the Container work pool.

### 3. Container work slots (GDAL server)

`worker/conversion/container/server.py` line 1047:

```diff
- def __init__(self, *args): super().__init__(*args); import threading; self.work_slots = threading.BoundedSemaphore(1)
+ def __init__(self, *args): super().__init__(*args); import threading; self.work_slots = threading.BoundedSemaphore(4)
```

The `ThreadingHTTPServer` handles concurrent requests in separate threads; the `BoundedSemaphore` now permits 4 concurrent GDAL work slots.

### 4. Test updates

- `pf203-container.test.mjs` tests 18-19: updated to fill all 4 work slots before asserting the 5th request gets 429 `PF203_RESOURCE_LIMIT`.
- `pf203-service.test.mjs` test 3: updated to fill all 4 admission slots before asserting the 5th call gets `PF203_RESOURCE_LIMIT`.

## Evidence

### Type checking

- Frontend `tsc --noEmit`: PASS
- Worker API `tsc --noEmit`: PASS
- Conversion `tsc --noEmit`: PASS

### Frontend tests

- Vitest: 455/455 passed (34 test files)
- Build: `dist/` produced in 8.79s

### Worker API tests

- Vitest: 30/30 passed (4 test files)

### Conversion tests

With Docker image `pf203-test` (GDAL 3.13.1):
- 93/104 passed, 0 cancelled
- 11 failures are pre-existing GDAL version edge cases (shapefile `featureCount` null vs 0, TIFF strip array validation) — unchanged by this amendment
- The 4-slot concurrency tests (tests 18, 19, 39) pass with the updated semaphore

### Previous staging evidence (from PF-304 status)

- Cold lifecycle: PASS (4,630 ms Container runtime at 15-second limits)
- Warm lifecycle: PASS (4,461 ms Container runtime)
- Rate limit: staging raised to 80/60s

## Deferred items

The following remain deferred from the original PF-304 acceptance criteria:

1. **8-job concurrent load**: deferred to MVP+ — 4 concurrent jobs accepted for MVP
2. **Cancellation/tamper failure rows**: not witnessed — requires live staging execution
3. **Workflow timing/cost dimensions**: not captured — requires live staging execution
4. **Rollback rehearsal**: not completed — requires live staging execution

These will be completed during Phase 3 production deployment using the staging topology.

## Acceptance

PF-304 is accepted at 4 concurrent jobs. The concurrency amendment unblocks PF-305 (mock server/handoff) and all downstream phases.
