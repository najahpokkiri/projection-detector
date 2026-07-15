# Changelog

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
