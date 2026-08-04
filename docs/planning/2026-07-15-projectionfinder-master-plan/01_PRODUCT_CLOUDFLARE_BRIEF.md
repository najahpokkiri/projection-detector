# Product and Cloudflare planning brief

## Product direction

ProjectionFinder should evolve from a CRS detector into a guided GIS workflow:

> Detect, explain, repair, reproject, convert, compress, preview, and download GIS data.

The differentiator is not a generic format converter. ProjectionFinder should inspect the source, explain the CRS and dataset problem, recommend a correction, disclose any loss, and produce a traceable corrected output.

The planner must validate demand using current analytics, D1 feedback, Cloudflare data, search intent, and repository evidence. It must distinguish supported findings from hypotheses.

## Locked boundaries

1. `projectionfinder.com` is the product domain.
2. `api.projectionfinder.com` is the Cloudflare API Worker.
3. Vercel serves the public frontend.
4. The former `projectionfinder.pages.dev` mirror is retired and must not be recreated.
5. `predictionfinder.com` is outside this repository and must not be merged or routed into ProjectionFinder without a separate ownership decision.
6. Deterministic logic owns CRS candidates, EPSG codes, evidence, and confidence. AI may narrate but may not override them.
7. Raw geometry must not be sent to an AI model.
8. GeoLibre is the exploration surface; ProjectionFinder should integrate with it rather than rebuild it.
9. Shared Axis Spatial and GIS Arena resources must not be changed accidentally.
10. Preserve unrelated workspace changes, including the existing untracked `.opencode/` directory.

## Current truth sources to reconcile

At minimum inspect:

- `AGENTS.md` and applicable parent instructions
- `TODO.md`
- `CHANGELOG.md`
- `docs/FOUNDRY_ROADMAP.md`
- `docs/ANALYTICS_GROWTH_ROADMAP_2026-07-15.md`
- `docs/PRD.md`
- ADRs, SEO documents, handoffs, README, and relevant research
- frontend parsers, tracking, conversion/export code, UI, tests, and fixtures
- `worker/api`, Wrangler configuration, bindings, D1 migrations, API routes, feedback, AI, telemetry, logs, and deployment configuration
- Git status and recent history

The planner must mark documented claims as confirmed, stale, contradicted, or unverified. Completed and retired work must not be planned again.

## Cloudflare authority

Cloudflare account ID:

`273beb17528520d93846cfb8a765b5fa`

The main credential is loaded with:

```bash
/usr/local/bin/with-cloudflare <command>
```

Planning may use read-only Cloudflare MCP, Wrangler, C3, REST, GraphQL Analytics, and official tooling. Never display, rotate, copy, or replace credentials.

The account is Enterprise and broad account/zone access is available. Treat the following as available candidates, subject to live entitlement verification:

- Workers, service bindings, custom domains, Cron Triggers
- Containers and Cloudchamber
- Workflows, Queues, Pipelines, Durable Objects
- D1, R2, KV, Hyperdrive, Vectorize, Secrets Store
- Workers AI, AI Gateway, Agents SDK, agent memory, AI Search, Browser Rendering, Sandboxes
- Analytics Engine, Workers Observability, Workers Logs, Tail Workers, GraphQL Analytics, Logpush, Web Analytics
- WAF, API Shield, schema validation, Bot Management, rate limiting, Turnstile, Access, Zero Trust, DDoS controls
- Cache Analytics, Cache Rules, Tiered Cache, Argo, Speed Brain, Load Balancing
- Images, Zaraz, notifications, and other relevant Enterprise products

This is planning freedom, not a command to activate everything. For every product, the plan must state:

- live entitlement and current state
- concrete ProjectionFinder use case
- simpler alternative
- account, zone, and resource scope
- cost/credit behavior and operational burden
- security and blast radius
- exact configuration and dependencies
- validation and observability
- rollback
- decision: now, later, not applicable, or external approval required

Do not reject a materially better architecture merely to minimize nominal infrastructure cost. Still include quotas, rate limits, cost telemetry, and denial-of-wallet protection.

## Product analytics and learning

Privacy minimization is not a constraint for this planning pass. Plan rich first-party telemetry sufficient to understand acquisition, sessions, files/input types, parsing, CRS results, candidate rankings, corrections, errors, performance, conversions, compression, previews, downloads, exports, AI explanations, GeoLibre handoffs, feedback, and retention.

Never collect credentials, authorization headers, tokens, private keys, payment data, or raw uploaded file contents in analytics. Identify legal, consent, retention, deletion, and governance decisions that require an owner without weakening the measurement plan by default.

The plan must cover:

- event-delivery correctness and failure visibility
- session and request correlation
- D1 schema, migrations, indexes, aggregates, retention, and reports
- Analytics Engine event design and queries
- structured logs, traces, exceptions, sampling, and Logpush
- AI Gateway quality, latency, failure, and cost telemetry
- dashboards and alerts for errors, latency, traffic anomalies, D1, R2, queues, containers, and conversion failures
- weekly product-learning reports and monthly instrumentation reviews
- product funnels, KPIs, guardrails, alert thresholds, and ownership

## SEO and acquisition

Use observed intent to plan useful, non-thin landing pages with a working product, limitations, examples, FAQs, structured data, and internal links. Candidates include:

- Shapefile to GeoJSON
- Shapefile to CSV
- GeoJSON to CSV
- CSV to GeoJSON
- reproject Shapefile to WGS84
- fix a missing `.prj`
- identify an unknown-projection Shapefile
- compress GeoTIFF or create a Cloud-Optimized GeoTIFF

Include homepage positioning, sitemap, canonicals, robots, IndexNow, Google Search Console recrawl/indexing dependencies, and measurable SEO acceptance criteria. Avoid programmatic thin pages that only swap format names.

## Planning-only boundary

The fresh Sol/High session may inspect live state but must not deploy, create, delete, disable, or mutate Cloudflare resources. It may write only the requested plan artifacts. Implementation begins later under the generated Sol/Medium orchestration goal.
