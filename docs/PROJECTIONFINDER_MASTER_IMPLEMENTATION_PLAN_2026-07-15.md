# ProjectionFinder Master Implementation Plan

**Authority date:** 2026-07-15  
**Repository:** `/root/projection-detector`  
**Product:** `projectionfinder.com` and `api.projectionfinder.com`  
**Status:** Authoritative implementation plan; this document supersedes conflicting forward-looking requirements in the three source briefs, `TODO.md`, the PRD, roadmaps, handoffs, SEO documents, and historical ADR guidance. Historical records remain evidence, not current authority.  
**Execution shape:** 10 waves, 52 tasks. Sol/Medium integrates; Terra/High owns backend/platform; Luna/High owns frontend/visual QA.  
**Planning-run boundary:** This plan was produced read-only with respect to Cloudflare. It authorizes no change by itself.

## 1. Evidence vocabulary and authority

Every material current-state assertion uses one of these labels:

- **[confirmed repository state]** Directly observed in source, tests, fixtures, configuration, or Git history at local and `origin/main` commit `64ecee8`.
- **[confirmed live state]** Directly observed through read-only production/browser probes or Cloudflare API, Wrangler, D1, R2, Analytics Engine, or GraphQL queries on 2026-07-15 UTC.
- **[documented-only]** Claimed by a repository document or brief but not independently reproduced.
- **[contradicted]** A documented claim conflicts with current repository or live evidence.
- **[inferred]** The best conclusion from confirmed evidence, but not directly measured.
- **[unresolved]** Evidence is absent, inaccessible, internally inconsistent, or requires an external decision.

Authority order for implementation is: this master plan and its frozen machine-readable contracts; accepted test/fixture evidence; current repository state; confirmed live state; then historical documentation. When live state drifts, stop and reconcile it rather than silently adapting the plan.

## 2. Product outcome and boundaries

ProjectionFinder will become a complete, evidence-producing workflow:

> **detect → explain → confirm/correct → repair → reproject → convert → compress/package → preview → download**

This is a free, no-account MVP whose commercial purpose is to validate demand, learn which formats and operations people need, improve the service, and create an attributable path to sponsor `axisspatial.com`. Optimize for fast, useful release and measurable acquisition rather than enterprise account, archive, recovery, or SLA scope. The initial Cloudflare operating cap is **USD 500 per month**; the owner has indicated capacity up to USD 1,000 per month, but exceeding USD 500 requires a new explicit approval.

The product remains useful without an account and without uploading a file. Deterministic CRS and transformation code owns truth. AI may explain deterministic results and recommend compression presets from sanitized metadata and a user-stated goal, but may not select a CRS, receive raw geometry/file content, override deterministic prohibited-class rules, mutate coordinates, or execute a lossy operation without explicit user confirmation.

### Mandatory outcomes

1. Detect and explain known, candidate, ambiguous, and unknown CRS cases without false certainty.
2. Require explicit source-CRS confirmation before any coordinate-changing operation.
3. Make assignment, repair, reprojection, conversion, packaging, lossless compression, and lossy reduction distinct operations with distinct warnings and receipts.
4. Preserve the current browser-local path for detection, `.prj`, reports, previews, and proven small-vector conversions.
5. Add an explicitly opt-in server path for heavy/native conversions using product-scoped resources and native GDAL.
6. Produce verifiable artifacts, previews, hashes, receipts, progress, cancellation, expiry, and failure evidence.
7. Support vector conversion and reversible packaging first; GeoTIFF/COG lossless optimization second; optional raster lossy compression only after a separate quality/safety gate.
8. Establish usable telemetry, security controls, observability, canaries, rollback, operating procedures, and evidence-backed SEO acquisition.

### Non-goals and protected boundaries

- Do not recreate the retired `projectionfinder.pages.dev` mirror. **[confirmed repository state]** Pages retirement is intentional.
- Do not reference, scope, or operate on unrelated look-alike domains.
- Do not reuse or modify Axis Spatial, GIS Agent Arena, GeoLibre, shared queues/workflows/tunnels/Durable Objects, or unrelated account resources.
- Integrate GeoLibre through the existing handoff/share boundary; do not rebuild it.
- Do not make AI part of deterministic geospatial execution.
- Do not introduce accounts, billing, teams, or permanent storage in the first mandatory release.
- Do not promise universal format support, universal 2 GB browser support, or zero-loss transformations without fixture evidence.
- Do not make optional lossy raster delivery a blocker when its quality gate correctly results in deferral.

## 3. Baseline evidence snapshot

### 3.1 Repository and product behavior

| Claim | Evidence | Status | Planning consequence |
|---|---|---|---|
| The application is a Vite/React SPA on Vercel with a Cloudflare Worker API; its standard build emits `dist`. | `package.json`, `vite.config.js`, `vercel.json`, `worker/api/**` | **[confirmed repository state]** | Migrate the SPA to ordinary Workers Static Assets behind a preview/canary, retain Vercel only as bounded rollback, and never restore Pages. |
| Browser parsers cover Shapefile ZIP, GeoJSON, GeoTIFF metadata/preview, GeoPackage CRS/layer metadata, CSV, XLSX, pasted coordinates, and WKT. | `src/services/parsers/**`, parser tests | **[confirmed repository state]** | Preserve and harden these paths; distinguish metadata inspection from full feature conversion. |
| GeoPackage currently yields CRS/layer metadata but no feature stream. | GeoPackage parser and tests | **[confirmed repository state]** | UI/SEO must say “inspect” until server conversion is accepted. |
| Candidate generation, plausibility scoring, UTM zone support, axis variants, AI explanation, feedback, corrected GeoJSON, `.prj`, and reports exist. | Current services/components/tests | **[confirmed repository state]** | Do not repeat them as greenfield tasks. Extend through stable contracts. |
| Current vector export is WGS84 GeoJSON plus `.prj`, WKT/PROJ4, case report, and transformation report; there are no general format writers, repair engine, GDAL runtime, packaging engine, or COG writer. | Export/transformation services and dependency tree | **[confirmed repository state]** | All broader conversion/compression is new work. |
| Failed or unknown transformations can silently return original coordinates, and bounding boxes transform only two corners. | `src/services/transformService.ts` | **[confirmed repository state]** | This is a release-blocking correctness defect; all transforms must fail closed and envelopes must be densified. |
| ADR-006 describes heavy Web Worker execution, but no browser Web Worker implementation exists. | ADR-006 and absence of `src/workers/**` | **[contradicted]** | Measure and implement an actual worker fast path or supersede the claim. |
| The UI says files never leave the browser. | Current production UI and copy | **[confirmed live state]** | Local remains default. Server execution requires explicit consent and revised scoped privacy copy. |
| `npm run validate` passes formatting, lint, typecheck, and 419 tests across 33 files; Worker typecheck passes. | Reproduced locally on 2026-07-15 | **[confirmed repository state]** | Preserve as the minimum local gate; add job, fidelity, security, E2E, and visual coverage. |
| React tests emit `act(...)` warnings, browser compatibility data is stale, and E2E assertions describe the older product. | Test output, `e2e/app.spec.ts`, Playwright/Vite config | **[confirmed repository state]** | Remove warnings and rebuild E2E as part of acceptance, not as cleanup afterward. |
| `.wrangler/state` SQLite files are tracked under `worker/api`. | Git index | **[confirmed repository state]** | Remove generated state from tracking without deleting unrelated local state; add ignore coverage. |

### 3.2 Live Cloudflare and production state

Snapshot values are diagnostic, not durable product KPIs; traffic continued during the read-only survey.

| Claim | Read-only evidence | Status | Planning consequence |
|---|---|---|---|
| Account `273beb17528520d93846cfb8a765b5fa` is accessible; the zone is active on Enterprise Website while the account object reports `standard`. | Account/zone APIs | **[confirmed live state]** | Treat product-by-product entitlement as evidence-bound, not implied by the zone label. |
| Apex and `www` are DNS-only Vercel targets; `api` is a proxied custom domain for `projectionfinder-api`; no ProjectionFinder Pages project exists. | DNS, Worker domains, Pages inventory | **[confirmed live state]** | Preserve as the rollback baseline, then canary and move apex/`www` to a product-specific Static Assets Worker after parity proof. |
| `projectionfinder-api` has five versions; version 5 was uploaded 2026-07-15 11:23 UTC. It binds D1, KV, R2, Analytics Engine, Workers AI, and AI Gateway `pi`; logs/traces persist at 100% head sampling. | Worker settings/deployments/versions | **[confirmed live state]** | Capture exact pre-change version/config before future deployments; use version rollback plus app flags. |
| The product D1 contains only feedback/event storage. At the end of the survey it held 208 events from 87 session IDs and 4 feedback rows; two feedback messages were explicit tests. | Remote read-only D1 queries | **[confirmed live state]** | The sample is small and QA-contaminated. It cannot prove demand, retention, or conversion. |
| Event delivery from the live SPA is broken for `sendBeacon`: credentials are included but preflight lacks `Access-Control-Allow-Credentials`; `sendBeacon` acceptance prevents fallback. | Browser console plus safe OPTIONS probe and source review | **[confirmed live state]** | Repair and prove telemetry before using behavioral numbers or launching new funnels. |
| D1 fields needed for environment/page/cohort analysis are absent from almost every historical event; Analytics Engine began later and has far fewer request datapoints. | D1/Analytics Engine aggregates | **[confirmed live state]** | Establish an event contract, synthetic separation, identity rules, and cross-store correlation. |
| Public `/health`, feedback stats, and event stats respond; API root and robots return 404. | Safe GET probes | **[confirmed live state]** | Decide and test public/admin exposure; add intentional API root/robots behavior. |
| The existing R2 bucket contains only small project JSON objects. It has incomplete-multipart cleanup but no object-expiration or CORS policy. | R2 inventory/lifecycle/CORS APIs | **[confirmed live state]** | Do not reuse it for raw conversion payloads. A new private bucket needs lifecycle and direct-upload controls. |
| No ProjectionFinder Container, Queue, Workflow, Durable Object, Turnstile widget, Access app, Logpush job, or Web Analytics property was confirmed. Account-level instances that do exist belong to other products. | Account inventories | **[confirmed live state]** | Provision only product-scoped resources after proof gates; leave shared resources untouched. |
| Workers analytics showed roughly 3,000 successful requests, hundreds of client disconnects, and one script exception across the observed window; zone traffic is dominated by API 404/scanner noise and excludes DNS-only Vercel page views. | Workers/zone GraphQL | **[confirmed live state]** | Do not interpret zone requests as site demand; separate scanner, synthetic, API, and Vercel RUM data. |
| No custom rate-limit/firewall rules were confirmed; bot AI/crawler protections are off; minimum TLS is 1.0 and Always Use HTTPS is off. Managed catalog presence does not prove activation. | Zone settings and ruleset APIs | **[confirmed live state]** | Establish product-specific compensating controls and obtain explicit authorization for zone-wide security changes. |
| API Shield returned “not entitled”; Web Analytics/RUM access returned an authorization error; Logpush is absent. | Product APIs | **[confirmed live state]** / **[unresolved]** | Do not make these mandatory dependencies. Use Worker validation/rate limiting/logging alternatives, then revisit entitlement. |
| The account currently has Workers Paid at USD 5/month and R2 Paid; no Workers for Platforms subscription is listed. Dispatch namespace access returns error `10121` with a purchase requirement. Billing history shows a USD 52.01 invoice offset by a matching USD 52.01 account credit. | Read-only subscription, dispatch and billing-history APIs on 2026-07-15 | **[confirmed live state]** | Standard Workers/Static Assets/Containers are already on the useful paid substrate. Do not purchase Workers for Platforms for ProjectionFinder. The exact remaining credit balance and expiry are not exposed by the inspected API. |
| Workers for Platforms costs USD 25/month and is designed for platforms that let customers or AI upload and run separate Worker scripts through dispatch namespaces. Cloudflare states account credits apply automatically to future transactions except Registrar. | Official Workers for Platforms pricing/product docs, official example repository, Cloudflare billing policy | **[documented-only]** / **[inferred]** | Its subscription would likely consume account credit, but that cannot be confirmed on a product-specific invoice without purchasing it. Credit eligibility does not make its multi-tenant machinery appropriate for this product. |

