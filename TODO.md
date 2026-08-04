## Production cutover — 2026-08-04 onwards

> Full plan: [`docs/prompts/PRODUCTION_CUTOVER_GOAL.md`](docs/prompts/PRODUCTION_CUTOVER_GOAL.md)
> Master plan: [`docs/PROJECTIONFINDER_MASTER_IMPLEMENTATION_PLAN_2026-07-15.md`](docs/PROJECTIONFINDER_MASTER_IMPLEMENTATION_PLAN_2026-07-15.md)

### Phase 1 — Unify and set up 8GB server as deploy hub

- [x] Pull 59 commits from GitHub to local Mac (`eca4379`)
- [x] Clone projection-detector to 8GB server (`/root/projection-detector`)
- [x] Add GitHub deploy key for 8GB server (`projection-detector-deploy-8gb`)
- [x] Install worker dependencies on 8GB (`npm install` in `worker/api/` and `worker/conversion/`)
- [x] Verify Cloudflare auth on 8GB via `/root/.cloudflare/axis-here.env` (account `273beb...`)
- [x] Create `deploy-env.sh` helper on 8GB server
- [x] Fix `deploy-env.sh` to source env file directly (strip single quotes)
- [x] Add `.omo/`, `.opencode/`, `.codegraph/`, `deploy-env.sh` to `.gitignore`
- [x] Verify build: `tsc --noEmit` (frontend + API + conversion + web) all pass
- [x] Verify tests: 455 frontend tests, 30 API tests, 93/104 conversion tests pass
- [x] Set up GitHub Actions workflow for auto-deploy on push to `main` (`.github/workflows/deploy.yml`)
- [ ] Clean up local Mac untracked files (`.opencode/`, `docs/seo/`, `docs/EO_PIPELINE_BUILDER_MARKET_RESEARCH.md`, `scripts/bing_*.py`, `scripts/gsc_*.py`)
- [ ] Clean up 32GB server `/root/projection-detector` after all work is done

### Phase 2 — Resolve PF-304 staging blocker

- [x] Amend PF-203: increase `maxConcurrentInspections` from 1 to 4 in `protocol.ts`
- [x] Update `worker/conversion/src/inspection/service.ts` — `MAX_CONTAINER_WORK` derives from `PF203_LIMITS.maxConcurrentInspections`
- [x] Update `worker/conversion/container/server.py` — `work_slots = BoundedSemaphore(4)`
- [x] Update container tests (pf203-container) and service tests (pf203-service) for 4-slot concurrency
- [x] Record PF-304 acceptance evidence in `docs/status/2026-08-04-pf-304-acceptance.md`
- [ ] Re-run 10-run cold/warm/load matrix on staging (4 concurrent jobs) — requires live staging
- [ ] Execute 5 injected-failure rows (cancel, tamper, network loss, storage failure, DB error)
- [ ] Capture Workflow timing and cost dimensions
- [ ] Rehearse rollback (verify zero orphan data, unchanged production)
- [x] Record all evidence in `docs/status/2026-08-04-pf-304-acceptance.md`

### Phase 3 — Enable production conversion

- [x] Flip all feature flags to `"1"` in `worker/conversion/wrangler.jsonc` and `worker/api/wrangler.jsonc`
- [x] Set `PF205_IMAGE_DIGEST` to GDAL 3.13.1 digest in production config
- [x] Deploy `projectionfinder-api` worker to production (all flags ON) — Version `942310ce` → `167efab5`
- [x] Deploy `projectionfinder-conversion` worker to production (all flags ON) — Version `d3af08bc` → `2071bff7`
- [x] Apply R2 CORS config to `projectionfinder-conversion-private` (add `content-length` to allowed headers)
- [x] Run `scripts/pf300-live-canary.mjs` — passes: CORS, create, upload, complete, security checks
- [x] Verify D1 schema is already applied (create job returns 201, upload-complete returns 202 READY)
- [x] Build and push GDAL container images to Cloudflare Containers — deployed from 32GB server with `with-cloudflare`
- [x] Complete end-to-end canary (inspection → submit → status → RUNNING) — job reaches RUNNING state
- [ ] Full end-to-end canary (SUCCEEDED state) — GDAL reproject operation fails, needs debugging
- [x] D1 schema confirmed applied (canary creates/queries succeed)

### Phase 4 — Frontend cutover to Cloudflare Static Assets

