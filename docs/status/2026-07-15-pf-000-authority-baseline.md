# PF-000 authority and drift baseline

Captured at `2026-07-15T23:30:22Z` before ProjectionFinder implementation work.

## Repository authority

- Authoritative plan: `docs/PROJECTIONFINDER_MASTER_IMPLEMENTATION_PLAN_2026-07-15.md`
- Branch and commit: `main` at `7eb8f3544dc7fd216cd9482ef488a1101abfd0ef`, equal to `origin/main`
- Tracked tree: no modified tracked paths at baseline
- Protected pre-existing untracked paths: `.opencode/**` and `docs/planning/2026-07-15-projectionfinder-master-plan/**`
- Local gate: `npm run validate` passed 33 files and 419 tests; the baseline still emits React `act(...)` warnings and reports seven-month-old browser compatibility data
- Worker gate: `npm --prefix worker/api run typecheck` passed
- Tracked generated state requiring later cleanup: nine `worker/api/.wrangler/state/**` SQLite, WAL, and SHM files; `.wrangler` is not yet ignored

## Live ProjectionFinder authority

- Cloudflare account: `273beb17528520d93846cfb8a765b5fa`
- Zone: `projectionfinder.com`, ID `56d7924bbc049673c25b1421c012b782`, active, Enterprise Website
- Frontend rollback baseline:
  - apex A `216.198.79.1`, DNS-only, record `c33ac6562c52c65a9d75dd4287de23bd`
  - `www` CNAME `16f650990bf18153.vercel-dns-017.com`, DNS-only, record `606eb7bbac34c7c0735519f7cafb6206`
- API custom domain: `api.projectionfinder.com` -> `projectionfinder-api`, domain record `dfe14dad9fdc54ee0ef774260ae729640a9a85e3`; proxied AAAA DNS record `53c88f298e39f37346affb3d93176208`
- Current API deployment: deployment `3d475ed5-b0ef-4f6f-b459-a064c8649838`, version 5 `3e8a78b7-cf9e-4468-ba08-9e384437a93d`, created `2026-07-15T11:23:48.16983Z`
- Current API bindings: AI; `ALLOWED_ORIGINS`; Analytics Engine dataset `projectionfinder_api_analytics`; D1 `c65be9ed-41b2-41f9-b7f7-b79759cd0453`; `DEFAULT_AI_MODEL`; KV `2ddf3a331700429799d3a43657edd1a2`; R2 `projectionfinder-projects`; `PROJECT_TTL_SECONDS`
- API observability: logs and traces enabled and persisted at 100% head sampling
- Product storage: D1 `projectionfinder-feedback`; R2 `projectionfinder-projects`; no conversion-job D1 or private conversion bucket exists
- Product orchestration: no ProjectionFinder Workflow, Queue, or Container exists. Existing `benchmark-run`, `brand-visibility-jobs`, and all other orchestration resources are out of scope
- Pages: no ProjectionFinder Pages project exists; `here-hackathon-berlin` is unrelated
- Zone security baseline: minimum TLS 1.0; Always Use HTTPS off

## Contradiction and risk register

1. Production telemetry is not trustworthy until PF-001 proves one exactly-once synthetic path through browser, Worker log, Analytics Engine, and D1.
2. Transform/export can return original coordinates after failure and transforms only two envelope corners; PF-002 must fail closed and densify/reference-test envelopes before conversion exposure.
3. Existing UI says files never leave the browser; the accepted architecture adds only explicit per-job cloud opt-in and must remove contradictory universal claims without alarmist copy.
4. GeoPackage is inspection-only today while metadata/schema copy implies broader support; the capability matrix is the source for UI and SEO claims.
5. The repository passes its legacy gate but warnings, stale browser data, old E2E assertions, tracked Wrangler state, and absent contract/fidelity/security suites remain unresolved.
6. The plan's Cloudflare snapshot matches current resource topology; only the exact current deployment/version IDs above supersede generic version wording.

## No-touch resources and rollback invariants

- Preserve `.opencode/**`, planning inputs, unrelated working files, and unrelated processes.
- Do not create or operate on `predictionfinder.com` or any look-alike domain.
- Do not recreate `projectionfinder.pages.dev` or any ProjectionFinder Pages project.
- Do not mutate Axis Spatial, GIS Agent Arena, GeoLibre, `benchmark-run`, `brand-visibility-jobs`, shared queues/workflows/tunnels/Durable Objects, unrelated D1/R2/KV/Workers, MX/TXT records, or other account resources.
- Run every Cloudflare CLI/API command through `/usr/local/bin/with-cloudflare`; do not persist credentials.
- Keep the apex and `www` Vercel targets unchanged until the Static Assets parity, canary, and rollback gates pass.
- Keep new server conversion features disabled until PG-00 and the applicable later proof gates pass.

## PF-000 disposition

Accepted for dependency purposes: the current tracked baseline is clean, protected untracked paths and no-touch resources are recorded, local and Worker baseline gates are reproduced, live ProjectionFinder IDs/configuration are captured, and contradictions are explicit. Repeat this inventory before any live mutation or if repository/live drift is observed.
