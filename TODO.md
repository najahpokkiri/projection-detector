# Projection Finder TODO

**Plan date:** 2026-07-15  
**Roadmap:** [`docs/ANALYTICS_GROWTH_ROADMAP_2026-07-15.md`](docs/ANALYTICS_GROWTH_ROADMAP_2026-07-15.md)

## Now — instrumentation and data quality (2026-07-15 to 2026-07-18)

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