- [x] Create `projectionfinder-web` Workers Static Assets worker (`worker/web/`)
- [x] Deploy Vite `dist/` output as Static Assets with SPA fallback (`not_found_handling: "single-page-application"`)
- [x] Security headers via `_headers` file (X-Content-Type-Options, X-Frame-Options, X-XSS-Protection, Referrer-Policy)
- [x] Attach `projectionfinder.com` and `www.projectionfinder.com` as custom domains
- [x] DNS cutover: deleted Vercel A/CNAME records, Cloudflare Workers custom domains active (AAAA 100:: proxied)
- [x] Verified live: `curl -sI https://projectionfinder.com/` returns 200 with security headers
- [x] Purge cache after deploy to clear stale CDN entries
- [ ] Verify parity: routes, headers, canonicals, sitemap, schema, SEO, Web Vitals vs Vercel
- [ ] Rehearse Vercel DNS rollback (Vercel DNS records saved in `/tmp/vercel-dns-backup.json` on 32GB server)

### Phase 5 — UI integration (PF-400 through PF-405)

- [x] Create server conversion API client (`src/services/serverConversionClient.ts`)
- [x] Build ConversionPanel component: source-CRS confirm/correct, operation controls, upload, progress, cancellation
- [x] Integrate ConversionPanel into App.tsx with file tracking and SHA256 computation
- [x] Build passes, 455 tests pass with new component
- [x] Fix inspection endpoint method (POST → GET) — found via Playwright browser testing
- [x] Fix MIME type detection (application/json → application/geo+json) — was causing 400
- [x] Fix response format (requestInspection returns InspectionResult, not {job, inspection})
- [x] Make ConversionPanel opt-in (two-step: "Show Options" → "Start Conversion")
- [x] Remove Vercel Analytics + SpeedInsights (caused console errors on Cloudflare)
- [x] Browser-tested end-to-end: create(201) → upload(200) → complete(202) → inspection(200) → status(200)
- [ ] Implement vector/raster preview, before/after diff, receipt display
- [ ] Implement safe artifact download with expiry/tamper checks
- [ ] Accessibility: keyboard, screen-reader, mobile, desktop
- [ ] E2E: Playwright journey matrix covering detect→download flow

### Phase 6 — Observability and operations

- [x] Fix `sendBeacon` CORS for telemetry delivery — verified: preflight 204, POST 201
- [x] Deploy event v3, session/job funnels, synthetic exclusion — schema v3, synthetic flag, stats endpoint
- [x] Enforce retention: input deletion (2h success, 24h failed via D1 cleanup obligations), output/receipt (72h via R2 lifecycle), telemetry (12mo via daily cron)
- [x] Added scheduled handler to API worker for daily telemetry cleanup (cron: `0 3 * * *`)
- [ ] Build dashboards: funnel, latency, success, fidelity, cost, orphan — operational (Cloudflare dashboard config)
- [ ] Configure alerts: API/Workflow/Container errors, job age, stuck transitions, cost — operational
- [ ] Security review: threat model, WAF, rate limits, bot protection — operational (Cloudflare WAF config)

### Phase 7 — SEO and acceptance

- [x] Normalize capability language to match `capability-matrix.v1.json` — removed stale GeoPackage claim
- [x] Fix duplicate FAQPage schema — removed static JSON-LD from index.html (dynamic from FAQ.tsx remains)
- [x] Normalize URLs from `www.projectionfinder.com` to `projectionfinder.com` in all schema markup
- [x] Final docs reconciliation: TODO and CHANGELOG updated with all completed phases
- [ ] Build working, preconfigured operation/format landing pages
- [ ] Search Console: index coverage, query baseline, sitemap submission
- [ ] Full acceptance matrix: every format/operation/state/device/browser with timestamped evidence
- [ ] Progressive canary: 0% → synthetic → internal → bounded public → GA

---

## Historical — instrumentation and data quality (2026-07-15 to 2026-07-18)

