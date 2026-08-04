# ProjectionFinder production-cutover Goal

## What is going on at the starting checkpoint

- `HEAD` and `origin/main` currently both equal `e25da39aa7dc16eccacd06b5cda09382251c7089`.
- The tracked tree is clean. Existing untracked `.opencode/`, `.playwright-cli/`, and `docs/planning/` content must remain untouched.
- The checkpoint is a PF-500 test-hardening commit, not acceptance of PF-500 or of the whole preceding programme.
- Committed status evidence identifies PF-304 as the active unaccepted critical-path frontier. PF-305 remains dependency-blocked. PF-500 has advanced as an independent lane but is not yet fully accepted.
- The Goal must therefore reconstruct the frontier from committed evidence, retain accepted work, finish incomplete work, and drive the real public product through production cutover.

## Copy/paste Goal request

Create and execute a **new Goal** with this objective:

> Complete the remaining mandatory ProjectionFinder programme and cut over the real `projectionfinder.com` production product, including its end-to-end browser and server/native conversion paths, starting from the committed checkpoint `e25da39aa7dc16eccacd06b5cda09382251c7089`.

This is a new Goal that inherits evidence from the previous Goal's committed frontier. It is not `/goal resume`, and it must not repeat work already proven and accepted.

### Start-state gate and authority

Work only in `/root/projection-detector` except for explicitly authorized Cloudflare operations. Before changing anything, verify with raw authoritative output that:

- `HEAD = origin/main = e25da39aa7dc16eccacd06b5cda09382251c7089`;
- the tracked worktree is clean; and
- the existing untracked `.opencode/`, `.playwright-cli/`, and `docs/planning/` paths are present and protected.

If the commit equality or tracked-tree condition is false, do not adapt silently: stop with the exact mismatch and the minimum action needed to establish the requested starting state. Never add, edit, delete, move, clean, stage, or commit the protected untracked paths. Preserve all unrelated user changes.

Read in full and follow:

1. `docs/PROJECTIONFINDER_FULL_ORCHESTRATION_GOAL_2026-07-15.md`
2. `docs/PROJECTIONFINDER_MASTER_IMPLEMENTATION_PLAN_2026-07-15.md`
3. the committed `docs/status/` and directly referenced `docs/ops/` evidence needed to reconstruct the frontier
4. current host and repository `AGENTS.md` instructions

Use the master plan and its frozen contracts as product, dependency, proof-gate, acceptance, and definition-of-complete authority. Treat status documents as evidence of what is accepted, implemented-only, staging-only, live, blocked, or still unverified. Do not infer acceptance from task numbering, code presence, green focused tests, or the checkpoint subject.

### Required production outcome

Continue until every mandatory task in the authoritative programme is implemented, integrated, deployed where required, objectively verified, reconciled, documented, committed, and pushed, subject only to the master plan's explicit deferral rules for eligible optional work.

The finished public product must provide and prove the real user journey:

> detect → explain → confirm/correct → repair → reproject → convert → compress/package → preview → download

Completion requires more than deployed components or local green tests. Verify the advertised capability cells through the actual production surfaces at `projectionfinder.com` and `api.projectionfinder.com`, including:

- browser-local flows and the opt-in server/native GDAL conversion path;
- real supported conversion and packaging outputs, source-CRS confirmation, fidelity and fail-closed behavior;
- ambiguity, correction, failure, cancellation, retry, expiry, preview, receipt, and download behavior;
- production correlation IDs, receipts and hashes, version/config evidence, logs/traces, Analytics Engine/D1 evidence where applicable, cleanup readback, and user-visible results;
- dedicated product-scoped Cloudflare resources, least privilege, observability, cost forecast below the authorized USD 500/month ceiling, canary progression, no orphan jobs/objects, and tested rollback;
- apex and `www` routing, DNS/TLS, SEO, performance, analytics, API/web host parity, and the required Vercel rollback observation window; and
- agreement among live behavior, UI claims, capability registry, API contracts, privacy/analytics surfaces, runbooks, ADR/PRD/roadmap/TODO/changelog records, and the final acceptance ledger.

Do not mark the Goal complete while any mandatory capability is merely implemented, local-only, staging-only, advertised without proof, or hidden behind unexplained warnings, flaky evidence, security/fidelity failures, or unresolved production drift.

