# Paste-ready Sol/High planning prompt

This is a one-time planning prompt, not the execution goal. Run it from `/root/projection-detector` with `gpt-5.6-sol` and `model_reasoning_effort=high`:

```text
Consolidate the supplied ProjectionFinder requirements into one authoritative, implementation-grade master plan, then generate the concise goal that will drive full implementation in a separate session. This run plans only; do not implement, deploy, or mutate Cloudflare.

Repository: /root/projection-detector

Read completely:
- /root/projection-detector/AGENTS.md and applicable parent instructions
- /root/projection-detector/docs/planning/2026-07-15-projectionfinder-master-plan/01_PRODUCT_CLOUDFLARE_BRIEF.md
- /root/projection-detector/docs/planning/2026-07-15-projectionfinder-master-plan/02_CONVERSION_COMPRESSION_BRIEF.md
- /root/projection-detector/docs/planning/2026-07-15-projectionfinder-master-plan/03_MULTI_AGENT_EXECUTION_BRIEF.md

Inputs you must reconcile:
- the three briefs above
- repository source, tests, fixtures, configuration, ADRs, PRD, roadmaps, TODO, changelog, handoffs, SEO material, and recent Git history
- live read-only Cloudflare account, zone, Worker, storage, analytics, AI, security, observability, and Enterprise-product evidence
- current user behavior, D1 feedback/telemetry, Cloudflare analytics, measurement gaps, and evidence-backed SEO intent

Use read-only Cloudflare MCP/API/Wrangler/C3 through `/usr/local/bin/with-cloudflare`. Never expose credentials. Mark each important claim as confirmed repository state, confirmed live state, documented-only, contradicted, inferred, or unresolved.

The plan must cover the complete detect -> repair -> reproject -> convert -> compress -> preview -> download product. Evaluate native GDAL/ogr2ogr in Cloudflare Containers, browser JavaScript, browser/Worker Wasm, R2/D1/Queues/Workflows, existing servers, and justified hybrids. Include compression and packaging for vector data plus separately phased GeoTIFF/COG lossless and optional lossy compression. Include frontend UX, analytics, security, observability, SEO, proof gates, tests, deployment, canaries, rollback, and operations.

Make explicit architecture decisions or bounded proof gates. Define stable contracts, dependency-ordered vertical slices, task IDs, owner/model, file/resource ownership, parallel-safety, acceptance evidence, and completion criteria. Sol/Medium will orchestrate; Terra/High owns backend/platform; Luna/High owns frontend/visual QA. Preserve unrelated work and shared Axis/GIS resources. Do not recreate the retired Pages mirror or include predictionfinder.com.

Write only:
1. /root/projection-detector/docs/PROJECTIONFINDER_MASTER_IMPLEMENTATION_PLAN_2026-07-15.md
2. /root/projection-detector/docs/PROJECTIONFINDER_FULL_ORCHESTRATION_GOAL_2026-07-15.md

The master plan must be sufficient for implementation without rediscovery. The full-orchestration goal must be short and paste-ready for a fresh `gpt-5.6-sol` session at medium reasoning. It must reference the master plan by absolute path, instruct Sol/Medium to launch fresh model-pinned Terra/High and Luna/High workers with verified rollout metadata, and persist until every mandatory outcome is implemented, integrated, deployed where required, verified, documented, committed, and pushed.

Before finishing, verify every current unchecked TODO is included, superseded, or explicitly deferred; completed/retired work is not repeated; every task has objective acceptance evidence; and the orchestration goal does not duplicate the plan.

Report only the two saved paths, wave/task counts, first proof gate, and unresolved external decisions. Do not commit or push.
```