### 3.3 User and SEO evidence

| Claim | Evidence | Status | Consequence |
|---|---|---|---|
| Live data shows use of GeoJSON, Shapefile, GeoTIFF, and “other,” but only 13 recorded file selections and 18 parse successes in the snapshot. | D1 aggregates | **[confirmed live state]** | Use the format mix as a hypothesis, not a roadmap ranking signal. |
| Twelve article pages plus the blog index are published, with canonical, Article/FAQ schema, sitemap entries, tool links, and authority links. | `public/blog/**`, sitemap, production responses | **[confirmed repository state]** / **[confirmed live state]** | Preserve the content system; repair intent/copy/schema inconsistencies and measure landings. |
| Homepage metadata/schema claims GeoPackage support while the UI says it is coming soon; duplicate FAQPage JSON-LD appears live. | `index.html`, components, live DOM | **[contradicted]** | Normalize capability wording to the frozen matrix and remove duplicate schema. |
| Search Console, indexing, query, landing-page conversion, backlink, and Vercel RUM evidence was not available. | Repository and accessible live surfaces | **[unresolved]** | No new SEO topic is “evidence-backed” until query/indexing and landing conversion data are imported. |

## 4. Architecture decision record

### Decision PF-ADR-001: local-first plus one opt-in asynchronous native path

Adopt a hybrid architecture:

```mermaid
flowchart LR
  U[User file / coordinates] --> I[Browser inspection]
  I --> D[Deterministic CRS detection]
  D --> C[User confirms or corrects source CRS]
  C --> Q{Capability matrix}
  Q -->|Proven local operation| BW[Browser Web Worker]
  BW --> P[Preview + receipt]
  P --> DL[Local download]
  Q -->|Heavy/native operation; explicit consent| API[Public API Worker]
  API --> R2I[Private R2 input]
  API --> D1[(Conversion jobs D1)]
  D1 --> WF[Cloudflare Workflow]
  WF --> CS[Internal conversion service]
  CS --> GC[Native GDAL Container]
  GC --> R2O[Private R2 output]
  GC --> D1
  D1 --> API
  API --> P2[Progress / receipt / expiring download]
```

**Why:** browser JavaScript already provides a fast, private detection path. Native GDAL/PROJ/GEOS offers the broadest, most reproducible conversion and COG capability. Workers isolates are not general native-process runtimes, and a single async server path avoids duplicating sync and async failure semantics.

**Privacy:** local is the default and the UI never silently falls back from local to cloud. Choosing a server-only/heavy operation is the per-job opt-in. Accurate processing, retention, region-limit, and deletion language lives in the Terms and Privacy pages through normal footer access; do not add a warning banner or fear-oriented upload copy, and do not make contradictory “never uploads” claims.

**Service split:** keep `projectionfinder-api` as the public control plane. Add a private, no-custom-domain conversion service bound through a service binding to product-scoped Workflow/Container/storage. Never expose the Container directly.

### Runtime option decision matrix

| Option | Decision | Proof obligation / rejection reason |
|---|---|---|
| Ordinary Workers Static Assets | **Adopt for the frontend after parity canary.** Deploy the Vite `dist` output as a separate `projectionfinder-web` Worker with SPA fallback; static assets should bypass Worker execution. Keep frontend and API Workers separate for rollback while hosting the full product on Cloudflare. | Before DNS cutover, prove build reproducibility, preview URL, deep-link/404 behavior, `_headers`/redirects, canonical/robots/sitemap/schema, PWA/assets, browser E2E/visual/accessibility, cache behavior, Web Vitals, analytics attribution, custom domains, gradual rollout and instant rollback to Vercel. |
| Workers for Platforms | **Reject for ProjectionFinder. Do not purchase.** It is a USD 25/month dispatch system for running many customer/AI-authored Worker scripts, not a faster host for one trusted Vite application or native GDAL jobs. | Official example requires a dispatch Worker, dispatch namespace, script-upload API/token and per-user Worker mapping. None is a ProjectionFinder requirement, and it cannot replace Containers for native GDAL. Reopen only if ProjectionFinder later becomes a user-programmable code-hosting platform. |
| Existing browser JavaScript | **Use now** for deterministic detection, inspection, small proven vector operations, preview, and local export. Move heavy parsing/transforms into a real Web Worker. | PG-01 records supported format/size/latency/memory envelopes and main-thread responsiveness. |
| Browser GDAL/ogr2ogr Wasm | **Time-boxed comparative spike; not a mandatory production dependency.** | PG-03 must beat or materially extend the browser-JS path without unacceptable bundle, initialization, memory, CSP, cross-origin isolation, crash, and licensing costs. |
| Worker-isolate GDAL Wasm | **Reject as the general engine.** A tiny codec/validator is allowed only if separately proven. | 128 MiB isolate memory, script limits, and lack of native process/filesystem semantics make a general build high-risk. PG-04 records the bounded evidence and closes the option. |
| Native GDAL/ogr2ogr in Cloudflare Containers | **Preferred heavy engine, gated.** Use separate vector and raster images if size/attack-surface measurements justify it. | PG-02 proves drivers, fidelity, security sandbox, cold start, memory/disk, cancellation, determinism, image digest, and cost with representative/adversarial fixtures. |
| R2 + D1 + Workflows | **Use for the initial server path.** R2 moves bytes, D1 owns queryable job metadata, Workflow owns durable orchestration/retries. | PG-05 proves upload-to-expiry lifecycle, recovery, cancellation, retry, and cleanup. |
| Queues | **Defer until measured backpressure/fan-out requires them.** | Introduce only if PG-05/production metrics show Workflow invocation is insufficient. Messages carry references only, never file payloads. |
| Existing 32 GB host / other servers | **Do not use.** | The owner rejected a shared-server production fallback for this MVP. Shared ownership, availability, security, network, and operating responsibility also remain unproven; the referenced 8 GB server is unverified. |
| External conversion API | **Do not use.** | The owner rejected an external-API production fallback. Disable and measure a failed capability instead of exporting user content or adding another processor. |

