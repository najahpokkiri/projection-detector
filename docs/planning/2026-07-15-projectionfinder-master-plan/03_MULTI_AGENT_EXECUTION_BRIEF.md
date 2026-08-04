# Multi-agent execution brief

## Model strategy

The following routes were live-tested successfully on 2026-07-15:

- `gpt-5.6-sol` with high reasoning
- `gpt-5.6-sol` with medium reasoning
- `gpt-5.6-terra` with high reasoning
- `gpt-5.6-luna` with high reasoning

Use the expensive reasoning where it changes architecture or implementation quality:

- Sol/High: one-time synthesis, architecture, task graph, contracts, risk, and acceptance design
- Sol/Medium: persistent orchestration of a clear, stable master plan
- Terra/High: backend, conversion, Cloudflare, data, security, tests, deployment
- Luna/High: frontend product experience, responsive implementation, accessibility, browser and visual QA

Sol—not Luna—is the cross-system orchestrator.

## Sol/High planning responsibility

Sol/High must:

- reconcile repository, docs, Git, analytics, and live Cloudflare evidence
- make the conversion/compression architecture decision or define a bounded proof gate
- establish stable task IDs and dependencies
- freeze shared contracts before parallel work
- classify completed, retired, current, deferred, and speculative work
- produce the authoritative master plan
- produce a concise paste-ready Sol/Medium orchestration goal
- include paste-ready Terra and Luna lane prompts or task-launch templates

It must plan only; it must not implement or mutate infrastructure.

## Sol/Medium orchestration responsibility

The generated Medium goal must instruct Sol to:

- treat the master plan as authority while checking for current-state drift
- execute mandatory scope phase by phase until acceptance is proven
- dispatch fresh model-pinned Terra/High and Luna/High workers
- verify resolved model and effort from rollout metadata
- give each worker bounded, self-contained ownership
- maintain one writer per file/module/resource
- track task IDs, dependencies, blockers, evidence, and integration status
- preserve unrelated work and shared resources
- review and integrate every lane
- run verification after each vertical slice
- distinguish implemented, deployed, observed, and accepted
- update TODO, roadmap, changelog, and plan status as work lands
- stop completed workers and never reuse them for unrelated slices
- commit and push intentional changes only after verification

Medium orchestration must escalate back to Sol/High only for material architecture changes, security ambiguity, irreconcilable contract conflicts, or repeated hard debugging—not routine coordination.

## Terra/High ownership

- parsers, conversion, CRS assignment/reprojection, repair, compression engines
- native GDAL Container and internal service
- Worker APIs and service bindings
- D1 migrations and job state
- R2, Queues, Workflows, Durable Objects, and Container configuration
- telemetry, logs, alerts, dashboards, quotas, and security controls
- deterministic fixtures, unit/integration tests, deployment, canaries, rollback
- backend and operational documentation

Terra must not independently redesign Luna-owned UI or override locked product semantics.

## Luna/High ownership

- homepage positioning and converter entry point
- import, diagnosis, candidate confirmation/correction, and repair guidance
- assign-versus-reproject explanation
- format, CRS, and compression controls
- progress, cancellation, failure, recovery, preview, receipt, and download
- repeat conversion and large-file/asynchronous job UX
- analytics hooks using the approved event contract
- SEO landing-page templates and structured data
- responsive behavior, accessibility, browser testing, and visual QA

Luna must implement approved contracts and must not redefine CRS, conversion, compression, API, job, or analytics semantics.

## Contracts required before parallel implementation

- supported input/output and capability matrix
- first vertical slice and format tiers
- browser/Worker/Container responsibility boundary
- file-size tiers and synchronous/asynchronous policy
- API schemas and job lifecycle
- progress, cancellation, retry, and idempotency model
- error and warning taxonomy
- CRS assignment, reprojection, repair, and compression semantics
- lossiness/fidelity disclosures
- conversion receipt schema
- analytics event catalog
- security limits and quotas
- feature flags and rollout policy

Store contracts in concrete repository files or schemas. Luna may build against contract-faithful mocks while Terra implements the service.

## Expected phases

1. Sol verification, evidence reconciliation, architecture proof gates, and contract freeze.
2. Terra conversion foundation and Cloudflare proof of concept.
3. Luna frontend foundation against stable mocks/contracts.
4. Terra/Luna integration and end-to-end fixtures.
5. Analytics, Cloudflare Enterprise controls, reporting, and operations.
6. SEO/content and acquisition loop based on working product and evidence.
7. Sol acceptance, rollout, canaries, visual QA, monitoring, changelog, commit, and push.

The master planner may improve the phases but must keep dependencies explicit and deliver independently verifiable vertical slices.

## Task schema

Every task must include:

- stable ID and owner (`SOL`, `TERRA`, `LUNA`, or `SHARED-SEQUENTIAL`)
- priority, outcome, rationale, and non-goals
- exact files and Cloudflare resources
- prerequisites and downstream consumers
- implementation steps
- tests and validation commands
- deployment/canary steps where applicable
- acceptance evidence
- rollback
- risk and blast radius
- complexity
- parallel-safety and single-writer boundary
- external access or decision required

Avoid vague tasks. Every mandatory task must end in objective evidence.

## Required master-plan outputs

Sol/High must write:

1. `docs/PROJECTIONFINDER_MASTER_IMPLEMENTATION_PLAN_2026-07-15.md`
2. `docs/PROJECTIONFINDER_FULL_ORCHESTRATION_GOAL_2026-07-15.md`

The master plan must contain:

- executive summary, goals, non-goals, verified current-state table
- findings and measurement gaps
- architecture and Mermaid data/deployment flows
- conversion/compression decision matrix and proof-of-concept gates
- Cloudflare capability matrix
- event catalog, funnels, KPIs, dashboards, and alerts
- dependency-ordered phases and complete task catalog
- test/acceptance matrix
- deployment, canary, rollback, and operating cadence
- risks, decisions, and external dependencies
- Terra/High and Luna/High execution prompts or launch templates
- definition of complete

The generated full-orchestration goal should be short. It should reference the master plan by absolute path rather than repeat it, define Sol/Medium as the orchestrator, specify model routing, and state the terminal condition.
