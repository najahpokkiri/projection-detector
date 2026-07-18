# PF-304 Bounded Continuation Plan

Status: ready for a fresh goal after explicit user launch. This document does not authorize deployment, retry, polling, or production mutation.

## Authority and starting state

Start from repository commit `628a403f521f92aa0197daba2cd764181a8b6e38`, with `HEAD = origin/main`. Read only:

1. [the PF-304 checkpoint](../status/2026-07-18-pf-304-staging-and-canary.md);
2. the PF-203, PF-303, PF-304, proof-gate, and deployment sections of [the master plan](../PROJECTIONFINDER_MASTER_IMPLEMENTATION_PLAN_2026-07-15.md);
3. current repository and host `AGENTS.md` files.

Do not load the full historical conversation, every planning brief, or unrelated task rows. Preserve `.opencode/`, `docs/planning/`, unrelated work, production resources, and the isolated staging topology.

## Goal A: close PF-304 only

The next root goal owns PF-304 cold-start contract adjudication and acceptance closure. PF-305 and later tasks are out of scope.

First produce one evidence-backed decision:

- demonstrate a genuine cold start within the accepted PF-203 2,000 ms instance/port readiness bound; or
- propose an explicit governing-authority revision with measured platform evidence. Do not silently widen the timeout or use prewarming to manufacture a pass.

Only after that decision is accepted may the goal complete the remaining PF-304 matrix, five real injected-failure rows, timing/cost forecast, rollback rehearsal, and zero-residue checks.

Freeze this acceptance ledger before mutation:

| Row | Required result |
| --- | --- |
| Cold-start contract | Genuine pass within 2,000 ms, or an explicitly approved governing-authority revision |
| Lifecycle matrix | Ten declared cold/warm/load runs with no unexplained failure or flake |
| Failure matrix | Five observed injected-failure rows, including cancellation and tamper behavior |
| Fidelity and security | PG-06 through PG-08 evidence tied to timestamped jobs/receipts without secret or raw-file disclosure |
| Performance and cost | Finite cold/warm timings, resource dimensions, and forecast below USD 500/month |
| Rollback and cleanup | Guarded rollback rehearsal, zero staging orphan data, unchanged production behavior |

Keep implemented, local, staging, and production states separate. A warm staging pass is not a cold pass, and staging evidence is not production acceptance.

### Agent and review policy

Keep contract adjudication, Cloudflare mutation, shared configuration, and final acceptance with the root. Delegate only independent bounded evidence analysis or test implementation with exact file ownership. Use at most three workers and one writer per file or resource. While a child runs, advance other ready root work; do not poll on a fixed cadence.

Root verification is the normal review. Use one independent Sol/high review only if a PF-203 contract revision or another high-risk boundary change is proposed. After a reproduced review failure, allow one targeted diff-only recheck. Do not rerun the full matrix merely to repeat already accepted evidence.

### Stop conditions

Stop and write a new checkpoint when PF-304 is accepted or when an external platform/authority blocker is demonstrated after safe bounded checks. Record current HEAD/upstream, dirty and protected paths, exact resource/version identifiers, the frozen ledger disposition, and separate environment states. Do not keep the goal alive for PF-305.

## Independent parallel goal: PF-500

PF-500 is dependency-ready from PF-005, PF-105, and PF-204 and does not depend on PF-304. It may run as a separate fresh goal while Goal A is active only if exact file ownership is non-overlapping.

Scope it to the browser Web Worker and local paired conversions: GeoJSON to/from Shapefile ZIP, CSV coordinates to/from GeoJSON, cancellation, memory/error transfer, responsiveness, and F1/F2 evidence. It must not edit PF-304 staging configuration, Cloudflare resources, server inspection/container paths, shared checkpoint documents, or Goal A evidence.

Use a bounded Luna/xhigh writer for well-specified implementation slices; escalate ambiguous cross-module platform work to Terra/high. End PF-500 at its own tested and committed checkpoint rather than merging it into the PF-304 thread.

## Work intentionally held

- **PF-305:** blocked until PF-304 is accepted.
- **PF-600:** dependency-ready from PF-100 and PF-203, but held because raster inspection and container ownership may overlap Goal A. Launch only after an exact non-overlap audit or PF-304 writer release.
- **PF-400 through PF-405:** remain behind PF-305 according to their individual dependencies.

After PF-304 acceptance, start PF-305 as a new goal. After PF-305, PF-400, PF-401, PF-403, and PF-404 can be decomposed into non-overlapping UI lanes; PF-402 follows PF-401, and PF-405 follows PF-400 through PF-404.

## Launch prompt for Goal A

```text
Work in /root/projection-detector. Resume PF-304 only from commit 628a403f521f92aa0197daba2cd764181a8b6e38 using docs/ops/2026-07-18-pf-304-bounded-continuation-plan.md as the slice authority and docs/status/2026-07-18-pf-304-staging-and-canary.md as the evidence checkpoint. Read only the named PF-203/PF-303/PF-304, proof-gate, and deployment sections of the master plan plus current AGENTS.md policy.

First adjudicate the cold-start blocker without widening the accepted 2,000 ms bound or using prewarming. Freeze and execute only the six-row acceptance ledger in the continuation plan. Keep implemented/local/staging/production states separate. Do not begin PF-305. Preserve .opencode/, docs/planning/, unrelated changes, production resources, and the isolated staging topology. Use with-cloudflare for every Cloudflare command. Delegate only bounded non-overlapping work; root review is normal, with at most one independent high-risk review and one targeted recheck. Stop at PF-304 acceptance or a durable evidence-backed blocker, then commit, push, and write a new checkpoint.
```
