# Projection Finder — Foundry Roadmap & Handoff

**Last updated:** 2026-07-15
**Repo:** `najahpokkiri/projection-detector` (private)
**Live:** Vercel `www.projectionfinder.com` · Cloudflare Worker API `api.projectionfinder.com`
**GBrain:** `docs/product-foundry/products/projectionfinder-pro` (source `axis-product`)

**Analytics/growth execution plan:** [`ANALYTICS_GROWTH_ROADMAP_2026-07-15.md`](ANALYTICS_GROWTH_ROADMAP_2026-07-15.md) · [`../TODO.md`](../TODO.md)

This document is the durable plan, decision log, and handoff for extending Projection Finder into the Product Foundry's first product. It exists in git and in GBrain so any agent can resume work without re-deriving context.

---

## 1. What exists today

**Product:** browser-only CRS detector. No server upload; all parsing/scoring/transform runs client-side (ADR-006).

**Stack:** React 18 + TypeScript + Vite 5 + Tailwind + Vitest + Playwright. Map = Leaflet + react-leaflet. GIS = shpjs (Shapefile), geotiff.js, proj4js, xlsx. Frontend deploy = Vercel. API deploy = Cloudflare Workers.

**Domain boundary:** `projectionfinder.com` is the product domain and `api.projectionfinder.com` is its API. `predictionfinder.com` is not referenced by this repository and is not managed in the product's Cloudflare account; do not merge or route it into Projection Finder without a separate ownership decision.

**Capabilities implemented:**
- File parsers: Shapefile (.zip), GeoJSON, GeoTIFF, CSV, XLSX. GeoPackage marked "soon".
- Deterministic CRS extraction: `.prj` (Shapefile), GeoTIFF GeoKeys, GeoJSON RFC 7946 validation → status `FOUND`.
- Heuristic candidate ranking (`src/services/detection/coordinateAnalyzer.ts` + `shapefileParser.ts` `generateGeographicCandidates`/`generateProjectedCandidates`): registry-based, scores by bounds-containment, region match, centroid proximity, unit, common-CRS bonus → status `GUESSED` / `UNKNOWN`.
- Transform + map preview: proj4js → WGS84, Leaflet render (max 500 features).
- Exports: copy WKT/PROJ4, download `.prj`, "Reproject to WGS84" (vectors), case-report JSON.
- SEO/GEO: llms.txt, FAQ + SoftwareApplication + FAQPage schema, sitemap, IndexNow, AI-crawler robots.
- 419 tests pass (`npm run validate`).

**Known gaps (from SEO_IMPLEMENTATION.md / PRD):**
- Candidate generation lives inside `shapefileParser.ts` only — not shared with other parsers.
- No transform-based plausibility scoring (sample→WGS84 validity check).
- No UTM auto-zone (relies on pre-defined zones in the curated registry).
- No axis-order variant candidates (4326 lon/lat vs lat/lon as distinct candidates).
- "Assign CRS" dropdown for UNKNOWN — unchecked.
- Custom target CRS selector — unchecked.
- GeoPackage — not implemented.
- No AI in the app (PRD's "Context Assist (LLM)" was never built).
- No in-app feedback widget (PRD success metric "in-app feedback" never built).

---

## 2. Decisions (locked)

1. **Build here, not a separate foundry repo.** The foundry's ProjectionFinder Pro is an extension of this repo. Tests already live here. (Operating contract's "no products before setup DoD" rule is founder-overridden for this slice.)
2. **Use one public frontend.** Vercel serves `projectionfinder.com`; Cloudflare hosts the backend Worker at `api.projectionfinder.com`. The temporary Cloudflare Pages mirror was retired and deleted on 2026-07-15.
3. **AI is narration only.** The deterministic candidate generator owns CRS truth. Workers AI explains evidence in plain language; it must never invent/override an EPSG code, candidate, or score.
4. **Default AI model: `@cf/zai-org/glm-4.7-flash`** (fast, multilingual). Alternatives: `@cf/moonshotai/kimi-k2.6`, `@cf/meta/llama-3.1-8b-instruct-fast`. NOT `glm-5.2` (flagship/agentic — overkill for narration). GLM models are reasoning models: budget `max_tokens >= 400` and discard `reasoning_content`.
5. **No raw geometry to the model.** The SPA sends a redacted summary (status, EPSG, candidate scores, evidence strings, coordinate stats) — never coordinates.
6. **GeoLibre is the exploration surface, not a rebuild.** Generate `.geolibre.json` projects; share via R2; open in `web.geolibre.app/?url=...`. Don't rebuild its GIS workspace.

