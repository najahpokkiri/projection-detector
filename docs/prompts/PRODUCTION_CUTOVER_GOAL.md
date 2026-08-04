# ProjectionFinder Production Cutover — Full Execution Prompt

**Created:** 2026-08-04
**Repository:** `/Users/najah/Documents/projects/projection-detector` (local), `/root/projection-detector` (32GB server)
**GitHub:** `najahpokkiri/projection-detector` @ `eca4379`
**Product:** `projectionfinder.com` + `api.projectionfinder.com`
**Cloudflare account:** `273beb17528520d93846cfb8a765b5fa` (najah@axisspatial.com)

---

## Context

The ProjectionFinder project has been under active development across multiple locations:

- **Local Mac** (`/Users/najah/Documents/projects/projection-detector`): Browser-only Vite app (frontend). Was 59 commits behind, now synced to `eca4379`.
- **32GB server** (`hetzner-32gb-1`, `89.167.96.65`): Full stack — workers, containers, contracts, infra, status docs. All work pushed to GitHub `main`.
- **8GB server** (`hetzner-8gb`, `94.130.230.35`): projection-detector deploy hub. Cloudflare auth via `/root/.cloudflare/axis-here.env` (account `najah@axisspatial.com`, ID `273beb17528520d93846cfb8a765b5fa`).
- **Cloudflare**: 4 Workers deployed (all feature flags OFF), 3 D1 databases, 3 R2 buckets, 2 Workflows, KV, Analytics Engine, AI binding.
- **Vercel**: Frontend deployed ~17 days stale.

### What is live but dark

| Worker | Domain | Deployed | Features |
|---|---|---|---|
| `projectionfinder-api` | `api.projectionfinder.com` | Jul 15–16 | All flags `0` |
| `projectionfinder-api-staging` | `api.staging.projectionfinder.com` | Jul 18 | All flags `0` |
| `projectionfinder-conversion` | (no domain, service-bound) | Jul 16 | All flags `0` |
| `projectionfinder-conversion-staging` | (no domain, service-bound) | Jul 18 | All flags `0` |

### Where the programme stalled

The master plan (`docs/PROJECTIONFINDER_MASTER_IMPLEMENTATION_PLAN_2026-07-15.md`) defines 10 waves, 52 tasks (PF-000 through PF-905). Progress as of last commit (`eca4379`, Jul 18):

**Completed/accepted:**
- PF-000 through PF-005: Authority baseline, telemetry, transform safety, contract freeze, capability matrix, fixture corpus
- PF-100 through PF-105: Native GDAL proof, service binding, private R2/D1, workflow proof, runtime hosting closure, architecture freeze
- PF-200 through PF-203: API modularization, platform provisioning, job state repository, safe inspection service
- PF-204, PF-205: Vector workflow, receipt finalization (implemented, not production-accepted)
- PF-300, PF-301, PF-302: Public job API, job lifecycle, security controls (implemented, flags off)
- PF-303: Integration suite (partially accepted — staging cold/warm lifecycles pass)
- PF-500: Browser worker (evidence closed)
- PF-600: Local raster inspection (evidence closed)

**Active blocker — PF-304 (staging and canary):**
- Cold lifecycle: PASS (4,630 ms Container runtime at 15-second limits)
- Warm lifecycle: PASS (4,461 ms Container runtime)
- **8-job concurrent load: FAIL** — `maxConcurrentInspections: 1` in PF-203 conflicts with PF-303's 8-concurrent-lifecycle requirement. Each lifecycle consumes 5 rate-limit admissions. Staging rate limit raised to 80/60s, but the single-inspection semaphore blocks.
- Cancellation/tamper failure rows: NOT WITNESSED
- Workflow timing/cost dimensions: NOT CAPTURED
- Rollback rehearsal: NOT COMPLETED

**Blocked downstream:**
- PF-305 (mock server/handoff): blocked on PF-304
- PF-400 through PF-405 (guided product journey UI): blocked on PF-305
- PF-501 through PF-503 (vector breadth/compression): blocked on PF-500/PF-204
- PF-600 through PF-603 (raster path): PF-600 evidence closed, but PF-601+ not started
- PF-700 through PF-702 (lossy raster): optional, deferred
- PF-800 through PF-804 (observability/operations): partially implemented (telemetry exists)
- PF-900 through PF-905 (SEO, acceptance, rollout, closeout): not started