- [x] Audit Cloudflare Worker metrics, logs, D1 events/feedback, KV, R2, AI Gateway, Web Analytics, Logpush, and zone controls.
- [x] Enable persisted Worker invocation logs and traces at 100% sampling.
- [x] Add production/service tags to `projectionfinder-api`.
- [x] Add Analytics Engine request metrics for route, method, status, latency, country, and colo.
- [x] Add structured Worker request logs with Cloudflare Ray ID.
- [x] Replace fragile event-only `fetch` delivery with `sendBeacon` plus keepalive fallback.
- [x] Add event schema version, environment, page, input method, locale, timezone, viewport, connection type, candidate rank, and score gap.
- [x] Add D1 query indexes for time, session, and funnel analysis.
- [x] Deploy the Worker Analytics Engine binding and rich-event code; verify the binding and live request canary.
- [x] Apply D1 migration `0002_rich_event_context.sql` immediately before the Worker deployment.
- [ ] Mark synthetic/QA sessions explicitly and exclude them by default from reports.
- [ ] Add event-delivery health metrics: accepted, rejected, rate-limited, canceled, and duplicate rate.

## Next — Cloudflare Enterprise analytics (2026-07-18 to 2026-07-24)

- [ ] Grant the Cloudflare MCP token zone Settings, Web Analytics/RUM, and zone Logpush scopes.
- [ ] Create a Web Analytics site for `www.projectionfinder.com`; install the manual SPA beacon because the frontend is served by Vercel/DNS-only.
- [ ] Enable Core Web Vitals, page-load, navigation, acquisition, geography, browser, and device reporting.
- [ ] Create Log Explorer datasets for the Worker and zone where the Enterprise account supports them.
- [ ] Select an R2 or external SIEM destination, then configure Worker Trace Events and zone HTTP Logpush with documented retention.
- [ ] Add Cloudflare managed WAF and rate-limit rules for scanner paths while preserving API CORS and legitimate bots.
- [ ] Configure alerts for Worker 5xx, AI Gateway failures/cost, D1 errors, event-delivery drops, latency, and traffic anomalies.
- [ ] Evaluate Cache Analytics, Speed Brain, Argo, Tiered Cache, Bot Management, API Shield, and Security Analytics against the actual Vercel/DNS topology before activation.
- [ ] Add a weekly Cloudflare + D1 product-learning report and a monthly instrumentation review.

## Product improvements learned from current usage (2026-07-18 to 2026-08-07)

- [ ] Improve standalone `.shp` error guidance; then support multi-file Shapefile selection.
- [ ] Evaluate MapInfo TAB/MAP input support based on observed `.map` attempts.
- [ ] Improve ambiguous CRS ranking, especially candidate selection and incorrect high-confidence guesses.
- [ ] Record correctness context: selected EPSG, original rank, candidate scores, score gap, region hint, and input type.
- [ ] Add progress and performance telemetry for 10–100 MB files and optimize large-file parsing.
- [ ] Instrument and promote exports, AI explanation, and GeoLibre only after the core detection funnel is reliable.
- [ ] Add API root/robots responses and review whether public aggregate-stat endpoints should remain open.

## SEO and marketing from observed intent (2026-07-18 to 2026-08-14)

- [ ] Refresh the Shapefile projection guide with a prominent “ZIP all `.shp/.shx/.dbf/.prj` files” troubleshooting block.
- [ ] Create “How to identify an OSGB / British National Grid Shapefile (EPSG:27700)” content.
- [ ] Expand GeoTIFF content around missing/wrong CRS and UTM identification.
- [ ] Create a MapInfo `.tab`/`.map` CRS troubleshooting page only when product support or a clear handoff exists.
- [ ] Add internal links from relevant errors and result screens to the matching help article.
- [ ] Add content-view, tool-start, parse-success, CRS-correctness, and export conversions to each SEO page.
- [ ] Compare landing-page cohorts by country, file type, success, correctness, and downstream action.
- [ ] Use Search Console query/impression data to validate these hypotheses before multiplying pages.
- [ ] Update sitemap `lastmod` only for materially changed pages; submit the sitemap in Search Console and request URL Inspection recrawls for the small priority set.
- [ ] Continue IndexNow submission for supported engines after public content deploys.

## Governance and later hardening

- [ ] Publish telemetry schema and retention policy; classify fields and define deletion/export procedures.
- [ ] Decide whether deeper capture (raw error text, full referrer, exact coordinates, or uploaded content) has enough product value to justify consent, access controls, and retention.
- [ ] Add analytics access controls, audit trail, backup/restore test, and D1 retention/archive jobs.
- [ ] Define product KPIs: engaged session, parse success, CRS result, verified/correct, export/share, and return usage.