---

## 3. Cloudflare resources (provisioned on `najah@axisspatial.com`, account `273beb17528520d93846cfb8a765b5fa`)

| Resource | Name / ID | Purpose |
|---|---|---|
| KV namespace | `FEEDBACK` (`2ddf3a331700429799d3a43657edd1a2`) | Feedback storage + rate-limit counters + meta counts |
| R2 bucket | `projectionfinder-projects` | Shareable GeoLibre project files (TTL 30 days) |
| AI Gateway | `pi` | Observability + retries for Workers AI calls |
| Worker | `projectionfinder-api` | Backend — custom domain `api.projectionfinder.com` |

**Account auth note:** the agent runtime re-injects the personal `abdulnajahp@gmail.com` token per shell call. For wrangler, prefix every command:
```bash
export CLOUDFLARE_API_TOKEN="$CLOUDFLARE_API_TOKEN_AXIS"
export CLOUDFLARE_ACCOUNT_ID="273beb17528520d93846cfb8a765b5fa"
```
`.profile` and `.bashrc` are pinned to the Axis token so login shells resolve to `najah@axisspatial.com`.

---

## 4. Roadmap

### Phase 0 — Cloudflare mirror ✅ RETIRED
- The temporary Cloudflare Pages mirror was deployed during bootstrap, then deleted on 2026-07-15 after Vercel was confirmed as the sole frontend.

### Phase 1 — Backend Worker + feedback + AI narration ✅ DONE
- **1a** ✅ KV + R2 + Worker scaffold written (`worker/api/`): feedback→KV, project→R2, ai/explain→Workers AI, CORS allowlist, per-IP rate limits.
- **1b** ✅ Worker bugs fixed (`ctx.waitUntil`, `toISOString()`, R2 `expirationTtl` removed). Typecheck passes. Deployed to `https://api.projectionfinder.com` (Workers Custom Domain).
- **1c** ✅ `FeedbackPanel` (floating widget: rating 1-5, category, message, optional email) + `AiExplain` (explain button → GLM narration) wired into `App.tsx`. Vitest tests (22 new).
- **1d** ✅ End-to-end verified live: feedback → KV, explain → GLM 4.7 Flash, health → 200. The current suite has 418 passing tests.

### Phase G — GeoLibre integration
- **G1** ✅ `generateGeoLibreProject(parseResult, selectedCandidate)` → `.geolibre.json` with features reprojected to WGS84. 8 tests.
- **G2** ✅ "Open in GeoLibre" button (`GeoLibreShare`): generates project → POST to Worker → R2 → opens `web.geolibre.app/?url=<worker>/p/<id>&layout=compact`. End-to-end verified: R2 round-trip, CORS `*`, GeoLibre loads. Wired into `App.tsx`.
- **G3** Per-candidate GeoLibre preview: each candidate transforms data → project → preview link.
- **G4** (optional) Embedded GeoLibre iframe replacing/augmenting Leaflet with `?maponly`.

### Phase 2 — Detection improvements
- Extract candidate generation from `shapefileParser.ts` into shared `src/services/detection/candidateGenerator.ts` (used by all parsers).
- Transform-based plausibility scoring: transform sample points to WGS84 via proj4, check valid lon/lat + non-global-spanning bbox + area-of-use.
- UTM auto-zone: compute zone from centroid, add `EPSG:326xx`/`258xx` candidates dynamically.
- Axis-order variant candidates (4326 lon/lat vs lat/lon) with evidence.
- Expand CRS registry (more national grids, US State Plane, ETRS89 LAEA).
- 14 golden fixtures from the foundry plan.