Implementation must pin a current official GDAL release and OCI image by digest during PG-02; the planning snapshot observed GDAL 3.13.1 as current, but the implementation session must reverify it. Containers are ephemeral, receive termination signals, and have bounded memory/disk; design every job to resume or fail cleanly. Official limits references: [Containers](https://developers.cloudflare.com/containers/platform-details/limits/), [Workers](https://developers.cloudflare.com/workers/platform/limits/), [Workflows](https://developers.cloudflare.com/workflows/reference/limits/), [Queues](https://developers.cloudflare.com/queues/platform/limits/), and [R2 presigned URLs](https://developers.cloudflare.com/r2/api/s3/presigned-urls/).

## 5. Stable contracts

Contracts freeze in Wave 0 before Terra and Luna implement against them. Schema files live under `contracts/projectionfinder/`; generated types are outputs, never the authority.

| Contract | Required content | Primary producer → consumers |
|---|---|---|
| `capability-matrix.v1.json` | Input/output, inspection/detection/preview/repair/reproject/convert/package/compress support; runtime; size/feature/band limits; fidelity class; phase; caveats. | Sol → browser, API, UI, SEO, tests |
| `inspection-result.v1.schema.json` | File identity, driver/container, layers/bands, CRS evidence/candidates/confidence, axis order, extents, geometry types, validity, safety warnings, recommended runtime. | Terra → Luna/API/tests |
| `conversion-request.v1.schema.json` | Input artifact reference, confirmed source CRS, target CRS, ordered operation list, output format/options, compression/packaging, consent, client revision, idempotency key. | Luna/API → Terra |
| `job.v1.schema.json` | Job ID, owner capability, state, monotonic revision, timestamps, progress, operation summary, artifact refs, cancellation/retry/expiry, sanitized error. | API/Workflow → Luna/ops |
| `progress-event.v1.schema.json` | Revision, stage, bounded percentage, message code, timestamps, retry/cancel state. | Workflow → API/UI/analytics |
| `error.v1.schema.json` | Stable safe code, stage, retryable, user action, correlation ID; internal detail kept only in logs. | All runtimes → UI/ops |
| `artifact-manifest.v1.schema.json` | Input/output object keys, MIME, byte size, SHA-256, driver, expiry, access purpose, relation. | API/engine → receipt/download/cleanup |
| `conversion-receipt.v1.schema.json` | Evidence described below, versioned and downloadable beside each output. | Engine → user/QA/ops |
| `analytics-event.v3.schema.json` | Event name/version, environment, synthetic, pseudonymous session, job correlation, page/referrer/UTM, format/runtime/stage/outcome/duration/bytes/error; no geometry or filenames. | Browser/API/engine → D1/AE/ops |
| `openapi.v1.yaml` | Control-plane endpoints, auth/capability model, request/response schemas, error and idempotency semantics. | Terra → Luna/tests/docs |

### Operation semantics

- `assign_crs`: metadata assignment only; coordinates/pixels do not change.
- `repair`: a named, reversible-where-possible structural or geometry correction; never implicit. Record counts/types and losses.
- `reproject`: changes vector coordinates or raster grid into a target CRS; requires confirmed source and target.
- `convert`: changes encoding/container/driver; it does not imply repair or reprojection.
- `package`: bundles related files and manifest without changing data semantics.
- `compress_lossless`: changes representation without intended information loss; prove round-trip or invariant equivalence.
- `reduce_lossy`: intentionally discards information; requires a preset, preview, explicit consent, suitability classification, and quality metrics.

Every transform fails closed. Unknown CRS, unavailable grid, invalid pipeline, non-finite coordinate, overflow, or failed validation produces no artifact labeled as successful. Bounding boxes use densification or transformed feature extents, never only two corners.

### Job API and state machine

Minimum endpoints:

1. `POST /v1/conversions` creates a job and short-lived, job-scoped upload authorization.
2. `POST /v1/conversions/{id}/upload-complete` verifies object HEAD, size, checksum, and ownership, then begins inspection.
3. `GET /v1/conversions/{id}/inspection` returns safe inspection evidence and required confirmations.
4. `POST /v1/conversions/{id}/submit` accepts the confirmed revision and ordered operation request with an idempotency key.
5. `GET /v1/conversions/{id}` polls state/progress; conditional GET is supported.
6. `POST /v1/conversions/{id}/cancel` is idempotent and yields a terminal cancellation or a truthful too-late response.
7. `POST /v1/conversions/{id}/retry` creates/links an attempt without mutating the prior receipt.
8. `GET /v1/conversions/{id}/receipt` returns the immutable receipt after success or a failure receipt when safe.
9. `POST /v1/conversions/{id}/downloads/{artifact}` issues a short-lived, one-purpose download URL.

State transitions are monotonic and revisioned:

```text
CREATED → UPLOADING → READY → INSPECTING → NEEDS_CONFIRMATION
NEEDS_CONFIRMATION → QUEUED → RUNNING → VALIDATING → SUCCEEDED
Any nonterminal state → CANCELLING → CANCELLED
READY/INSPECTING/QUEUED/RUNNING/VALIDATING → FAILED
SUCCEEDED/FAILED/CANCELLED → EXPIRED
```

Retries create a new attempt number. Duplicate create/submit calls with the same ownership capability, normalized request hash, and idempotency key return the same result. A client may not skip inspection/confirmation, reference another job’s object, or download by object key.

### Receipt minimum

Each receipt records schema/contract version; job/attempt/correlation IDs; input and output hashes/sizes/MIME; detected driver, layers/bands, CRS and axis evidence; user-confirmed source/target; ordered operations; exact allowlisted GDAL operation representation (not a shell string); GDAL/PROJ/GEOS versions, enabled drivers, image digest, and grids; options, warnings, repairs, dropped/changed records, nodata/alpha/overviews/compression; timings, peak memory/disk, retries; fidelity metrics; expiry/deletion timestamps; and output artifact relationships. It contains no secret, signed URL, raw geometry, filename, email, IP, or unrestricted command.

## 6. Formats, fidelity, compression, and packaging

### Vector release order

1. **GA core:** Shapefile ZIP → inspect/detect/confirm/optional named repair/reproject to EPSG:4326/preview/download GeoJSON + receipt; GeoJSON → Shapefile ZIP; and CSV with explicit coordinate-column mapping ↔ GeoJSON. Named GA repairs are user-confirmed CRS assignment/correction and explicit `MakeValid`; never silently delete features, and preview/receipt any count, geometry-type, dimension, schema, or field loss.
2. **GA extended envelope:** attempt GeoPackage feature read/write, FlatGeobuf, GeoJSONSeq, and KML in the same release program, but expose each direction only after its own fixtures and fidelity cell pass. A failing extended format is disabled and instrumented rather than blocking the working GA core. Later formats follow the same per-cell flag rule.
3. Preserve sidecars, encodings, field names/types/widths, nulls, feature IDs where the driver permits; expose unavoidable truncation/loss in preview and receipt.
4. Packaging is deterministic: safe relative names, manifest, checksums, stable ordering/timestamps where possible, no absolute paths or symlinks.
5. Lossless vector compression is container/codec selection (ZIP/DEFLATE or driver-native lossless options) with semantic invariant tests.
6. Vector lossy reduction (precision rounding, simplification) is separate and guarded by topology/validity, area/length/displacement, count, and visual-diff thresholds. It is not silently called “compression.”

### Raster release order

1. Inspect GeoTIFF metadata, CRS, geotransform, bands, data type, nodata, masks, color interpretation, overviews, compression, tiling, and estimated output without upload when locally possible.
2. Produce lossless tiled GeoTIFF/COG with validated block layout, internal overviews, range-read behavior, CRS/geotransform/pixel dimensions, nodata/mask, band statistics, and checksum/invariant evidence.
3. Raster reprojection is a separate operation because it resamples. The request must select a resampler compatible with categorical/continuous data, target resolution/alignment, nodata policy, and grid availability.
4. Optional lossy delivery begins only after Wave 7. The simple UX offers goal-based presets such as lossless, preserve detail, balanced, and smallest; Advanced exposes only proven codec, quality, tiling, overview, resampling, nodata, and alpha controls. Deterministic metadata rules decide eligibility. Workers AI may recommend and explain an eligible preset from sanitized metadata and the user's goal, but cannot inspect raw pixels, override prohibited classes, or execute without confirmation. Only proven photographic/continuous imagery may qualify for bounded JPEG/WebP or quantization; categorical rasters, masks, elevation/scientific measurements, and unknown semantics are prohibited. “Visually similar” alone is not acceptance.

### Fidelity tiers

| Tier | Meaning | Required evidence |
|---|---|---|
| F0 byte identity | Identical bytes. | SHA-256 equality. |
| F1 semantic lossless | Different bytes, same modeled content. | Feature/layer/band counts, schema, CRS, extents, sampled/full values, geometry equality/tolerance, validity, nodata/mask and raster statistics. |
| F2 bounded transform | Intended coordinate/grid change with bounded error. | Round-trip/reference comparison, geodesic/coordinate error, topology/validity, grid/resampling evidence. |
| F3 declared lossy | Intentional reduction within approved bounds. | Preset, consent, size reduction, quality metrics, visual diff, prohibited-class checks, receipt losses. |

The fixture corpus must contain trusted small/medium/large samples, mixed geometries, nulls, Unicode/encoding, edge CRS/axis/grid cases, antimeridian/polar/invalid geometry, archive bombs/traversal/symlinks/encryption/nesting, malformed/truncated files, raster masks/nodata/palettes/multiband/float/categorical/elevation, and real public samples with provenance/license.

## 7. Security and privacy model

- All server input/output lives in a new private bucket. Direct URLs are short-lived, bearer capabilities limited to one job, one object, one method, expected size/checksum/content type, and one upload/download purpose. R2 presigned upload uses supported PUT semantics, not POST assumptions.
- The API verifies ownership capability on every job, inspection, cancel, retry, receipt, and download action. Store a hash of the capability, not the bearer token.
- Inspect before execution: cap compressed/uncompressed size, member count, nesting, path length, expansion ratio, layer/feature/band/dimension counts; reject traversal, absolute paths, symlinks/hardlinks, devices, encrypted archives, polyglot ambiguity, and unsupported drivers.
- Build a fixed executable and driver allowlist. Construct argument arrays; never interpolate shell commands. Validate CRS/driver/creation options against allowlists.
- Container runs non-root with read-only image, isolated per-job scratch, bounded CPU/memory/disk/time, no ambient secrets, and outbound Internet disabled unless a specific grid-fetch design is approved. Cache approved grids in the image or controlled read-only storage.
- Raw file bytes, geometry, filenames, CRS payload samples, emails, IPs, signed URLs, and bearer capabilities do not enter AI, analytics, logs, or error responses.
- Logs use correlation IDs and structured stage/error codes. Detailed GDAL stderr is sanitized and access-controlled.
- Apply per-session/IP-hash/job limits, concurrent-job caps, max-cost flags, and circuit breakers in application code. Cloudflare rate-limit/API Shield/Turnstile may augment but may not be assumed.
- Retention is enforced by both application cleanup and R2 lifecycle. Delete input after terminal validation unless retry retention is explicitly approved; expire outputs/receipts at the declared timestamp; continuously audit orphaned objects and jobs.
- Product-specific TLS, HTTPS, bot, WAF, rate-control, and DNS changes for the ProjectionFinder zone are authorized after a redacted before-state, blast-radius check, canary, and tested rollback are recorded. Do not mutate shared Axis/GIS/GeoLibre resources or unrelated account resources. Runtime credentials must be product-scoped and least-privilege even though implementation agents operate through the full-access `/usr/local/bin/with-cloudflare` wrapper.

## 8. Cloudflare resource plan

All future commands run through `/usr/local/bin/with-cloudflare`. Capture redacted before/after configuration, IDs, versions, and rollback commands. Never copy credentials into the repository or shell history.

| Resource | Current state | Decision and initial configuration | Validation / rollback |
|---|---|---|---|
| Vercel frontend | Serving apex/`www`; DNS-only. **[confirmed live state]** | Preserve unchanged as the migration baseline and bounded rollback origin. Stop treating it as frontend authority after the Static Assets cutover proves parity; never create a Pages mirror. | Record deployment/DNS baseline; rollback apex/`www` to existing Vercel targets during the observation window. Retire only after accepted Cloudflare canary and rollback drill. |
| `projectionfinder-web` Static Assets Worker | Absent. **[confirmed live state]** | Create a separate ordinary Worker on the existing Workers Paid subscription; deploy Vite `dist` with SPA fallback and asset-first routing. Bind no conversion secrets. Use preview/`workers.dev` only for proof, then product custom domains and proxied apex/`www`. This is not Workers for Platforms or Pages. | Reproducible build and config; preview/browser/SEO/performance/security parity; custom-domain/DNS before/after; gradual canary; revert routes/DNS to Vercel and Worker version on failure. |
| Workers for Platforms subscription/dispatch namespace | Not purchased; API access returns `10121`. **[confirmed live state]** | Do not purchase or create. The USD 25/month product is unnecessary multi-tenant user-code infrastructure. | PF-104 records the official-doc/example rejection. Reopen only for a future user-programmable platform requirement. |
| `projectionfinder-api` | Production control plane. **[confirmed live state]** | Keep public. Modularize routes; bind internal service/Workflow/job DB; preserve feedback/AI behavior. | Version/config snapshot, staged deployment, health/contracts/synthetic, roll back Worker version and flags. |
| `projectionfinder-conversion` internal Worker/service | Absent. **[confirmed live state]** | Create after PG-02, no custom domain/workers.dev, only service-bound access. | Negative public reachability; service-binding auth; delete after rollback only when no jobs reference it. |
| `projectionfinder-conversion-jobs` D1 | Absent. **[confirmed live state]** | New DB for jobs, attempts, artifacts, transitions, cleanup leases. Do not reuse feedback D1. Backward-compatible migrations only. | Local/remote migration test, schema checksum, backup/export evidence; roll forward rather than destructive rollback. |
| `projectionfinder-conversion-private` R2 | Absent. **[confirmed live state]** | New private bucket with lifecycle, CORS only if browser direct PUT requires it, incomplete multipart abort, input/output/receipt prefixes. | Cross-job denial, expiry/orphan audit, lifecycle dry evidence; disable uploads/feature flag before cleanup. |
| `projectionfinder-conversion-v1` Workflow | Absent. **[confirmed live state]** | Initial durable orchestration: inspect, execute, validate, finalize, cleanup; bounded retries and idempotent steps. | Fault injection and replay tests; stop new starts, let/terminate in-flight per runbook, revert API binding. |
| ProjectionFinder Queue/DLQ | Absent. **[confirmed live state]** | Do not create initially. Add references-only queue/DLQ only on measured Workflow backpressure. | Queue lag/redelivery/DLQ canary; remove producer flag before consumer. |
| Vector/raster Container apps | Absent; entitlement/quotas not fully proven. **[unresolved]** | Build digest-pinned non-root images after local PG-02. Start with smallest measured instance; separate vector/raster only if attack surface/cold-start/cost benefits. | Driver inventory, adversarial corpus, cold/warm tests, SIGTERM/cancel, image rollback, zero public ingress. |
| Existing feedback D1/KV/R2/AE/AI | Live. **[confirmed live state]** | Preserve. Migrate event schema additively; do not mix conversion bytes/jobs. AI remains explanation-only. | Existing regression suite and endpoint canaries; flags isolate new behavior. |
| Logpush/Web Analytics/API Shield/Turnstile | Absent, inaccessible, or unentitled. **[confirmed live state]** / **[unresolved]** | Attempt product-specific enablement after the Static Assets preview exists. Worker logs/traces, AE, D1 and instrumented first-party frontend RUM form the mandatory baseline even if entitlement remains absent. | Each gets its own entitlement/data-quality proof and removal plan. |
| Shared account resources | Exist for Axis/GIS/other products. **[confirmed live state]** | Explicitly out of scope. | Drift inventory must remain unchanged. |

Cost guardrails are configuration, not prose: maximum input/output bytes, container instance type/concurrency, job runtime, attempts, daily server bytes/jobs, R2 retention, AI calls, and monthly soft/hard alerts. Initial numerical values are frozen from PG-02/PG-05 measurements under the authorized **USD 500/month** hard cap. Alert at 50% and 80%; automatically disable new server work before the forecast or actual total crosses 100%. The browser path remains available. Raising the cap, up to the owner's indicated USD 1,000/month capacity, requires new explicit approval.

## 9. Analytics, observability, and operating signals

### Event catalog and funnels

Required event families: acquisition (`page_view`, `content_cta`, `tool_start`); input (`input_selected`, `upload_started/completed`); inspection (`inspection_succeeded/failed`); detection (`crs_found/ambiguous/unknown`, `source_confirmed/corrected`); operation (`operation_configured`, `job_submitted`, stage transitions, cancel/retry); outcome (`preview_ready`, `artifact_downloaded`, `receipt_downloaded`, `job_failed`); quality (`result_feedback`, `failure_report`); and handoff (`geolibre_share`). Each event has a stable version and one emitting owner. Synthetic/QA events are explicitly marked and excluded by default.

Primary funnels:

1. Landing → tool start → input selected → inspection success → CRS confirmed.
2. CRS confirmed → operation configured → submit/local execute → success → preview → artifact download → receipt download.
3. Content landing by query/page → tool start → successful outcome.
4. Failure stage/code → retry/correction → recovery or abandonment.
5. Local versus server choice by format/size, latency, success, bytes, and feedback.

KPIs are computed from sessions/jobs, not raw event totals: inspection success, unambiguous/confirmed CRS, job success, time-to-first-preview, time-to-download, abandonment per stage, correction rate, failure/retry/recovery, output/input size ratio, fidelity pass rate, server cost per successful job/GB, 7/30-day return where consent permits, content-to-success conversion. Small samples display denominator and confidence; no percentage is published without it.

### Correlation and storage

- Browser creates a pseudonymous session and correlation ID; API issues a job ID. Every API log, AE point, D1 transition, Workflow step, Container log, receipt, and synthetic probe carries the appropriate IDs.
- D1 stores durable product events/job transitions needed for funnel and support queries. Analytics Engine stores high-volume operational dimensions. Structured Worker/Container logs store diagnostic detail with redaction/retention. Capture a Vercel Web Vitals/RUM baseline when accessible, then make instrumented first-party RUM plus available Cloudflare Web Analytics the frontend authority after Static Assets cutover.
- D1, AE, and logs have reconciliation queries: missing stage, duplicate event, impossible transition, unknown schema version, synthetic leakage, and job/artifact orphan.

### SLOs, alerts, and runbooks

PG-02/PG-05 set numeric SLOs for availability, queue/start time, p50/p95 completion by size class, success/fidelity, expired-object cleanup, and cost. Mandatory alerts cover API/Workflow/Container errors, job age, stuck transitions, fidelity failures, upload/download auth denial spikes, orphan bytes, container saturation/cold start, R2/D1/AI spend, and telemetry silence. Every alert links to an owner, query, user impact, first diagnostic, mitigation/flag, rollback, and closure evidence.

## 10. SEO and acquisition plan

1. Freeze capability language from `capability-matrix.v1.json`; generate/test UI, FAQ, metadata, schema, llms files, sitemap, and format pages against it so “inspect” cannot be advertised as “convert.”
2. Fix duplicate FAQPage schema, stale GeoPackage/PWA/browser-size claims, inconsistent `llms.txt` files, meta length/intent gaps, and stale article counts.
3. Create working format/operation landing pages only when their CTA lands on a supported preconfigured flow. Minimum candidates after GA evidence: Shapefile to GeoJSON, GeoJSON to Shapefile, GeoPackage inspect/convert, reproject to WGS84, repair missing `.prj`, COG optimize, and lossless GeoTIFF compression.
4. Import Search Console/index coverage/query/landing data and any accessible Vercel page/RUM baseline; establish equivalent or better Cloudflare-hosted landing/RUM evidence after cutover. Record target intent, source query, baseline impressions/clicks/rank, conversion event, and exclusion rationale. Do not manufacture new topics from keyword folklore.
5. Maintain canonical/robots/sitemap/Article/FAQ/HowTo validity; use HowTo only when the page actually contains the steps and outcome. Validate structured data and remove duplication.
6. Aggressive evidence-backed SEO and community distribution are part of the MVP demand test. Publish only truthful pages for working, preconfigured capabilities; use attributed links and measurable funnels. Posting through accessible project-owned accounts is authorized, subject to platform rules and anti-spam safeguards. Never impersonate a person or use unrelated accounts; where credentials or account ownership are absent, produce a ready-to-post backlog and record the exact access blocker.

## 11. Execution rules and ownership

### Agent and writer boundaries

- **Sol/Medium:** authority reconciliation, contracts and decisions, dependency ordering, worker launch/metadata verification, shared-file integration, acceptance judgment, deploy orchestration, final docs/commit/push.
- **Terra/High:** deterministic CRS/transform correctness, browser workers, parsers/exports, public/internal Workers, OpenAPI, D1/R2/Workflow/Container, receipts, security, platform tests/ops.
- **Luna/High:** journey UX, Terms/Privacy access, job/progress/preview/download interfaces, responsive/accessibility, visual/E2E QA, SEO page/template implementation.
- Fresh workers receive self-contained tasks and exact ownership. Verify rollout metadata says the intended model and effort; a task name is not evidence. Stop completed workers. Use at most three workers and never reuse one for an unrelated slice.

One writer owns each path at a time:

| Boundary | Default owner |
|---|---|
| `contracts/projectionfinder/**`, authority/ADR/status docs | Sol until freeze; Terra may generate types afterward |
| `src/services/**`, `src/workers/**`, `src/types/generated/**`, service tests/fixtures | Terra |
| `worker/api/**`, `worker/conversion/**`, `containers/**`, D1 migrations, Wrangler configs | Terra |
| `src/components/features/conversion/**`, UI-local tests/styles, visual baselines | Luna |
| `public/blog/**`, SEO templates/content, schema/metadata tests | Luna after capability freeze |
| `src/App.tsx`, `package.json`, lockfiles, shared configs, generated root docs | Sol integrates sequentially |

Before each task, record clean/dirty paths, current SHA, live resource IDs/versions where applicable, dependencies, and a no-touch list. Preserve existing untracked `.opencode/` and planning inputs. Do not rewrite unrelated history or stop unrelated processes.

### Task execution contract

Every task row below is binding shorthand for this common completion record:

- exact objective, rationale, non-goals, owned files/resources, dependency and consumers;
- implementation notes and frozen contract versions;
- tests at unit/contract/integration/E2E/fidelity/security/visual levels as applicable;
- local, staging, canary, live, analytics, and artifact evidence with timestamps/correlation IDs;
- deployment and rollback commands/config captured without secrets;
- risk, blast radius, external decision, residual debt, and docs/TODO disposition;
- no “done” status without objective evidence named in the row.

## 12. Dependency-ordered task catalog

### Wave 0 — truth, safety, and frozen contracts (6 tasks)

| ID | Owner / P / C | Outcome, rationale, non-goal | Files/resources; dependencies → consumers | Implementation and objective acceptance evidence | Rollout / rollback / risk / external |
|---|---|---|---|---|---|
| PF-000 | Sol / P0 / M | Capture repo/live authority and drift manifest; avoid acting on stale names. No mutation. | Plan, `docs/status/**`; none → all | Re-run status/tests/read-only inventories; manifest SHAs, resource IDs/versions/bindings and no-touch resources. Evidence: signed-off diff-free baseline and contradiction register. | No deploy; repeat if drift. |
| PF-001 | Terra / P0 / M | Restore trustworthy telemetry delivery and synthetic correlation. No funnel redesign yet. | `src/services/tracking.ts`, API CORS/event route/tests; PF-000 → all analytics | Fix beacon/fallback semantics and CORS; schema v3 compatibility. Evidence: one synthetic ID produces browser success, one API structured log, one AE point and one D1 row, no CORS error/duplicate; bad origin denied; synthetic excluded from default dashboards. | Worker canary; revert version/flag. Risk: current metrics remain invalid until pass. |
| PF-002 | Terra / P0 / L | Make transform/export fail closed and correct envelope logic; remove misleading size/privacy guarantees. | transform/export/parser services and tests; PF-000 → conversion/UX/SEO | Unknown/failed CRS emits stable error and no mislabeled artifact; densified envelope/reference cases; non-finite/grid/axis tests; measured browser caps replace 2 GB/“lightweight” claims. Evidence: adversarial regression fixtures plus no byte output on failure. | Frontend/API flags; revert only with conversion disabled. |
| PF-003 | Sol / P0 / M | Freeze capability, operation, inspection, request/job/error/progress/artifact/receipt/event/OpenAPI contracts. No engine code. | `contracts/projectionfinder/**`; PF-000-002 → Terra/Luna | JSON Schema/OpenAPI validation, golden examples for local/server/vector/raster/success/failure/cancel/expiry; compatibility rules and generated-type checksum. Evidence: contract test suite consumed by both mock UI and backend harness. | Version additively; rollback consumers to prior schema. Anonymous hashed capability and the resolved retention policy are fixed below. |
| PF-004 | Sol+Terra / P0 / M | Freeze format/fidelity/security matrix and release classes. No unsupported marketing. | capability matrix, security/fidelity docs; PF-002-003 → engines/SEO | Per format/operation runtime, limits, F-tier, known loss, repair and compression semantics; threat model/abuse cases. Evidence: every advertised cell links to a fixture/test or is explicitly “planned/unsupported.” | Contract flag controls exposure. |
| PF-005 | Terra / P0 / L | Build provenance-licensed fixture/benchmark/adversarial corpus and measurement harness. | `fixtures/**`, test utilities/benchmarks; PF-004 → all gates | Corpus covers vector/raster/CRS/axis/grid/invalid/archive threats/size classes; expected hashes/invariants and license manifest. Evidence: deterministic harness report on clean machine with peak memory, latency, output, fidelity. | Test-only; quarantine unsafe corpus. |

**PG-00 — first proof gate:** PF-000 through PF-004 must pass before parallel feature implementation. The same synthetic correlation ID must be visible exactly once in browser success, Worker log, AE, and D1; transform/export must fail closed; misleading browser/privacy claims must be removed; and the superseding hybrid ADR/contracts must be accepted. Failure keeps all conversion features disabled.

### Wave 1 — architecture proofs and threshold freeze (6 tasks)

| ID | Owner / P / C | Outcome | Ownership/dependencies → consumers | Objective acceptance evidence | Rollout / rollback / risk / external |
|---|---|---|---|---|---|
| PF-100 | Terra / P0 / XL | Prove native vector GDAL Container locally with GA seed pair and adversarial archives. | `containers/gdal-vector/**`, harness; PF-005 → PF-105/200 | Digest/driver inventory; F1/F2 fixtures pass; non-root/read-only/no-network/argv allowlist; cold/warm/runtime/RSS/disk/output/cancel/SIGTERM/cost report. | No live resource. Reject/resize image if limits fail. Container entitlement unresolved. |
| PF-101 | Terra / P0 / L | Prove Worker service-binding orchestration to Container without public Container ingress. | POC Worker/Container test config; PF-100 → backend | Authenticated service call, concurrency/timeout/cancel/error sanitization, no public URL; trace correlation across boundary. | POC environment only; destroy only task-owned resources after evidence if authorized. |
| PF-102 | Terra / P0 / L | Prove private R2 direct PUT/download and D1 job ownership/lifecycle. | POC bucket/DB/migrations; PF-003/005 → PF-200 | Cross-job/object denial, checksum/size verification, multipart abort, lifecycle/orphan cleanup, expired download denial, no public access. | POC only; disable issuance before cleanup. Apply the fixed anonymous-capability and retention contracts. |
| PF-103 | Terra / P0 / XL | Prove Workflow durable orchestration; measure whether Queue is needed. | POC Workflow/fault harness; PF-101-102 → PF-204/300 | Kill/retry/replay/idempotency/cancel/stuck-step/cleanup tests; no duplicate artifact or terminal transition; measured throughput/backpressure. | Workflow rollback via API flag; Queue remains absent unless threshold met. |
| PF-104 | Sol+Terra / P1 / L | Close alternative-runtime/hosting evidence: browser JS/Web Worker, browser GDAL Wasm, bounded Worker Wasm, ordinary Workers Static Assets, Workers for Platforms, existing server and external API. | browser/hosting benchmark spikes and decision notes; PF-005 → PF-105/400 | PG-01/03/04 reports bundle/init/RSS/latency/fidelity/CSP/crash/size; a Vite `dist` Static Assets dry-run proves SPA/headers/SEO/performance/rollback feasibility; official docs/example and live entitlement evidence close Workers for Platforms as rejected. Each option ends adopt, bound, or reject. | Delete rejected spikes. No Workers for Platforms purchase, existing-server fallback or external-API production fallback is authorized. |
| PF-105 | Sol / P0 / M | Publish superseding ADR and freeze local/server thresholds, resource topology, SLO/cost caps, GDAL digest, Queue decision. | `docs/adr/**`, contracts/capability matrix; PF-100-104 → all build waves | Evidence-linked decision with numeric browser/server routing thresholds and rollback. All conflicting ADR/roadmap statements marked historical. | Architecture flag can disable server path. Thresholds are evidence-delegated under the USD 500/month cap. |

**PG-01 to PG-05:** browser baseline; native engine; browser Wasm; Worker Wasm closure; and end-to-end async lifecycle. No production resource is provisioned until PF-105 accepts the native path and its cost/security envelope.

### Wave 2 — backend/platform foundation (6 tasks)

| ID | Owner / P / C | Outcome | Ownership/dependencies → consumers | Objective acceptance evidence | Rollout / rollback / risk / external |
|---|---|---|---|---|---|
| PF-200 | Terra / P0 / L | Modularize public API without changing existing behavior. | `worker/api/src/**`, tests; PF-105 → PF-300 | Route/domain separation, unchanged health/feedback/events/project/AI contract snapshots; current canaries pass; tracked `.wrangler/state` removed and ignored. | Version canary/rollback. Risk: incumbent API. |
| PF-201 | Terra / P0 / L | Provision product-scoped job D1, private R2, internal service, Workflow, container app/config with IaC manifests. | Cloudflare resources/config; PF-105/200 → platform | Redacted before/after inventory; exact names/bindings/IDs; no shared drift; private defaults/lifecycle; staging-only smoke. | Disable bindings/flags and revert Worker config. Product-specific provisioning is authorized within the USD 500/month cap; never preserve raw files for audit. |
| PF-202 | Terra / P0 / L | Implement additive D1 job/attempt/artifact/transition/cleanup schema and repository. | migrations/repository/tests; PF-201 → API/Workflow | Schema checksum, state transition constraints, ownership/idempotency/concurrency tests, local+remote staging migration, backup/export/restore drill. | Forward-fix migration; no destructive rollback. |
| PF-203 | Terra / P0 / XL | Implement safe inspection service for GA vector and raster metadata. | internal Worker/container/shared contracts; PF-202 → UI/jobs | Safe archive staging, driver/CRS/layer/band/extent/validity/warning output matches golden schema; adversarial corpus denied; resource caps enforced. | Driver/capability flags. |
| PF-204 | Terra / P0 / XL | Implement ordered vector operations and Workflow lifecycle for GA seed. | engine/Workflow; PF-203 → API/receipt | assign/repair/reproject/convert/package semantics separate; idempotent retries/cancel; F1/F2 fixtures, reference GDAL comparisons, fail-closed output. | Format/operation flags; image/version rollback. |
| PF-205 | Terra / P0 / L | Implement immutable manifest/receipt, validation, expiring artifact finalization. | receipt/validator/R2 cleanup; PF-204 → API/UI/ops | Receipt schema golden; hashes/toolchain/argv/options/loss/timing/expiry complete; tamper/missing artifact blocks success; expiry/orphan audit passes. | Receipt version additive; disable downloads if validation fails. |

### Wave 3 — public job API, security, and staging canary (6 tasks)

| ID | Owner / P / C | Outcome | Ownership/dependencies → consumers | Objective acceptance evidence | Rollout / rollback / risk / external |
|---|---|---|---|---|---|
| PF-300 | Terra / P0 / XL | Implement OpenAPI job lifecycle and short-lived upload/download capabilities. | public API/contracts; PF-202-205 → Luna | Contract tests for create/upload-complete/inspect/submit/status/receipt/download; ownership, checksum, expiry, replay, CORS, content-type and cross-job negatives. | Endpoint/format flags; Worker rollback. No account: random short-lived hashed capability and no recovery. |
| PF-301 | Terra / P0 / L | Implement progress, polling, conditional GET, cancellation, retries and monotonic revisions. | API/Workflow/job repo; PF-300 → Luna/ops | Fault/race tests for double submit/cancel/retry/late success/network loss; truthful terminal state and no duplicate execution/artifacts. | Disable retry/cancel independently. |
| PF-302 | Terra / P0 / XL | Complete threat controls and cost circuit breakers. | API/engine/config/security tests; PF-300 → canary | Archive bomb/traversal/symlink/encryption/polyglot/driver/argv/CRS abuse, auth enumeration, rate/concurrency/runtime/bytes caps all denied and logged safely; security review has no P0/P1 open. | Global server kill switch; tighten limits. ProjectionFinder-zone controls are authorized with before-state/canary/rollback evidence. |
| PF-303 | Terra / P0 / XL | Build contract, integration, fidelity, load and chaos suite across API→R2→D1→Workflow→Container. | tests/fixtures; PF-300-302 → canary | Full state/format/failure matrix, reference hashes/invariants, cold/warm/load/backpressure/cost report, cleanup after injected failures. No unexplained flake. | Staging only. |
| PF-304 | Terra+Sol / P0 / L | Deploy backend staging/canary and prove PG-06 through PG-09. | staging resources/ops evidence; PF-303 → Luna integration | Idempotency, security, fidelity, performance/cost gates pass with timestamped correlation/receipts/logs; rollback rehearsal returns old API behavior and zero orphan data. | 0% public by default; kill switch tested; entitlement/quotas and USD 500/month forecast evidenced. |
| PF-305 | Terra / P0 / M | Publish stable mock server, generated client/types, feature flags and integration handoff. | generated artifacts/test server; PF-300-304 → Luna | Luna contract suite runs without backend source edits; mock and staging responses validate against same schemas; flag permutations covered. | Generated version pin/revert. |

### Wave 4 — guided product journey (6 tasks)

| ID | Owner / P / C | Outcome | Ownership/dependencies → consumers | Objective acceptance evidence | Rollout / rollback / risk / external |
|---|---|---|---|---|---|
| PF-400 | Luna / P0 / L | Build the responsive journey shell and ordinary Workers Static Assets frontend package with clear Local/Cloud execution and standard Terms/Privacy access. | conversion UI/styles/tests, dedicated web Worker/Wrangler config, asset headers/redirects; PF-003/104/305 → remaining UI | Reproducible Vite `dist` deploy to a Cloudflare preview; SPA deep links, asset-first routing, PWA, security headers and no secret bindings; keyboard/screen-reader/mobile/desktop tests; local never uploads; choosing a server-only/heavy operation opts into cloud execution; no silent fallback, warning banner, alarmist retention copy, or contradictory local-only claim. | Web Worker/UI/server flags; Vercel and old detector route remain rollback baselines. |
| PF-401 | Luna / P0 / L | Present inspection/detection evidence and source-CRS confirm/correct step without false certainty. | UI; PF-203/305 → controls | Known/ambiguous/unknown/axis/missing `.prj` cases; operation blocked until confirmation; AI explanation visually subordinate and geometry-free. E2E + accessibility evidence. | Component flag. |
| PF-402 | Luna / P0 / L | Implement ordered repair/reproject/convert/compress/package controls from capability matrix. | UI; PF-401 → submit | Unsupported combinations impossible; source/target/assign/reproject distinctions clear; estimated size/runtime/loss and preset disclosure; request golden matches schema. | Capability-driven rollback. |
| PF-403 | Luna / P0 / L | Implement upload, progress, cancellation, retry, resume/poll and failure recovery UX. | UI/client; PF-301/305 → outcome | Slow/offline/reload/duplicate/cancel-too-late/expired/auth failure tests; progress monotonic; errors actionable and correlation visible; no infinite spinner. | Server flag/local fallback. |
| PF-404 | Luna / P0 / XL | Implement source/output preview, diff, receipt, artifact list and safe download. | UI/map/client; PF-205/305 → acceptance | Vector/raster preview, before/after extents/counts/size/loss warnings; filename/MIME/hash/expiry; receipt downloadable; expired/tampered artifacts blocked. Visual/E2E evidence. | Preview/download flags. |
| PF-405 | Luna+Sol / P0 / L | Complete responsive, accessibility, visual, analytics, frontend-host parity and current-flow regression QA. | UI/E2E/visual tests; PF-400-404 → rollout | Cloudflare preview versus Vercel parity for routes/status/headers/canonicals/sitemap/schema/PWA/Web Vitals; updated Playwright journey matrix; no React `act` warnings; WCAG keyboard/focus/labels/contrast; tested target browsers; schema-valid deduplicated events; existing detector/AI/feedback/GeoLibre/export flows pass. | Cloudflare Worker version rollback plus Vercel DNS/origin rollback evidence. |

### Wave 5 — vector breadth and compression (4 tasks)

| ID | Owner / P / C | Outcome | Dependencies | Objective acceptance evidence | Rollout / rollback / risk / external |
|---|---|---|---|---|---|
| PF-500 | Terra / P0 / XL | Implement real browser Web Worker and proven local paired conversions. | PF-005/105/204 | UI stays responsive; worker cancellation/memory/error transfer; GA local thresholds; GeoJSON↔Shapefile ZIP, CSV coordinates↔GeoJSON, and existing exports meet F1/F2; no main-thread large parse. | Local capability flags. |
| PF-501 | Terra / P1 / XL | Complete the GA extended vector envelope: GeoPackage features, FlatGeobuf, GeoJSONSeq and KML, then evidence-approved formats. | PF-204/303 | Per-format/direction read/write/reference/encoding/schema/CRS/geometry/invalid/adversarial fixtures and receipts; a failed cell stays hidden, is telemetry-visible, and does not block the working GA core. | Per driver/direction flag. |
| PF-502 | Terra+Luna / P1 / L | Add deterministic reversible packaging and lossless compression choices. | PF-404/500-501 | Stable safe ZIP/manifest/sidecars; checksum and semantic round-trip; size/time preview and receipt; archive security regression. | Per codec flag. |
| PF-503 | Terra+Luna / P2 / XL | Gate optional lossy vector precision/simplification. | PF-502 | Explicit preset/confirmation; topology/validity/count/area/length/displacement/visual metrics; prohibited cases; F3 receipt. If thresholds fail, record deferral and ship none. | Off by default/per preset; thresholds are evidence-delegated. |

### Wave 6 — GeoTIFF/COG lossless path (4 tasks)

| ID | Owner / P / C | Outcome | Dependencies | Objective acceptance evidence | Rollout / rollback / risk / external |
|---|---|---|---|---|---|
| PF-600 | Terra / P0 / XL | Extend safe raster inspection and build digest-pinned raster engine. | PF-100/203 | Bands/types/nodata/masks/palette/geotransform/CRS/tiling/overviews/compression; adversarial dimension/bomb caps; driver/image evidence. | Raster flag; separate image rollback. |
| PF-601 | Terra / P0 / XL | Produce lossless tiled GeoTIFF/COG and separately disclosed raster reprojection. | PF-600 | COG validator/range reads; F1 pixel/nodata/mask/stats/georef equality; F2 resampling/reference/grid evidence; categorical-safe defaults; deterministic receipt. | Operation/codec/resampler flags. |
| PF-602 | Luna / P1 / L | Add raster settings, estimates, suitability warnings, preview/diff and download UX. | PF-601 | Mobile/desktop/keyboard; band/nodata/overview/compression display; categorical/continuous/reprojection disclosures; actual preview and receipt E2E. | Raster UI flag. |
| PF-603 | Terra+Sol / P0 / L | Run raster fidelity/security/performance/cost canary and freeze GA envelope. | PF-601-602 | Full raster corpus plus malformed/oversize; cold/warm/RSS/disk/runtime/output ratio/cost; COG validation; kill/rollback/orphan drill. | 0→limited canary only after pass under the USD 500/month cap; envelope is evidence-delegated. |

### Wave 7 — optional raster lossy decision (3 tasks)

| ID | Owner / P / C | Outcome | Dependencies | Objective acceptance evidence | Rollout / rollback / risk / external |
|---|---|---|---|---|---|
| PF-700 | Terra / P2 / XL | Research deterministic suitability classification, simple goal-based presets, Advanced controls, and bounded lossy presets for approved continuous imagery only. | PF-603 | Quality/size metrics, nodata/alpha/georef preservation, reference visual diff; categorical/elevation/scientific/unknown rejected; AI recommendations use sanitized metadata and cannot bypass eligibility. | Lab only; preset acceptance remains evidence-gated. |
| PF-701 | Luna / P2 / L | If PF-700 passes, implement explicit lossy disclosure, compare preview, consent and F3 receipt. | PF-700 | No default opt-in; source/output comparison; irreversible loss listed; accessibility/visual/E2E tests. | Feature off by default. |
| PF-702 | Sol / P2 / M | Accept narrow presets or explicitly defer lossy raster with evidence. | PF-700-701 | Decision cites thresholds, corpus, deterministic eligibility, user confirmation, flags, support/runbook. Product direction is approved; a justified technical deferral is complete and an unproven release is not. | Per preset rollback. |

### Wave 8 — measurement, security, observability, and operations (5 tasks)

| ID | Owner / P / C | Outcome | Dependencies | Objective acceptance evidence | Rollout / rollback / risk / external |
|---|---|---|---|---|---|
| PF-800 | Terra / P0 / L | Deploy event v3, session/job funnels, synthetic exclusion, schema/version data quality. | PF-001/303/405 | Browser/API/Workflow/Container events reconcile by IDs; duplicate/missing/impossible transition queries clean; historical v1/v2 preserved; D1 migration tested. | Additive schema/dual read. |
| PF-801 | Terra / P0 / L | Correlate AE/logs/traces/AI usage and add frontend RUM; evaluate Logpush. | PF-800 | One canary traces end-to-end; redaction tests; Vercel baseline is separated from pre-cutover API traffic and compared with proxied Static Assets frontend traffic; AI explanation costs product-attributed; Web Analytics/Logpush adopt-or-access-blocked evidence. | Sampling/flag rollback. Entitlement/access remains evidence-bound. |
| PF-802 | Terra+Sol / P0 / L | Build dashboards, alerts, SLOs, cost caps and incident/runbook evidence. | PF-801/603 | Funnel denominators; latency/success/fidelity/cost/orphan panels; alert fire/ack/mitigate/close drills; telemetry-silence alert; monthly budget hard/soft actions. | Dashboard/config version; kill switch. Spend thresholds. |
| PF-803 | Terra / P0 / XL | Complete product security review and compensating controls; evaluate WAF/rate limit/bot/Turnstile/API Shield. | PF-302/801 | Threat model closed; pen/adversarial/capability/abuse tests; current zone drift recorded; each Enterprise product marked use/defer/unavailable with alternative. | App controls first; zone changes separately authorized/rollback. |
| PF-804 | Sol+Terra / P0 / L | Enforce retention/deletion, backups, orphan reconciliation, support/privacy/governance cadence. | PF-802-803 | Successful-job inputs deleted within two hours after validation; failed/abandoned inputs within 24 hours; outputs/receipts/capabilities within 72 hours; pseudonymous operational/product telemetry retained 12 months; non-identifying aggregates retained indefinitely; delete/orphan drills and D1 backup/restore pass. | Stop uploads before destructive recovery. Raw files are never retained for analytics, testing, support, or audit. |

### Wave 9 — SEO, full acceptance, rollout, and closeout (6 tasks)

| ID | Owner / P / C | Outcome | Dependencies | Objective acceptance evidence | Rollout / rollback / risk / external |
|---|---|---|---|---|---|
| PF-900 | Luna+Sol / P1 / L | Normalize positioning/capability SEO and repair technical inconsistencies. | PF-004/405/501/603 | Capability-generated claims; duplicate schema removed; GeoPackage/PWA/size/privacy/llms/sitemap/meta/structured-data tests and Cloudflare preview/live audit pass with no host-migration index regression. | Static Assets Worker rollback and Vercel origin/DNS rollback. |
| PF-901 | Luna / P1 / XL | Build only working, preconfigured operation/format landing pages and update evidence-backed articles. | PF-900 plus shipped capability | CTA opens the supported flow; canonical/schema/internal links/accessibility/performance; no unsupported claim; content review and visual baselines. | Page-level rollback. |
| PF-902 | Sol+Luna / P1 / L | Establish Search Console/indexing/query/landing attribution and execute measured outreach. | PF-800/901 | Index coverage/query baseline, sitemap submission evidence, UTM/content→success and ProjectionFinder→Axis Spatial sponsor funnels, IndexNow decision, evidence-ranked content table, and platform-compliant posts through accessible project-owned accounts. | Remove bad page/sitemap entry or stop a weak channel. If account access is absent, retain ready-to-post assets and record the exact blocker. |
| PF-903 | Sol / P0 / XL | Run complete acceptance matrix on local, staging, preview and limited production canary. | All mandatory prior tasks | Every format/operation/state/device/browser/security/fidelity/analytics/SEO row has timestamped artifact/receipt/log/screenshot/query; `npm run validate`, Worker checks, E2E/visual/load/chaos pass with no unexplained warning/flaky test. | Any P0/P1 failure blocks expansion. |
| PF-904 | Sol+Terra+Luna / P0 / XL | Execute progressive canary, Cloudflare frontend cutover, rollback drill, and operating handoff. | PF-903 | 0→synthetic→internal→bounded public→GA thresholds; deploy `projectionfinder-web`, attach proxied custom domains, canary apex/`www`, verify DNS/TLS/SEO/performance/analytics, and prove rollback to the recorded Vercel targets; monitored SLO/cost/fidelity; no orphan jobs/objects. | Launch/cutover is authorized after applicable proof gates pass and forecast spend remains under USD 500/month; retain Vercel through the observation window plus global/local/raster/format/version/image rollback. |
| PF-905 | Sol / P0 / L | Reconcile docs/TODO/PRD/roadmaps/ADRs/changelog/handoffs; commit and push proven final state. | PF-904 | No unchecked item without include/supersede/defer evidence; current capability docs match live; deployed versions and pushed SHA recorded; clean scoped tree; GBrain update/readback only after pushed SHA if required. | Preserve unrelated work; no force push. |

## 13. Proof gates and release policy

| Gate | Blocks | Pass evidence |
|---|---|---|
| PG-00 authority/telemetry/transform safety | All feature work | PF-000–004 evidence described above. |
| PG-01 browser baseline | Local claims/thresholds | Real Web Worker responsiveness, size/memory/latency/fidelity/browser matrix. |
| PG-02 native engine | Resource provisioning | Digest/driver/security/fidelity/cold-warm/resource/cancel/cost report. |
| PG-03 browser GDAL Wasm | Wasm adoption | Adopt/reject decision with bundle/init/memory/fidelity/CSP evidence. |
| PG-04 Worker Wasm | Worker Wasm closure | Bounded adopt or documented rejection; no ambiguous “maybe.” |
| PG-05 async lifecycle | Public API build | Upload→inspect→confirm→execute→validate→download→expire and fault/recovery evidence. |
| PG-06 idempotency/cancellation | Staging canary | Race/retry/replay/late-cancel tests, one execution/artifact set. |
| PG-07 security/privacy | Any public cloud job | Threat suite, capability isolation, no public storage/Container, consent/retention evidence. |
| PG-08 fidelity | Any format/operation exposure | Required F-tier corpus and receipt evidence with no unexplained loss. |
| PG-09 performance/cost | Canary expansion | Accepted thresholds/SLOs/budget and kill switches from measured workload. |
| PG-10 production canary | GA | Full acceptance matrix, synthetic/internal/bounded public metrics, rollback drill, no P0/P1 issue. |

A gate failure produces a decision record and a bounded redesign/defer outcome. It does not permit marketing/UI exposure of an unaccepted capability. Vector GA may ship without Wave 7. Lossless raster may ship after Wave 6. Optional lossy raster is complete when either narrowly accepted or explicitly deferred by PF-702.

## 14. Test and acceptance matrix

Every advertised capability needs all applicable cells:

| Dimension | Minimum evidence |
|---|---|
| Contracts | JSON Schema/OpenAPI validation, golden requests/responses/receipts/errors, backward compatibility. |
| Detection/CRS | Known/missing/incorrect/ambiguous/axis/UTM/grid/polar/antimeridian/non-finite cases; no false certainty. |
| Vector fidelity | Driver read/write, schema/types/encoding/null/FID, geometry/count/validity/topology/extents, reference/round-trip tolerances. |
| Raster fidelity | CRS/geotransform/dimensions/bands/types/nodata/mask/palette/statistics/pixels/overviews/COG range behavior. |
| Failure safety | Malformed/truncated/unsupported/oversized/archive attack/resource exhaustion/kill/network/storage/DB cases; no successful mislabeled artifact. |
| Lifecycle | Every valid/invalid state transition, idempotency, concurrency, retry, cancel, expiry, orphan cleanup, resumed polling. |
| Security/privacy | Ownership/cross-job/replay/expiry/CORS/rate/cost/argv/driver/network/log/AI/redaction negatives. |
| UX | Desktop/mobile, keyboard/screen reader, slow/offline/reload, ambiguity/correction, consent, progress, compare, receipt, expired output. |
| Analytics | One event owner, schema/version, dedupe, synthetic exclusion, cross-store correlation/reconciliation, denominators. |
| SEO | Capability accuracy, canonical/indexability/sitemap/schema/link/CTA flow, performance and landing conversion. |
| Operations | Staging/canary/live smoke, dashboards/alerts, cost, backup/restore, rollback, deletion and incident drills. |

`npm run validate` and Worker typecheck remain mandatory. Add deterministic contract, integration, Playwright, visual, accessibility, benchmark, fidelity, security, load and chaos commands to the repository and CI. A flaky or skipped mandatory test is an unresolved defect, not acceptance.

## 15. Deployment, canary, rollback, and operations

1. Capture repository SHA, frontend deployment, Worker version/settings/bindings, D1 schema, R2 lifecycle/CORS, Workflow/container image digest/config, flags, dashboards, and no-touch shared inventory.
2. Deploy backward-compatible storage and disabled platform components first; then internal service/Workflow; then API endpoints behind flags; then the `projectionfinder-web` Static Assets preview behind local/server/format/raster flags. Cut over apex/`www` only after host-parity acceptance; keep Vercel unchanged as rollback through the observation window.
3. Run synthetic jobs with marked analytics and retained receipts; run internal fixture jobs; expose to a bounded percentage/allowlist only after PG-10 evidence. Never use scanner traffic or raw request totals as canary success.
4. Expansion requires accepted job success/fidelity, p95 latency, error/abandonment, cost, orphan cleanup, security and support thresholds for a declared observation window.
5. Rollback order: turn off submit/upload issuance; preserve/poll/cancel in-flight jobs; hide UI capabilities; revert API Worker version/bindings; revert the Static Assets Worker and apex/`www` routes/DNS to the recorded Vercel baseline; restore prior container digest/config. Preserve sanitized D1/log evidence for incident review, but never retain raw R2 inputs/outputs beyond the fixed deletion windows.
6. Canary/rollback evidence includes a real correlation ID, receipt, logs/traces/AE/D1 rows, storage cleanup, version/config before/after, and user-visible outcome.
7. Operating handoff names on-call owner, cost owner, privacy/deletion owner, SEO owner, dashboards, alerts, runbooks, SLOs, quotas, flags, secret locations (names only), backup/restore, incident classification, support response, and monthly capability/driver/security refresh.

## 16. Unchecked TODO reconciliation (87/87)

The source line numbers below refer to the 2026-07-15 planning baseline. “Included” means a task and objective acceptance evidence exist above. “Superseded” means the checkbox describes already-completed, retired, contradicted, or replaced work and must be closed with an evidence link during PF-905. “Deferred” names the decision boundary and does not imply silent abandonment.

### `TODO.md` — 32 items

| Source items | Count | Disposition |
|---|---:|---|
| Lines 18–20: synthetic product-event traces and analytics storage verification | 3 | **Included:** PF-001, PF-800, PF-801; PG-00. |
| Lines 21–23: browser/file/feedback delivery and production QA | 3 | **Included:** PF-001, PF-405, PF-903. |
| Lines 24–27: Worker logs, GraphQL/analytics health, alerting, runbook/report | 4 | **Included:** PF-801, PF-802, PF-904. |
| Lines 28–30: frontend RUM, Logpush, WAF/rate/security follow-up | 3 | **Included/evidence-gated:** PF-801 and PF-803; unentitled products may be explicitly deferred with compensating controls. |
| Lines 31–33: recurring evaluation, weekly/monthly reporting | 3 | **Included:** PF-802, PF-804. |
| Lines 36–42: batch/multi-file, richer repair/export/conversion/report/preview/product flow | 7 | **Included:** PF-003–005, PF-203–205, PF-400–503. Batch beyond one job is deferred until the single-job lifecycle and cost gate pass; PF-105/PF-802 owns the threshold. |
| Lines 45–52: SEO/content/schema/indexing/measurement | 8 | **Included:** PF-900–902. Existing completed technical SEO is preserved, not repeated. |
| Line 55: PWA/offline re-enable | 1 | **Deferred:** retired blank-screen PWA behavior is not recreated; reconsider only as a separate measured ADR after GA. |
| Lines 58–59: security/privacy/data governance | 2 | **Included:** PF-302, PF-803, PF-804. |
| Lines 60–61: accessibility/performance/browser coverage | 2 | **Included:** PF-405, PF-903. |

### `SEO_IMPLEMENTATION.md` — 14 items

| Source items | Count | Disposition |
|---|---:|---|
| Lines 45–52: technical SEO checklist | 8 | **Superseded where already present; included where inconsistent:** PF-900 verifies canonical/robots/sitemap/schema/llms/metadata live and fixes only failed cells. |
| Line 287: Search Console/index status | 1 | **Included/external access:** PF-902. |
| Lines 292–296: `.prj`/WKT/PROJ4/export-oriented feature/content items | 5 | Existing `.prj`, WKT/PROJ4 and export behavior are **superseded as completed**; working flow/content normalization is **included** in PF-900–901. |

### `docs/PRD.md` — 21 items

| Source items | Count | Disposition |
|---|---:|---|
| Lines 332–337: original detection/file-input/MVP milestones | 6 | **Superseded as completed** by current parser/detection/UI/test evidence; correctness hardening remains PF-002/005. |
| Lines 340–344: expanded format/candidate/map/export milestones | 5 | Candidate/map/GeoJSON exports are **superseded as completed**; GeoPackage metadata-only wording is corrected; feature conversion and breadth are **included** in PF-501. |
| Lines 347–351: AI/feedback/GeoLibre/reporting and related integrations | 5 | Existing AI/feedback/GeoLibre/report behavior is **superseded as completed**; regression and telemetry evidence are **included** in PF-405/PF-800/PF-903. |
| Lines 354–358: performance, accessibility, batch/PWA/advanced roadmap | 5 | Performance/accessibility **included** PF-405/903; batch **deferred** until single-job metrics; PWA **deferred**; conversion/compression breadth **included** Waves 5–7. |

### `docs/PR_OUTREACH_STRATEGY.md` — 20 items

| Source items | Count | Disposition |
|---|---:|---|
| Lines 329–342: 14 article/technical SEO publishing checklist items | 14 | Existing published articles/technical foundations are **superseded as completed**; accuracy, CTA, structured data, measurement and selective updates are **included** PF-900–902. |
| Lines 392–394 and 397–399: 6 community/engagement-calendar actions | 6 | **Deferred to authorized human outreach.** PF-902 produces evidence, tracked links, templates and a prioritized backlog; agents do not post or impersonate. |

**Audit total:** `TODO.md` 32 + `SEO_IMPLEMENTATION.md` 14 + `docs/PRD.md` 21 + `docs/PR_OUTREACH_STRATEGY.md` 20 = **87 unchecked items reconciled**.

## 17. Completed and retired work that must not be repeated

- Current deterministic detector, candidate generation, plausibility/UTM/axis handling, supported browser parsers, map preview, AI explanation boundary, feedback, GeoLibre share, `.prj`, corrected GeoJSON and reports are incumbent capabilities; extend/test them rather than rewriting them.
- The Pages mirror is retired; do not recreate it.
- PWA is disabled after a production blank-screen issue; do not re-enable it as incidental work.
- Existing twelve articles, sitemap, robots, canonicals, structured-data foundations and llms files are assets to audit, not a greenfield blog launch.
- Historical fixes in `FIXES_TRACKER.md` remain closed unless a current regression test proves otherwise.
- ADR-005/ADR-006 and browser-only roadmaps remain historical. PF-105 creates the superseding hybrid ADR.
- Do not repeat stale FOUNDRY claims that candidate generation, GeoPackage inspection, AI, or feedback are absent. Do not restore stale token-export instructions; Cloudflare operations use `/usr/local/bin/with-cloudflare`.

## 18. Resolved product decisions and remaining evidence dependencies

The owner resolved the product-policy decisions on 2026-07-15. These are implementation authority, not suggestions:

| Decision | Authoritative direction | Gate / evidence |
|---|---|---|
| MVP purpose | Free, useful, no-account demand-validation product; learn formats/operations and monetization potential, improve the service, maximize truthful SEO/distribution, and attribute qualified interest to sponsor `axisspatial.com`. Do not add enterprise archive, recovery, account, or SLA scope. | Funnel and sponsor attribution in PF-800/902; capability success remains the primary outcome. |
| Server privacy presentation | Accurate processing and retention language belongs in Terms and Privacy pages with normal footer access; do not add an alarm banner or fear-oriented upload copy. Never make a contradictory local-only/no-upload claim when a server path is used. | PF-400/405/900 content tests and privacy review. |
| Ownership | No account. Use a random short-lived bearer capability, store only its hash, and provide no support recovery after loss or expiry. | PF-003/300 cross-job, expiry and replay tests. |
| Raw files and useful logs | Raw input exists only to complete/retry a job: delete successful-job input within two hours after validation, failed/abandoned input within 24 hours, and output/receipt/capability within 72 hours. Never retain raw files for analytics, testing, AI, support, or audit. Retain privacy-safe operational/product telemetry for 12 months and non-identifying aggregates indefinitely. Logs may include format, size class, operation, sanitized options, timings, outcome/error code, channel, and pseudonymous repeat-session/funnel signals; never file content, geometry, filename, bearer URL/token, email/IP, or unrestricted tool stderr. | PF-102/205/800/804 deletion, redaction, backup and orphan drills. Terms/Privacy disclose the actual practice. |
| Frontend/platform hosting | Move the Vite SPA from Vercel to a dedicated ordinary `projectionfinder-web` Workers Static Assets deployment after preview parity; keep API and frontend as separate Workers and keep Vercel only as bounded rollback. Do not create Pages. Do not purchase/use Workers for Platforms: its USD 25 multi-tenant dispatch/user-code model is unnecessary even though Cloudflare account-credit policy indicates the subscription would likely be credit-eligible. | PF-104/400/405/900/904 build, preview, SEO/performance, custom-domain, DNS and rollback evidence. |
| Cloudflare resources and spend | Product-specific Containers, Workers, Workflows, Queues if proven necessary, R2, D1, Analytics Engine, Logpush, AI, security, and observability resources are authorized. Initial hard cap is USD 500/month, alerts fire at 50%/80%, and new server work stops before 100%. A later increase up to USD 1,000/month requires explicit approval. | PF-100/105/201/304/802/904; live entitlement/quota/region and measured forecast must pass. |
| Security scope | ProjectionFinder-zone and product-specific controls are authorized with redacted before-state, blast-radius review, canary and rollback. Use full-access `/usr/local/bin/with-cloudflare` for implementation, but give deployed runtimes least-privilege product-scoped credentials. Preserve unrelated account and shared Axis/GIS/GeoLibre resources. | PF-302/803 diff, denial, rollback and no-drift evidence. |
| Analytics | Go all-in on privacy-safe demand measurement: browser funnel/RUM, pre-cutover Vercel baseline where accessible, Static Assets/Worker logs and traces, D1, Analytics Engine, Cloudflare Web Analytics, Search Console, Logpush and sponsor attribution wherever accessible. Synthetic/QA traffic is marked and excluded by default. Raw uploaded content is not analytics. | PF-001/800/801/902 delivery, correlation, redaction and data-quality evidence. |
| GA vectors and repair | GA core is Shapefile ZIP↔GeoJSON plus CSV coordinates↔GeoJSON. GA extended attempts GeoPackage feature read/write, FlatGeobuf, GeoJSONSeq and KML. Every format/direction is independently fixture-gated and feature-flagged; a failing extended cell is hidden and measured rather than blocking the core. Named repairs are confirmed CRS assignment/correction and explicit `MakeValid`, with no silent drops and all changes previewed/receipted. | PF-004/105/204/500/501 F1/F2 fixtures and capability matrix. |
| Browser/server routing | Sol freezes numeric input/output/runtime/concurrency thresholds from PG-01–PG-05 evidence under the cost cap. Prefer the proven local path when it is faster and safe; use the server path for native/heavy work. | PF-105 benchmark-linked ADR; server stays flaggable. |
| Raster compression | Ship lossless GeoTIFF/COG first. Then offer simple goal-based presets and Advanced controls. Deterministic metadata rules decide lossy eligibility; Workers AI may recommend/explain an eligible preset from sanitized metadata but cannot inspect raw pixels, bypass prohibited classes, or execute without confirmation. Categorical, masks, elevation, scientific and unknown classes remain lossless-only. | PF-601/603/700–702 fidelity and prohibited-class gates. |
| Receipt authenticity | Use an immutable hash-bearing unsigned receipt for the 72-hour job window; keep the schema signature-ready, but do not build long-term signing/key-verification infrastructure for this MVP. | PF-205 golden/tamper tests. |
| Runtime fallback | Do not use existing shared servers or external conversion APIs. If a Container or format fails, disable that path, record demand/failure telemetry, keep working paths live, and improve it later. | PF-104/105/304/904 flags and failure evidence. |
| Public API/statistics | Protect detailed and aggregate operational statistics behind administrative access. Keep a minimal public health/root surface; mark API/job routes non-indexable. Public marketing counters, if any, must be coarse, non-identifying and evidence-backed. | PF-200/803/900 security and robots tests. |
| SEO and posting | Publish working capability pages and evidence-backed content aggressively. Posting from accessible project-owned accounts is authorized with platform-compliant, non-spam behavior and attributed links. Missing account access is an operational blocker only for that channel, not for SEO or other implementation. | PF-901/902 indexed-page, UTM, post and funnel evidence. |

No product-policy decision remains unresolved. The following are evidence dependencies, not invitations to rediscover scope: live Container/API entitlement, quota and regional availability; actual Search Console/Web Analytics/social-account access; a working product-specific Logpush destination; measured routing and fidelity thresholds; and final accurate Terms/Privacy wording. If an entitlement or access check fails, record the exact evidence, use the stated feature flag/fallback, and continue every independent task.

## 19. Definition of complete

The mandatory program is complete only when:

1. PF-000 through PF-905 are complete with objective evidence, except PF-503 and PF-700–702 may end in explicit evidence-backed deferral.
2. All proof gates applicable to exposed capabilities pass; no P0/P1 issue, unexplained fidelity loss, telemetry gap, security gap, flaky mandatory test, or orphaned resource remains.
3. The full local-first and opted-in server journeys work in supported browsers for every advertised format/operation, including ambiguity, correction, failure, cancellation, retry, expiry, preview, receipt and download.
4. Cloudflare resources are product-scoped, least-privilege, observable, cost-bounded and rollback-tested; the Vercel baseline is retained only through the accepted rollback observation window; shared Axis/GIS resources remain unchanged.
5. UI, API, capability matrix, SEO, privacy copy, analytics, runbooks, ADRs, PRD/roadmaps/TODO/changelog and live behavior agree.
6. All 87 baseline unchecked items have a final evidence-linked closed/superseded/deferred disposition; retired work was not recreated.
7. The accepted repository state is committed and pushed without unrelated work, and the pushed SHA plus deployed versions/configuration and acceptance artifacts are recorded.