### Fast execution and review policy

Optimize for shipping the integrated production product quickly without weakening the plan's proof gates:

- Reconstruct the accepted frontier once from committed evidence. Do not redo accepted tasks or rerun proof outside a finite frozen acceptance ledger unless a relevant dependency changed or a concrete regression appears.
- Work in substantial dependency-ready vertical slices that move a real user journey toward production. Consolidate tightly coupled implementation, integration, tests, deployment, and evidence instead of creating tiny review-driven slices.
- Continue automatically across internal checkpoints. A completed slice, routine review, repair, or bounded failed experiment is not a reason to pause or ask for confirmation.
- Root verification against the frozen acceptance ledger is the normal review. Do not run independent reviews after every task or small slice. Use at most one independent review at a substantial high-risk integration/release boundary and one final programme acceptance review. After a reproduced defect, permit only one targeted diff-and-evidence recheck; never restart a whole-slice review loop.
- Keep proof gates finite and run the narrowest decisive checks during development. Run broad integration, browser, load/chaos, security, and production acceptance suites at meaningful integration or release boundaries and at final acceptance.
- While a child is working, advance other dependency-ready non-overlapping work. Wait only when no useful root or independent work remains.

Use only the native `agents` transport. Every child must use `fork_turns="none"`, receive a self-contained bounded packet, and must not spawn descendants or redesign the root plan. Run no more than three non-overlapping children concurrently, with one writer per file or external resource. The root owns sequencing, shared files, integration, routing-metadata verification, production mutations, and final acceptance.

Use a Sol/medium root orchestrator for the long-running programme, but do not let the root become the implementation bottleneck. For every dependency-ready slice, delegate substantial ambiguous cross-module backend, conversion-engine, Cloudflare platform, deployment, or security work to a model-pinned Terra/high native worker with `fork_turns="none"`. Sol/medium must not absorb that work locally merely because it can perform it. Use the supported Luna/high native workers for routine implementation, focused tests, documentation, frontend, browser checks, accessibility, and visual QA; escalate a harder well-specified multi-file slice to the supported Luna/xhigh worker when appropriate. Keep tightly coupled shared integration, external-resource coordination, production mutation sequencing, and final acceptance on the Sol/medium root. Verify effective worker model and reasoning metadata in each handoff before accepting its output.

### Cloudflare and cutover boundaries

This Goal authorizes the in-scope ProjectionFinder staging, deployment, canary, DNS, and production cutover actions required by the authority plan. Run every Cloudflare CLI/API command through `with-cloudflare <command>`.

Do not expose credentials, exceed the USD 500/month operating ceiling without new explicit approval, touch shared Axis/GIS/GeoLibre or unrelated account resources, mutate unrelated look-alike domains, use the rejected shared-server fallback, or recreate the retired Pages mirror. Do not widen an acceptance threshold, prewarm around a cold-start gate, hide a failed gate, or expose an unaccepted capability merely to accelerate cutover.

### Iteration and blocked-stop policy

After each substantial slice, record a compact internal checkpoint containing:

- exact `HEAD` and upstream state;
- protected/unrelated dirty paths;
- newly accepted evidence;
- separate implementation, local, staging, and production status;
- remaining dependency-ready work and the next critical-path action.

Then immediately take the next highest-value dependency-ready action. If the critical path is externally blocked, advance all safe independent mandatory work first.

Stop only when:

1. the master plan's complete definition is satisfied with live cutover proof;
2. the user or system pauses, clears, interrupts, or budget-limits the Goal; or
3. a genuinely external blocker remains after all safe independent work is exhausted.

For an external blocker, report the exact blocked task and gate, evidence gathered, approaches attempted, why further autonomous action would be unsafe or unauthorized, the precise authority/input/state change needed, and all remaining work. A slice checkpoint, review finding, repair, test failure, or deployable-but-not-yet-proven state is not a valid blocked stop.

### Final completion report

Mark the Goal complete only after evidence supports completion. The final report must identify the pushed commit, deployed Worker/container/config versions, public host and DNS/TLS state, production end-to-end conversion evidence, acceptance and proof-gate results, cost/observability/cleanup evidence, rollback proof, documentation reconciliation, protected-path preservation, and any optional work validly deferred under the master plan.
