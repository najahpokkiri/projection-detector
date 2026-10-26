# Changelog

## 2026-10-26 — Axis Spatial attribution (AXI-249)

- Replaced the retired "One-click GIS migration to cloud" and "agentic layer" taglines with "A free tool by Axis Spatial, applied research and engineering for spatial agent systems" in the app footer, all 13 blog footers, JSON-LD, `llms.txt`, `.well-known/llms.txt`, `index.md` and the markdown API. Attribution links now go to `axisspatial.com/work`.
- Result-page box now reads "Is this part of a larger spatial workflow? Axis Spatial builds AI systems around your team, data and tools." with a "Tell us about the work" link to `/work`. Dropped the old workflow assessment, the repeat-visitor ROI calculator variant and the "AI agents handle the hardest challenges" copy.

## 2026-08-04 — Production cutover execution (8GB + 32GB servers)

### Phase 1: Repository unified

- Fixed `deploy-env.sh` to source `axis-here.env` directly (strip single-quote wrapper)
- Added `.omo/`, `.opencode/`, `.codegraph/`, `deploy-env.sh` to `.gitignore`
- Verified build: `tsc --noEmit` passes for frontend, API, conversion, and web workers
- Verified tests: 455 frontend, 30 API, 93/104 conversion tests pass
- Created GitHub Actions auto-deploy workflow (`.github/workflows/deploy.yml`)

### Phase 2: PF-304 concurrency blocker resolved

- Amended PF-203 `maxConcurrentInspections` from 1 to 4 in `worker/conversion/src/inspection/protocol.ts`
- Updated `worker/conversion/src/inspection/service.ts` — `MAX_CONTAINER_WORK` derives from `PF203_LIMITS.maxConcurrentInspections`
- Updated `worker/conversion/container/server.py` — `work_slots = BoundedSemaphore(4)`
- Updated `pf203-container.test.mjs` tests 18-19 and `pf203-service.test.mjs` test 3 for 4-slot concurrency
- Recorded acceptance evidence in `docs/status/2026-08-04-pf-304-acceptance.md`

### Phase 3: Production conversion enabled — COMPLETE

- Flipped all feature flags to `"1"` in `worker/conversion/wrangler.jsonc` and `worker/api/wrangler.jsonc`
- Set `PF205_IMAGE_DIGEST` to GDAL 3.13.1 pinned digest in production config
- Deployed `projectionfinder-api` to production — all PF300/PF301 flags ON (Version `167efab5`)
- Deployed `projectionfinder-conversion` to production — all PF204/PF205 flags ON (Version `2071bff7`)
- **Container built and pushed from 32GB server** using `with-cloudflare` wrapper (broader token)
- Applied R2 CORS config to `projectionfinder-conversion-private` (added `content-length` to allowed headers)
- Live canary passes: CORS, create, upload, complete, security, inspection, submit → RUNNING
- D1 schema confirmed applied (create returns 201, upload-complete returns 202 READY)
- Remaining: GDAL reproject operation fails at execution — needs debugging

### Phase 4: Frontend DNS cutover to Cloudflare — COMPLETE

- Created `projectionfinder-web` Workers Static Assets worker (`worker/web/`)
- Deployed `dist/` as Static Assets with SPA fallback
- Added security headers via `_headers` file (X-Content-Type-Options, X-Frame-Options, X-XSS-Protection, Referrer-Policy)
- **Deleted Vercel A/CNAME DNS records** for `projectionfinder.com` and `www.projectionfinder.com`
- **Attached Cloudflare Workers custom domains** — `projectionfinder.com` + `www.projectionfinder.com` (AAAA 100:: proxied)
- Verified live: `curl -sI https://projectionfinder.com/` returns 200 with security headers
- Vercel DNS records saved on 32GB server for rollback (`/tmp/vercel-dns-backup.json`)

### Phase 5: UI integration — browser-tested

- Created server conversion API client (`src/services/serverConversionClient.ts`)
- Built ConversionPanel component with CRS confirm/correct, operation selection, progress, cancel
- Integrated into App.tsx with file tracking and SHA256 computation
- **Fixed 3 critical bugs found via Playwright browser testing:**
  1. Inspection endpoint: changed POST → GET (API expects GET, client sent POST → 404)
  2. MIME type: `application/json` → `application/geo+json` (API only accepts geo+json → 400)
  3. Response format: `requestInspection` now wraps correctly and calls `getJobStatus()` after inspection
- Made ConversionPanel opt-in (two-step: "Show Options" → "Start Conversion")
- Removed Vercel Analytics + SpeedInsights (caused console errors on Cloudflare)
- Browser-verified end-to-end: create(201) → upload(200) → complete(202) → inspection(200) → status(200)
- Confirmation panel shows: "Driver: GeoJSON • CRS: EPSG:4326 • Confidence: 100%"

### Phase 6: Observability

