# ProjectionFinder agent-readiness, GeoPackage, and production cutover handoff

Date: 2026-07-12

Status: historical implementation and deployment handoff. The frontend was deployed to both Cloudflare Pages and Vercel during this session; the Cloudflare Pages mirror was later deleted on 2026-07-15, leaving Vercel as the sole frontend. This document records the P0 feature completion, agent-readiness build-out, DNS/infrastructure cutover, and remaining propagation tasks.

## Purpose of the next thread

Use the next thread to:

1. verify that DNS propagation has completed for `api.projectionfinder.com` and that the DS record has been added at Porkbun for DNSSEC;
2. run the isitagentready.com test against `https://www.projectionfinder.com` and confirm all 11 agent-readiness features pass;
3. address blog-page markdown content-type (homepage works; blog pages still return `text/html` body through the Worker);
4. build remaining roadmap P0 items: corrected download UX, transformation report integration into the UI, and SEO landing pages;
5. verify the Vercel deployment is serving the latest `vercel.json` headers and routes correctly (the markdown `has`-condition rewrite was not tested end-to-end on Vercel because the Cloudflare Worker intercepts before Vercel).

## Authoritative boundary

- Repository: `/root/projection-detector`
- Branch: `main`
- HEAD: `c05b178` (`main` aligned with `origin/main`)
- Worktree: clean
- Production: `https://www.projectionfinder.com` (Vercel, auto-deploy from `main`)
- Cloudflare Pages: project `projectionfinder` deleted on 2026-07-15. Do not recreate it or run `wrangler pages deploy`; only Vercel serves the frontend.
- API: `https://api.projectionfinder.com` (Cloudflare Worker `projectionfinder-api`)
- Markdown Worker: `https://projectionfinder-md.najah.workers.dev` (route: `www.projectionfinder.com/*`)
- Cloudflare zone: `projectionfinder.com` (ID `56d7924bbc049673c25b1421c012b782`), status `active`, NS at Cloudflare
- Cloudflare account: `273beb17528520d93846cfb8a765b5fa` (Najah@axisspatial.com), Enterprise plan

## Completed work

### P0 feature items

1. **GeoPackage (.gpkg) support** — `src/services/parsers/geopackageParser.ts`. Uses `sql.js` to open the SQLite-based GeoPackage in-browser. Reads the SRS from `gpkg_spatial_ref_sys` (preferring the row referenced by `gpkg_contents.srs_id`), prefers WKT2 (`definition_12_063`) over WKT1 (`definition`), passes WKT to the existing `wktMatcher.ts`, and falls back to `organisation`/`organisation_coordsys_id` columns when WKT is "undefined" or unmatchable. 10 tests. Wired into `src/services/fileProcessor.ts`.

2. **Transformation report** — `src/services/transformationReport.ts`. Extracts TOWGS84 params, projection method, central meridian, latitude of origin, scale factor, false easting/northing, standard parallels, spheroid, datum, prime meridian, and unit from WKT (handles both WKT1 and WKT2 keywords). Builds a before/after coordinate sample using `proj4`. `generateTransformationReportHtml` produces a self-contained HTML document. `downloadTransformationReport` triggers the browser download. 21 tests. "Download Report" button wired into `CRSDisplay.tsx` (FOUND status).

3. **Corrected download** — verified no payment wall. All export functions (`copyWKT`, `copyProj4`, `downloadPrjFile`, `downloadCaseReport`, `downloadGeoJSON`, `downloadTransformationReport`) are ungated. No changes needed.

### Agent-readiness features (all 11 on production)

| # | Feature | File/endpoint | Status |
|---|---------|---------------|--------|
| 1 | Link headers (RFC 8288) | `vercel.json` headers + `public/_headers` | Live — `Link:` header on all routes |
| 2 | DNS-AID records | `_index._agents` TXT + `_a2a._agents` HTTPS/SVCB | Live — resolves via Cloudflare DNS |
| 3 | Markdown for Agents | Cloudflare Worker `projectionfinder-md` + `public/index.md` | Live — `Accept: text/markdown` returns `text/markdown` on homepage |
| 4 | Content Signals | `public/robots.txt` | Live — `Content-Signal: ai-train=no, search=yes, ai-input=yes` |
| 5 | API catalog (RFC 9727) | `public/.well-known/api-catalog` | Live — `application/linkset+json` |
| 6 | OAuth discovery (RFC 8414) | `public/.well-known/oauth-authorization-server` | Live — `application/json` |
| 7 | OAuth Protected Resource (RFC 9728) | `public/.well-known/oauth-protected-resource` | Live — `application/json` |
| 8 | Auth.md | `public/auth.md` | Live — `text/markdown` |
| 9 | MCP Server Card (SEP-1649) | `public/.well-known/mcp/server-card.json` | Live — `application/json` |
| 10 | Agent Skills index | `public/.well-known/agent-skills/index.json` | Live — 4 skills, `application/json` |
| 11 | WebMCP | `src/services/webmcp.ts` | Live — 4 tools via `navigator.modelContext.provideContext()` |

Additional files: `public/openapi.json` (OpenAPI 3.0, all 8 endpoints), `public/docs/api/index.html` (API docs page), `public/.well-known/llms.txt` (updated with agent discovery links + GeoPackage).

### Infrastructure cutover