### Phase 3 — Pasted-coordinates input mode (foundry Slice 1)
- A "paste coordinates" tab alongside file upload → analyze pasted pairs → candidates → preview. No file needed.

### Phase 4 — Product/UX gaps
- "Assign CRS" dropdown for UNKNOWN status.
- Custom target CRS selector (reproject to any EPSG, not just WGS84).
- GeoPackage support (sql.js / WASM) or hand-off to GeoLibre project.
- Formalize evidence packet (input hash, candidate scores, checks, output hash, warnings) in the case report.

### Phase 5 — Foundry alignment / ops
- Staging + production Cloudflare environments for the Worker.
- Per-product budget alerts via AI Gateway analytics.

### Phase 6 — Analytics, growth, and SEO feedback loop
- Execute the dated Cloudflare/D1/Analytics Engine instrumentation plan.
- Turn observed product intent into measured SEO hypotheses, not unvalidated content volume.
- See `docs/ANALYTICS_GROWTH_ROADMAP_2026-07-15.md` and root `TODO.md` for dated work and acceptance gates.

---

## 5. Worker spec (`worker/api/`)

```
POST /feedback    { rating:1-5, category, message, email?, status?, userAgent? } -> { ok, id }      (KV, 10/hr/IP)
POST /project    <.geolibre.json body>                                            -> { ok, id, url, geolibre_url } (R2, 30/hr/IP, 30-day TTL)
GET  /p/:id      -> project JSON (CORS *)                                          (serves R2, for web.geolibre.app)
POST /ai/explain { context(redacted), question?, model? }                          -> { ok, explanation, model }   (Workers AI via 'pi' gateway, 60/hr/IP)
GET  /health     -> { ok, ts, model }
```

Guardrails enforced server-side:
- Origin allowlist (`ALLOWED_ORIGINS`): projectionfinder.com and localhost dev servers.
- AI allowlist: only `glm-4.7-flash`, `kimi-k2.6`, `llama-3.1-8b-instruct-fast` (the non-fast id was retired on 30 May 2026).
- AI system prompt forbids inventing EPSG/candidates; status GUESSED/UNKNOWN must not be presented as certain.
- All POSTs rate-limited per IP via KV counters.
- Feedback stored 90 days; projects 30 days; IP hashed with SHA-1.

**Known bugs to fix before deploy:** `ctx.waitWhile` → `ctx.waitUntil` (×2); `new Date().toISOString` missing `()`.

---

## 6. Verify commands

```bash
# SPA (from repo root)
npm run validate          # format + lint + typecheck + tests
npm run build             # -> dist/
npm run dev               # localhost:5173

# Worker (from worker/api)
cd worker/api && npm install && npm run typecheck && npm run deploy

# Cloudflare API Worker (Axis token)
export CLOUDFLARE_API_TOKEN="$CLOUDFLARE_API_TOKEN_AXIS"
export CLOUDFLARE_ACCOUNT_ID="273beb17528520d93846cfb8a765b5fa"
wrangler tail projectionfinder-api   # live logs

# Deployed URLs
curl -s https://www.projectionfinder.com/ | head -1
curl -s https://api.projectionfinder.com/health
```

---

## 7. Handoff (for the next agent)

**Where things are right now:** Phase 1 and Phase G1–G2 are done. The SPA on `www.projectionfinder.com` can detect CRS, narrate results via GLM 4.7 Flash, collect feedback to KV, and share projects to GeoLibre via R2. The temporary Cloudflare Pages mirror is retired.

**Don't redo:** the Cloudflare account is switched to `najah@axisspatial.com` and pinned in `.profile`/`.bashrc`. KV + R2 + AI gateway are provisioned. The Worker is deployed at `https://api.projectionfinder.com`. Workers AI is verified working (`glm-4.7-flash`). Do not recreate the deleted Pages mirror.

**Don't forget:** the runtime re-injects the personal Cloudflare token per shell call — always prefix wrangler with the two `export` lines above. AI narration only; never send raw geometry; never let the model override deterministic candidates.

**Next high-value steps:** Phase 2 (detection improvements — extract candidate generators, UTM auto-zone, transform-based plausibility scoring) or Phase 3 (pasted-coordinates input mode).
