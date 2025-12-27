# Technical Research Summary

## Research Completed: 2024-12-27

This document summarizes all technical research conducted for Projection Detector.

---

## 1. GIS Parsing Libraries

### Shapefile: shpjs
- **Version:** 6.x
- **Bundle:** ~50 KB gzipped
- **Status:** Actively maintained
- **Pros:** Handles ZIP, returns GeoJSON, browser-native
- **Cons:** Limited error handling for malformed files
- **Decision:** Use as primary Shapefile parser

### GeoTIFF: geotiff.js
- **Version:** 2.x
- **Bundle:** ~80 KB gzipped
- **Status:** Actively maintained
- **Pros:** Full GeoKey support, Web Worker compatible, Pool for parallel decoding
- **Cons:** Large rasters need careful memory management
- **Decision:** Use for GeoTIFF metadata extraction

### GeoPackage: @ngageoint/geopackage
- **Version:** 4.x
- **Bundle:** ~1 MB (includes sql.js WASM)
- **Status:** Actively maintained by NGA
- **Pros:** Full GeoPackage support, browser-compatible
- **Cons:** Large WASM download
- **Decision:** Use for GeoPackage, lazy-load to avoid initial bundle impact

### Coordinate Transforms: proj4js
- **Version:** 2.x
- **Bundle:** ~30 KB gzipped (core)
- **Status:** Actively maintained
- **Pros:** Accurate transforms, large definition database available
- **Cons:** Need to bundle/load CRS definitions separately
- **Decision:** Use as transform engine

---

## 2. Build & Testing Stack

### Build Tool: Vite 5
**Selected** over Webpack/Parcel

**Rationale:**
- Native ESM dev server = instant HMR
- Built-in Web Worker support (`?worker` suffix)
- Built-in WASM support
- `vite-plugin-pwa` for service worker
- Rollup production builds = excellent tree-shaking

### Unit Testing: Vitest
**Selected** over Jest

**Rationale:**
- 2-10x faster than Jest
- Shares vite.config.ts (no separate config)
- Native ESM/TypeScript
- Built-in Web Worker testing
- Watch mode perfect for TDD

### E2E Testing: Playwright
**Selected** over Cypress

**Rationale:**
- Full PWA/Service Worker support
- `context.setOffline(true)` for offline testing
- Multi-browser (Chrome, Firefox, Safari)
- Parallel execution
- Better trace viewer for debugging

---

## 3. Map Preview Library

### Selected: Leaflet + react-leaflet
**Selected** over MapLibre GL / OpenLayers

| Factor | Leaflet | MapLibre | OpenLayers |
|--------|---------|----------|------------|
| Bundle | ~50 KB | ~240 KB | ~100-180 KB |
| React DX | Good | Excellent | Fair |
| Performance | Good (<10K features) | Excellent | Good |
| Complexity | Low | Medium | High |

**Rationale:**
- Smallest bundle (preview is secondary feature)
- Sufficient performance for sanity-checking
- Simple API for quick implementation
- Good offline tile caching support

---

## 4. CRS Database Strategy

### Selected: Tiered Loading

| Tier | Codes | Size | Loading |
|------|-------|------|---------|
| 1 (Core) | ~100 | ~15 KB | Bundled |
| 2 (Regional) | ~500 | ~30 KB each | Lazy by region |
| 3 (Single) | Any | ~1 KB | epsg.io API |
| 4 (Full) | ~5,000 | ~500 KB | Optional download |

**Tier 1 includes:**
- Universal: 4326, 3857, 4269, 4258
- Common national: 27700 (UK), 2154 (France), 28992 (NL)
- Popular UTM zones: 32610-32619, 32630-32637

**Rationale:**
- Fast initial load (15 KB vs 500 KB)
- Low false positives (fewer candidates to score)
- Progressive enhancement for edge cases
- epsg.io fallback ensures we never completely fail

---

## 5. LLM Integration (Vertex AI)

### Selected: Gemini 2.0 Flash via Cloudflare Workers proxy

**Use Cases:**
1. Filename parsing ("london_osgb.shp" → UK hint)
2. Natural language hints ("data from Bavaria")
3. Candidate explanations (why EPSG:27700 ranked first)

**Privacy Architecture:**
- Only text metadata sent (filename, hints, stats)
- Coordinates/geometry NEVER sent
- Explicit user opt-in required
- App works fully without AI

**Cost Estimate:**
- ~$0.10 per 1M tokens
- Typical usage: <$1/month
- Cloudflare Workers: 100k requests/day free

---

## 6. Hosting

### Selected: Vercel (static) + Cloudflare Workers (proxy)

**Why Vercel:**
- Zero config for Vite
- Preview deployments per PR
- 100GB bandwidth free
- Auto-deploy from GitHub

**Why Cloudflare Workers:**
- 100k requests/day free
- No cold starts
- Edge execution (low latency)
- Simple deployment

**Total Cost: $0**

---

## 7. Key Architectural Decisions

| Decision | Choice | Alternative Rejected |
|----------|--------|---------------------|
| File processing location | Client (browser) | Server |
| Heavy operations | Web Workers | Main thread |
| State management | React Context | Redux |
| Styling | Tailwind | CSS Modules |
| Testing | TDD with Vitest | Ad-hoc testing |
| CRS database | Tiered loading | Full bundle |
| Map library | Leaflet | MapLibre |
| LLM integration | Optional proxy | Direct API |

---

## 8. Risk Mitigations

| Risk | Mitigation |
|------|------------|
| Large file crashes | Web Workers + size limits + warnings |
| CRS guess wrong | Always show "GUESSED" status, require user confirmation |
| WASM fails to load | Fallback to non-WASM where possible |
| Offline fails | PWA with aggressive caching |
| LLM API down | App works fully without AI features |

---

## 9. Performance Targets

| Metric | Target | How |
|--------|--------|-----|
| Initial load | <3s on 3G | Code splitting, lazy loading |
| File parse (10MB) | <5s | Web Workers |
| CRS ranking | <2s | Sample 100 points, not all |
| Map render | <500ms | Leaflet canvas |
| Lighthouse PWA | >90 | Workbox caching |

---

## 10. Browser Support

| Browser | Minimum Version | Required For |
|---------|-----------------|--------------|
| Chrome | 90+ | Full support |
| Firefox | 90+ | Full support |
| Safari | 15+ | Full support |
| Edge | 90+ | Full support (Chromium) |
| IE11 | Not supported | N/A |

**Required APIs:**
- Web Workers
- WebAssembly
- FileReader
- IndexedDB (for caching)
- Service Workers (for PWA)

---

## References

- [shpjs GitHub](https://github.com/calvinmetcalf/shapefile-js)
- [geotiff.js Docs](https://geotiffjs.github.io/)
- [geopackage-js GitHub](https://github.com/ngageoint/geopackage-js)
- [proj4js GitHub](https://github.com/proj4js/proj4js)
- [Vite Docs](https://vitejs.dev/)
- [Vitest Docs](https://vitest.dev/)
- [Playwright Docs](https://playwright.dev/)
- [Leaflet Docs](https://leafletjs.com/)
- [EPSG.io](https://epsg.io/)
- [Vertex AI Docs](https://cloud.google.com/vertex-ai/docs)