- **DNS**: `projectionfinder.com` zone moved from Porkbun NS to Cloudflare NS (`ajay.ns.cloudflare.com`, `dee.ns.cloudflare.com`). Zone status: `active`.
- **DNS proxying**: `www.projectionfinder.com` CNAME set to proxied (orange cloud) so traffic routes through Cloudflare.
- **DNSSEC**: Enabled on zone. Status: `pending` — DS record must be added at Porkbun to complete validation. DS record: `projectionfinder.com. 3600 IN DS 2371 13 2 DC958FCCF0BC01329E25180BEDC3E57DB4894E9EC0537CDC5001D7AFB6A276BD`.
- **API URL**: Updated from `https://pf-api.axisspatial.com` to `https://api.projectionfinder.com` in `src/services/api.ts`, `src/services/tracking.ts`, and both test files.
- **Markdown Worker**: Deployed `projectionfinder-md` Worker with route `www.projectionfinder.com/*`. Serves `/index.md` with `text/markdown` content-type when `Accept: text/markdown` is requested. Passes through for all other requests.
- **content_converter**: Disabled (zone-level setting `content_converter` set to `off`). The Cloudflare-native Markdown for Agents feature was enabled but it overrode the Worker's `content-type` header back to `text/html`. The Worker approach is more reliable for the homepage.

### SEO updates

- Branding updated from "One-click GIS migration to cloud for GIS teams" to "The agentic layer for geospatial teams" in `index.html` JSON-LD schemas and `public/.well-known/llms.txt`.
- GeoPackage added to supported formats in JSON-LD `featureList` and `llms.txt`.
- Agent discovery links section added to `llms.txt`.
- NAD83 vs WGS84 article rewritten for CTR (title, TL;DR, comparison table, SVG diagram, footer, CTA) — `public/blog/nad83-vs-wgs84-datum-offset/index.html`.
- Results page decluttered — 3-tier CRS card hierarchy, grouped exports, collapsible WKT definition.
- Location hint feature — `src/services/detection/regionHint.ts` + `src/components/features/LocationHint.tsx`, 12 tests.
- Expandable candidate evidence — `CandidateItem` in `CRSDisplay.tsx` with evidence for/against, per-candidate feedback, candidate-viewed tracking.

## Commits in this session

```
c05b178 feat: Cloudflare Worker for Markdown for Agents, DNS proxying, SEO updates
1ef3199 docs: update coordinate input wind-down evidence
61c8abb fix: static markdown for agents negotiation via /index.md
0724382 fix: add _headers for Cloudflare Pages content-type + Link headers
61f9649 feat: GeoPackage support, agent-readiness (RFC 8288/9727, WebMCP, DNS-AID), API URL to api.projectionfinder.com
```

## Test status

418 tests pass across 33 files. Zero failures. TypeScript clean. ESLint clean. Prettier clean.

## Remaining tasks

1. **DNS propagation**: `api.projectionfinder.com` still resolves to old Porkbun parking IPs in some DNS resolvers. Works correctly via Cloudflare DNS (`1.1.1.1`). Will self-correct as TTLs expire.
2. **DNSSEC DS record**: Add the DS record at Porkbun to complete DNSSEC validation.
3. **Blog page markdown**: The homepage returns `text/markdown` correctly. Blog pages return `text/html` body (not converted to markdown) because the `content_converter` was disabled to prevent it from overriding the Worker's content-type on the homepage. Fix: either create static `.md` versions of blog pages served by the Worker, or re-enable `content_converter` with a configuration rule that excludes the homepage.
4. **Vercel `vercel.json` markdown rewrite**: The `has`-condition rewrite for `Accept: text/markdown` → `/index.md` was added to `vercel.json` but never tested end-to-end on Vercel because the Cloudflare Worker intercepts before Vercel. If the Worker route is ever removed, verify the Vercel rewrite works.
5. **isitagentready.com test**: Run the full test against `https://www.projectionfinder.com` to confirm all 11 features pass.
6. **OAuth endpoints**: The OAuth metadata files reference endpoints (`/oauth/authorize`, `/oauth/token`, `/jwks.json`) that don't exist yet on the Worker. These are discovery-only — no actual OAuth flow is implemented.
7. **MCP transport endpoint**: The MCP server card references `https://api.projectionfinder.com/mcp` but no MCP transport handler exists on the Worker yet.

## Key files

- `worker/md/src/index.ts` — Markdown negotiation Worker
- `worker/md/wrangler.jsonc` — Worker config
- `worker/api/src/index.ts` — Main API Worker (8 endpoints, D1/R2/AI)
- `public/_headers` — Cloudflare Pages content-type + Link headers
- `vercel.json` — Vercel headers, rewrites, content-types
- `public/index.md` — Static markdown for homepage
- `public/.well-known/` — All agent discovery files
- `public/openapi.json` — OpenAPI 3.0 spec
- `public/auth.md` — Agent auth guide
- `public/docs/api/index.html` — API documentation page
- `src/services/parsers/geopackageParser.ts` — GeoPackage parser
- `src/services/transformationReport.ts` — Transformation report generator
- `src/services/webmcp.ts` — WebMCP tools
- `src/services/detection/regionHint.ts` — Location hint re-ranking
- `src/services/api.ts` — API client (`DEFAULT_API_URL = 'https://api.projectionfinder.com'`)
- `src/services/tracking.ts` — Funnel event tracking
- `src/components/features/CRSDisplay.tsx` — Expandable candidate evidence + per-candidate feedback
- `src/components/features/LocationHint.tsx` — Region dropdown
- `src/components/features/CandidateFeedback.tsx` — Per-candidate feedback
- `docs/FOUNDRY_ROADMAP.md` — Durable roadmap