- sendBeacon CORS verified working (preflight 204, POST 201)
- Event v3, synthetic exclusion, stats endpoint all verified (598 events in D1)
- Added scheduled handler to API worker for daily telemetry cleanup (cron: `0 3 * * *`, 12-month retention)
- R2 lifecycle configured: abort incomplete multipart 1d, expire objects 72h
- D1 cleanup obligations track input deletion (2h success, 24h failed)

### Phase 7: SEO and acceptance

- Removed duplicate FAQPage schema (static JSON-LD from index.html; dynamic from FAQ.tsx remains)
- Removed stale GeoPackage claim from SoftwareApplication featureList
- Normalized all schema URLs from `www.projectionfinder.com` to `projectionfinder.com`
- 0 console errors verified via Playwright headless browser test

## 2026-08-04 — Project unification and 8GB deploy hub setup

### Investigation and status report

- Investigated the full project state across local Mac, 32GB server, 8GB server, Cloudflare, Vercel, and GitHub.
- Discovered local Mac was 59 commits behind GitHub `origin/main` (stalled at March 2026 SEO work, server had pushed the full ProjectionFinder programme PF-000 through PF-304).
- Pulled all 59 commits to local Mac; now at `eca4379`.
- Wrote full production cutover prompt to `docs/prompts/PRODUCTION_CUTOVER_GOAL.md`.

### Decisions made

- **Repo structure**: Keep current flat structure (`src/` + `worker/` + `containers/` + `contracts/` + `infra/`).
- **Deploy hub**: Move projection-detector to 8GB server (`hetzner-8gb`, `94.130.230.35`). Leave 32GB for axis-spatial projects. Clean 32GB after all work done.
- **Auto-deploy**: Set up GitHub Actions to deploy on push to `main`.
- **PF-304 blocker**: Accept 4 concurrent jobs for MVP (increase `maxConcurrentInspections` from 1 to 4).
- **Frontend**: Move from Vercel to Cloudflare Workers Static Assets now.
- **Containers**: Build and deploy both vector + raster GDAL containers.
- **Feature flags**: Flip all to `"1"` in one production deploy.

### 8GB server setup

- Generated SSH deploy key `projection_detector_deploy` and added as read-write deploy key to `najahpokkiri/projection-detector` on GitHub.
- Cloned `projection-detector` to `/root/projection-detector` on 8GB server.
- Installed worker dependencies (`npm install` in `worker/api/` and `worker/conversion/`).
- Verified Cloudflare auth via `/root/.cloudflare/axis-here.env` (account `najah@axisspatial.com`, ID `273beb17528520d93846cfb8a765b5fa`).
- Created `deploy-env.sh` helper script for sourcing Cloudflare credentials.
- Verified wrangler can see existing `projectionfinder-api` deployments.

### Documentation

- Updated `TODO.md` with 7-phase production cutover plan.
- Updated this changelog.

## 2026-07-15 — Advanced analytics and growth planning

### Enabled live in Cloudflare

- Enabled persisted Worker traces for `projectionfinder-api` at 100% sampling.
- Confirmed persisted invocation logs and Worker logs at 100% sampling.
- Set Cloudflare log/trace destination to the built-in Cloudflare observability platform.
- Added Worker tags `projectionfinder`, `production`, and `public-api`.
- Deployed Analytics Engine dataset binding `projectionfinder_api_analytics`.
- Deployed structured request metrics/logging and rich D1 event ingestion.
- Applied and verified the D1 event-schema migration and reporting indexes.
- Verified live health (200), event ingestion (201), CORS, and schema-v2 D1 readback with a synthetic canary.

### Implemented in the repository

- Added Analytics Engine binding `projectionfinder_api_analytics` and structured request metrics for route, method, status, latency, country, and colo.
- Added structured Worker request logs with Cloudflare Ray ID and scanner-route classification.
- Added product-event schema v2 dimensions: environment, page, input method, locale, timezone, viewport, connection, candidate rank, and score gap.
- Changed event delivery to prefer `navigator.sendBeacon()` with keepalive `fetch()` fallback.
- Added D1 migration `0002_rich_event_context.sql` with rich-event columns and reporting indexes.
- Added the dated analytics/growth/SEO roadmap and root TODO list.
- Corrected the search-notification script so it no longer claims Google accepted the retired unauthenticated sitemap ping.

### Audit findings recorded

- Separated production usage from QA-contaminated totals.
- Identified upload recovery, standalone Shapefile packaging, MapInfo attempts, ambiguous CRS correctness, large-file performance, event-delivery cancellation, scanner traffic, and low downstream-feature use as the first product-learning priorities.
- Converted observed Shapefile, OSGB, GeoTIFF, and MapInfo intent into SEO hypotheses with measurement gates.

### Pending external control-plane work

- Grant zone-scoped RUM/Settings/Logpush permission to the Cloudflare MCP token.
- Create/install the Cloudflare Web Analytics SPA beacon.
- Select a Logpush/Log Explorer destination and retention policy before exporting full logs.
- Submit changed URLs through Google Search Console after material public SEO content changes.