### Axis-marketing unification reference

The axis-marketing repo was unified into:
```
axis-marketing/
├── apps/
│   ├── website/          # Next.js on Vercel (push to deploy)
│   └── leads-worker/     # Cloudflare Worker + D1 (wrangler deploy)
├── docker-compose.yml
├── AGENTS.md / CLAUDE.md  # byte-identical
├── DECISIONS.md / TODOS.md / CHANGELOG.md
└── docs/canonical/       # every decision tracked
```

Key actions taken:
1. Removed retired German app + Supabase
2. Deployed leads worker with D1 migration
3. Cleaned Vercel env vars
4. Set up 8GB server with deploy key
5. Everything documented in canonical docs

---

## Objective

Complete the ProjectionFinder production cutover: unify the scattered codebase, enable the conversion API, deploy all workers with features live, cut over the frontend, and ship the full product journey:

> **detect → explain → confirm/correct → repair → reproject → convert → compress/package → preview → download**

---

## Execution plan

### Phase 1: Unify and clean the repository

1. **Pull and verify** — local is now at `eca4379`. Verify the full tree is clean and matches `origin/main`.
2. **Reconcile local untracked files** — `.opencode/`, `docs/seo/`, `docs/EO_PIPELINE_BUILDER_MARKET_RESEARCH.md`, `scripts/bing_*.py`, `scripts/gsc_*.py` are untracked. Decide: commit, .gitignore, or remove each.
3. **Install worker dependencies** — run `npm install` in `worker/api/` and `worker/conversion/` locally.
4. **Verify local build** — `npm run validate`, `npm run build`, worker typechecks.
5. **Run worker tests** — `worker/api` vitest suite, `worker/conversion` node:test suite.

### Phase 2: Resolve the PF-304 staging blocker

The concurrent load failure is the critical blocker. Options:
- **Option A**: Increase `maxConcurrentInspections` from 1 to N (requires a PF-203 architecture decision amendment and evidence that the Container handles concurrency safely)
- **Option B**: Accept a lower concurrent-load threshold for MVP (e.g., 2–4 concurrent jobs instead of 8) and document the deferral
- **Option C**: Use a pool of pre-warmed Container instances (requires architecture change)

After resolution:
1. Complete the 10-run cold/warm/load matrix
2. Execute the 5 injected-failure rows (cancel, tamper, network loss, storage failure, DB error)
3. Capture Workflow timing and cost dimensions
4. Rehearse the rollback (verify zero orphan data, unchanged production)
5. Record all evidence in `docs/status/`

### Phase 3: Enable production conversion

1. **Apply D1 migrations** to production databases:
   - `projectionfinder-conversion-jobs`: migrations 0001–0004
   - `projectionfinder-feedback`: if needed
2. **Deploy conversion worker** with feature flags:
   - Flip `PF204_*`, `PF205_*`, `PF300_*`, `PF301_*` from `"0"` to `"1"`
   - Keep `PF302_SERVER_ENABLED` controlled (enable server path)
   - Deploy via `wrangler deploy` from the 32GB server (has `with-cloudflare` wrapper)
3. **Deploy API worker** with feature flags:
   - Flip `PF300_*`, `PF301_*` from `"0"` to `"1"`
   - Deploy via `wrangler deploy`
4. **Deploy containers** — build and push GDAL vector and raster images to Cloudflare Containers
5. **Smoke test production** — run `scripts/pf300-live-canary.mjs` against `api.projectionfinder.com`

### Phase 4: Frontend cutover

Per the master plan (PF-ADR-001), move the Vite SPA from Vercel to a dedicated `projectionfinder-web` Workers Static Assets deployment:

1. **Build** — `npm run build` produces `dist/`
2. **Create `projectionfinder-web` Worker** — deploy `dist/` as Static Assets with SPA fallback
3. **Verify parity** — routes, headers, canonicals, sitemap, schema, SEO, Web Vitals vs Vercel
4. **Canary** — attach `projectionfinder.com` and `www.projectionfinder.com` as custom domains
5. **Rollback drill** — verify Vercel DNS rollback works
6. **Cut over** — switch apex/`www` DNS from Vercel to Cloudflare (proxied)

### Phase 5: UI integration (PF-400 through PF-405)

The frontend must call the conversion API and present the full journey:

1. **Conversion UI** — source-CRS confirm/correct, operation controls, upload, progress, cancellation
2. **Preview** — vector/raster preview, before/after diff, receipt display
3. **Download** — safe artifact download with expiry/tamper checks
4. **Accessibility** — keyboard, screen-reader, mobile, desktop
5. **E2E** — Playwright journey matrix covering the full detect→download flow

### Phase 6: Observability and operations

1. **Event v3** — fix `sendBeacon` CORS, synthetic exclusion, cross-store correlation
2. **Dashboards** — funnel, latency, success, fidelity, cost, orphan
3. **Alerts** — API/Workflow/Container errors, job age, stuck transitions, cost
4. **Retention** — input deletion (2h success, 24h failed), output/receipt (72h), telemetry (12mo)
5. **Security review** — threat model, WAF, rate limits, bot protection

### Phase 7: SEO and acceptance

1. **Normalize capability language** — match UI to `capability-matrix.v1.json`
2. **Fix schema** — duplicate FAQPage, stale GeoPackage/PWA claims
3. **Landing pages** — only for working, preconfigured capabilities
4. **Search Console** — index coverage, query baseline, sitemap submission
5. **Full acceptance matrix** — every format/operation/state/device/browser with timestamped evidence
6. **Progressive canary** — 0% → synthetic → internal → bounded public → GA
7. **Final docs reconciliation** — PRD, TODO, roadmap, ADR, changelog, handoffs

---

## Constraints

- **Cost cap**: USD 500/month hard ceiling (owner indicated capacity to USD 1,000/month with approval)
- **No accounts**: random short-lived bearer capability, no recovery
- **Privacy**: local is default; server path is explicit opt-in; no silent fallback
- **No shared resources**: do not touch Axis/GIS/GeoLibre/other Cloudflare resources
- **No Pages**: do not recreate retired `projectionfinder.pages.dev`
- **No external API**: do not use external conversion services
- **No shared server**: do not use 32GB/8GB servers as production runtime
- **AI is explanation-only**: never let AI select CRS, receive raw geometry, or execute operations
- **Every transform fails closed**: no artifact on failure
- **Raw files never retained** for analytics, testing, support, or audit

---

## Decisions (made 2026-08-04)

1. **Repo structure**: Keep current flat structure (`src/` + `worker/api/` + `worker/conversion/` + `worker/md/` + `containers/` + `contracts/` + `infra/`)
2. **Deploy source**: 32GB server (`hetzner-32gb-1`, `89.167.96.65`) — has `with-cloudflare` wrapper, wrangler auth, all infra scripts. Local Mac stays clean (code + commits only, no deploy artifacts).
3. **GitHub Actions**: Set up auto-deploy on push to `main` so deploys are automated (not manual SSH). GitHub is the single source of truth.
4. **PF-304 blocker**: Accept 4 concurrent jobs for MVP (increase `maxConcurrentInspections` from 1 to 4). Document deferral of full 8-job concurrency.
5. **Frontend hosting**: Move from Vercel to Cloudflare Workers Static Assets now (per master plan PF-ADR-001). Create `projectionfinder-web` worker.
6. **GDAL containers**: Build and deploy both vector + raster containers.
7. **Feature flags**: Flip all to `"1"` in one production deploy.

## Cloudflare operations

All Cloudflare CLI/API commands run from the 32GB server through the `with-cloudflare` wrapper:

```bash
ssh hetzner-32gb-1 "cd /root/projection-detector && with-cloudflare npx wrangler ..."
```

For GitHub Actions auto-deploy, store Cloudflare API tokens as repository secrets. The workflow runs `wrangler deploy` on push to `main`.

Capture redacted before/after config, IDs, versions, and rollback commands. Never copy credentials into the repository.

---

## Success criteria

The programme is complete when:

1. `projectionfinder.com` serves the full detect→download journey
2. `api.projectionfinder.com` accepts conversion jobs and returns receipts
3. Browser-local path works for detection, small conversions, preview, download
4. Server path works for heavy/native conversions with GDAL containers
5. All feature flags are ON in production
6. Telemetry, dashboards, alerts, and retention are operational
7. Cost remains under USD 500/month
8. Rollback to Vercel is tested and documented
9. SEO pages match live capabilities
10. All 87 baseline TODO items have evidence-linked dispositions
11. Repository is committed and pushed with no unrelated work
