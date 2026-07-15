# Projection Finder Analytics, Growth, and SEO Roadmap

**Plan date:** 2026-07-15  
**Owner:** Projection Finder / Axis Spatial  
**Status:** execution started  
**Primary task list:** [`../TODO.md`](../TODO.md)

## Objective

Build an advanced measurement system that explains who arrives, what GIS problem they have, whether Projection Finder solves it, where the workflow fails, and which product or content change improves the outcome. Cloudflare is the API observability/control plane; D1 is the product-event store; Analytics Engine is the request-metric store; Vercel Analytics remains a second frontend signal until Cloudflare Web Analytics is installed.

## Baseline captured on 2026-07-15

The D1 sample covers 2026-07-12 through 2026-07-15 and is small and QA-contaminated, so it is directional rather than market proof.

| Signal | Current observation | Product implication |
|---|---:|---|
| D1 events | 199 events / 82 sessions | Establish production/test separation before trend reporting. |
| Production events | 75 events / 31 sessions | Early traffic exists, but only 7 sessions had more than one event. |
| File workflow | 5 production upload sessions; 4 eventually succeeded | Improve first-attempt guidance and preserve recovery paths. |
| CRS results | 6 result sessions; 4 map verifications | Verification is used; correctness feedback needs more context. |
| Exports / AI / GeoLibre | 0 production events | Do not optimize promotion before validating instrumentation and core detection. |
| Formats observed | Shapefile, GeoTIFF, GeoJSON, standalone `.shp`, `.map` | Prioritize Shapefile packaging guidance and investigate MapInfo demand. |
| Geography/use cases | UK EPSG:27700, Brazil EPSG:31984, Greece ambiguous UTM, China upload recovery | Add regional examples only after Search Console confirms query demand. |
| Feedback | 4 rows, average 4.0; 2 explicit tests | Too little genuine feedback for conclusions. |
| Worker traffic | 3,528 requests; 2,683 scanner 404s | Add route classification, WAF/rate limiting, and separate hostile noise. |
| Event delivery | 531 canceled vs 164 successful event writes in Worker telemetry | `sendBeacon`, batching, delivery monitoring, and deduplication are high priority. |
| API health | two `/events` 500s; AI had one 502 | Alert and trace endpoint failures. |

## Measurement model

The primary journey is:

`landing -> tool view -> input start -> parse success -> CRS result -> candidate selection -> map verification -> correctness feedback -> export/share`

Every report must segment by environment/test flag, landing page, acquisition/referrer, country, device/viewport, input method, file type/size, result status, selected candidate rank, and feature outcome. The north-star measure is a **verified correct CRS session**, not page views or raw event volume.

Supporting KPIs:

- Activation: tool start / landing session.
- Parse reliability: successful parse / input start, by format and size.
- Detection coverage: FOUND or GUESSED / successful parse.
- Correctness: positive confirmation / sessions asked.
- Recovery: successful parse after a parse error in the same session.
- Utility: export, AI explanation, or GeoLibre share / CRS result.
- Performance: p50/p95/p99 parse and API latency by file-size bucket and route.
- Growth quality: verified correct sessions by organic landing page and query cluster.

## Delivery plan

### Wave 1 — reliable observability, due 2026-07-18

Enable Worker logs/traces, structured request metrics, Analytics Engine, richer D1 event dimensions, reliable browser delivery, and test/production separation. Exit when a production canary appears in D1, Analytics Engine, and Worker logs with the same route/outcome and no 5xx.

### Wave 2 — Enterprise Cloudflare surfaces, due 2026-07-24

Install Web Analytics manually on the Vercel frontend; configure Log Explorer/Logpush after choosing a destination; add alerts and scanner mitigation; then assess Bot Management, API Shield, Cache Analytics, Speed Brain, Argo, and tiered caching against the real DNS/proxy topology. Exit when dashboards and alerts answer traffic, performance, failure, and security questions without ad-hoc raw-log work.

### Wave 3 — product learning, due 2026-08-07

Ship standalone Shapefile guidance, richer correctness capture, ambiguous-candidate analysis, and large-file timing. Evaluate MapInfo support from observed attempts plus search/query evidence. Exit when the team can rank the top three failure modes by affected production sessions and measure the change after each fix.

### Wave 4 — SEO feedback loop, due 2026-08-14

Use D1 intent signals to form hypotheses, then validate them with Search Console queries/impressions. Refresh existing Shapefile and GeoTIFF pages before creating narrow regional or MapInfo pages. Connect content views to successful product outcomes. Exit when each priority content page has a target query cluster, internal links, conversion events, an updated sitemap entry, and a post-deploy indexing check.

## Usage-derived SEO hypotheses

| Hypothesis | Existing asset | Planned action | Validation |
|---|---|---|---|
| Users upload `.shp` alone because Shapefile packaging is unclear. | `/blog/how-to-find-shapefile-projection/` | Add ZIP/multi-file troubleshooting and contextual link from the upload error. | Lower standalone `.shp` error rate; Search Console queries around missing `.prj`/upload. |
| UK users need OSGB/British National Grid identification. | General Shapefile content | Publish a focused EPSG:27700 worked example if query impressions support it. | Organic impressions plus verified-correct sessions. |
| GeoTIFF users need missing/wrong UTM recovery. | GeoTIFF projection and missing-projection posts | Add a practical UTM/GeoKey diagnosis path and screenshots. | GeoTIFF parse-to-verification and target queries. |
| MapInfo users are looking for CRS help. | None | First provide honest support/handoff guidance; build a page only with a useful solution. | Repeated `.tab`/`.map` attempts and Search Console demand. |
| Incorrect high-confidence guesses are more damaging than no result. | CRS error and regional content | Improve ranking/correctness capture before marketing “instant identification.” | Wrong-feedback rate by candidate rank and score gap. |

## Cloudflare control-plane status

Enabled and verified on 2026-07-15:

- Worker observability, persisted invocation logs, and 100% log sampling.
- Persisted Worker traces at 100% sampling.
- Worker tags: `projectionfinder`, `production`, `public-api`.
- D1 event/feedback storage, KV counters, R2 project sharing, Workers AI through AI Gateway.

Deployed and canary-verified on 2026-07-15:

- Analytics Engine dataset `projectionfinder_api_analytics`.
- Structured per-request metrics and logs.
- D1 rich-event migration and client event schema v2.
- Live health returned 200; a schema-v2 synthetic event returned 201 and was read back from every new D1 dimension.

Current MCP permission boundary:

- Account-level Worker settings and account Logpush listing work.
- Zone Web Analytics/RUM, zone Logpush, Speed Brain, Argo, and tiered-cache controls return Cloudflare authentication/authorization errors for the connected token.
- No Logpush destination is configured. Enabling Worker Logpush without a job/destination would not create a usable archive.
- Web Analytics needs a site token and manual SPA beacon because `www` is served by Vercel and is not a proxied Cloudflare frontend.

## Indexing plan

Google’s supported mechanisms are Search Console URL Inspection for a small set of changed URLs and sitemap submission for many URLs. The old unauthenticated Google sitemap ping endpoint must not be reported as a successful recrawl request. After a material public content deployment:

1. Update `lastmod` only on changed URLs.
2. Verify canonical, structured data, robots, sitemap response, and internal links live.
3. Submit `https://www.projectionfinder.com/sitemap.xml` in Search Console.
4. Request indexing for the homepage and changed priority articles via URL Inspection.
5. Submit the changed URL list through IndexNow for participating engines.
6. Review crawl/index status and query impressions after 7 and 28 days.

Search Console owner/full-user access is required for URL Inspection requests; that connector/credential is not available in the current runtime.
