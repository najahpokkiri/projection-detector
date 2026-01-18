# SEO Implementation Tracker

Based on consultations with Gemini 2.5 Pro and Gemini 3 Pro Preview (as $500K SEO consultants for geospatial domain).

## Domain Strategy
- **Primary:** projectionfinder.com
- **Redirects:** findmyprojection.com, whatcrs.com (with UTM tracking)

---

## Implementation Checklist

### 1. Meta & Technical SEO
- [x] Update canonical URL to projectionfinder.com ✅
- [x] Update sitemap.xml with projectionfinder.com ✅
- [x] Update robots.txt (with AI crawler allowances) ✅
- [x] Add Schema.org SoftwareApplication markup (enhanced) ✅
- [x] Ensure H1 is "Projection Finder" ✅
- [x] Add H2s for each file type (Shapefile, GeoTIFF, GeoJSON, CSV) ✅
- [x] Add og-image.png for social sharing ✅
- [x] Fix www → non-www 301 redirect ✅
- [x] Fix trailingSlash to match canonical URLs ✅
- [x] Add IndexNow support for fast Bing/Yandex indexing ✅
- [x] Create llms.txt for AI/LLM crawlers ✅

### 2. On-Page Content (Critical)
- [x] Add "A free tool by Axis Spatial" with link ✅
- [x] Add FAQ section below the tool ✅
- [x] Add "How it works" brief explanation ✅
- [x] Add privacy/security statement prominently ("Files never leave your browser") ✅
- [x] Include both "projection" AND "CRS" terminology in content ✅
- [x] Add blog link in homepage footer ✅

### 3. Target Keywords in Content
- [x] "Find projection of shapefile"
- [x] "Wrong projection / incorrect CRS" ✅ NEW PRIORITY
- [x] "Fix .prj file"
- [x] "Verify CRS is correct"
- [x] "GeoJSON wrong coordinates / wrong location"
- [x] "Detect GeoTIFF projection"
- [x] "EPSG code finder"
- [x] "Coordinate Reference System (CRS)"

### 4. Feature Enhancements for SEO Value
- [ ] Output EPSG code prominently
- [ ] Output WKT string (already done)
- [ ] Add "Download .prj file" feature (already done)
- [ ] Position as "pre-step to epsg.io"

### 5. Footer & Branding
- [ ] Add "By Axis Spatial" link in footer
- [ ] Add link to epsg.io for "Learn more about this CRS"

---

## Detailed SEO Tasks

### Task 1: Update Canonical URLs
Files: index.html, sitemap.xml
Change: findmyprojection.com → projectionfinder.com

### Task 2: Add Axis Spatial Branding
Location: Header or footer
Content: "A free tool by Axis Spatial" with link to axisspatial.com

### Task 3: Add FAQ Section
Location: Below the main tool on homepage
Questions to include:
- What is a .prj file?
- Which file types are supported?
- Is my data secure?
- How does projection detection work?
- What is an EPSG code?

### Task 4: Add "How It Works" Section
Location: Below dropzone or in about section
Content: Brief explanation of client-side processing, coordinate analysis, EPSG matching

### Task 5: Enhance Security Messaging
Location: Multiple places (dropzone, footer)
Content: "100% browser-based • Files never leave your device • No server upload"

### Task 6: Add File-Type Specific H2s
Location: Below main H1
Content: Subheadings for each file type to capture specific queries

### Task 7: Bridge CRS and Projection Terminology
Location: Throughout content
Strategy: Use "projection" in user-facing copy, "CRS" in technical contexts

### Task 8: Add epsg.io Integration Link
Location: CRS result display
Content: "View on epsg.io" link when EPSG code is detected

---

## Search Queries to Target

### High-Intent "Panic" Queries (Updated Dec 2024)
**Wrong/Incorrect Projection (Primary Focus):**
- Shapefile showing in wrong location
- GIS data wrong position on map
- Wrong projection in QGIS/ArcGIS
- Fix incorrect .prj file
- Shapefile CRS is wrong
- GeoJSON coordinates in meters not degrees

**Missing/Unknown Projection (Secondary):**
- Recover missing .prj file shapefile
- Identify unknown coordinate system shapefile
- Fix undefined spatial reference error

### Tool Queries
- Online projection detector
- Verify shapefile projection online
- Check if .prj file is correct
- GeoTIFF metadata viewer online
- Extract EPSG from prj file

### Informational (Blog Content Later)
- Why is my shapefile in the wrong location
- How to verify projection is correct
- What is a .prj file
- WGS84 vs NAD83 explained
- GeoJSON projection problems

---

## Generative Engine Optimization (GEO) - AI Search Readiness

> For AI-driven search (ChatGPT, Gemini, Perplexity) - 2026 standard

### GEO Implementation Checklist

| Task | Status | Notes |
|------|--------|-------|
| **llms.txt** | ✅ Done | `/llms.txt` and `/.well-known/llms.txt` |
| **Direct-Answer Formatting** | ✅ Done | Homepage starts with clear tool description |
| **FAQ Schema** | ✅ Done | FAQPage JSON-LD in index.html |
| **SoftwareApplication Schema** | ✅ Done | Enhanced schema with audience, category |
| **Semantic HTML** | ✅ Done | React components use `<main>`, `<article>`, `<section>` |
| **Structured Headers** | ✅ Done | H2/H3 hierarchy in blog posts |
| **robots.txt AI Crawlers** | ✅ Done | Explicitly allows GPTBot, Claude, Perplexity |

### llms.txt Contents

Located at `/public/llms.txt`:
- Tool name and description
- Key features (bulleted)
- Supported file formats
- Common use cases
- Technical details
- Creator info

### AI Crawler Allowances (robots.txt)

```
User-agent: OAI-SearchBot
Allow: /

User-agent: GPTBot
Allow: /

User-agent: anthropic-ai
Allow: /

User-agent: PerplexityBot
Allow: /
```

---

## Progress Log

| Date | Task | Status |
|------|------|--------|
| 2025-12-28 | Created SEO tracker | Done |
| 2025-12-28 | Update canonical URLs | ✅ Done |
| 2025-12-28 | Add Axis Spatial branding | ✅ Done |
| 2025-12-28 | Add FAQ section | ✅ Done |
| 2025-12-28 | Add How It Works | ✅ Done |
| 2025-12-28 | Enhance security messaging | ✅ Done |
| 2025-12-28 | Add file-type H2s | ✅ Done |
| 2025-12-28 | Add epsg.io link | ✅ Done |
| 2025-12-28 | Bridge CRS/Projection terminology | ✅ Done |
| 2025-12-28 | **Reframe messaging: wrong projection (not just missing)** | ✅ Done |
| 2025-12-28 | Update meta tags for "verify" and "fix" keywords | ✅ Done |
| 2025-12-28 | Add FAQ questions about wrong projections | ✅ Done |
| 2025-12-28 | Add Axis Spatial CTAs with UTM tracking | ✅ Done |
| 2026-01-18 | Create og-image.png for social sharing | ✅ Done |
| 2026-01-18 | Add Organization schema | ✅ Done |
| 2026-01-18 | Add FAQPage schema to index.html | ✅ Done |
| 2026-01-18 | Add BreadcrumbList schema to blog posts | ✅ Done |
| 2026-01-18 | Update blog publication dates (staggered) | ✅ Done |
| 2026-01-18 | Add blog link to homepage footer | ✅ Done |
| 2026-01-18 | Add internal linking between blog posts | ✅ Done |
| 2026-01-18 | Create IndexNow key + ping script | ✅ Done |
| 2026-01-18 | Fix www → non-www redirect (301) | ✅ Done |
| 2026-01-18 | Fix trailingSlash mismatch | ✅ Done |
| 2026-01-18 | Create llms.txt for AI crawlers | ✅ Done |
| 2026-01-18 | Enhance schema to SoftwareApplication | ✅ Done |

---

## Future Feature: Reproject & Save

**User feedback**: The tool detects projections but doesn't allow saving files with the correct projection or reprojecting to a different CRS. This would complete the workflow for users with missing .prj files or wrong projections.

### What Users Want
1. **"Save with projection"** - Assign a CRS to files missing metadata
2. **"Reproject to WGS84"** - Transform coordinates to standard CRS for sharing
3. **"Custom target CRS"** - Reproject to any EPSG code

---

### Technical Feasibility by Format

#### ✅ VECTOR FORMATS (GeoJSON, Shapefile, CSV) - HIGHLY FEASIBLE

**How it works**: proj4js (already in our codebase) transforms coordinates mathematically:
```typescript
// Already implemented in transformService.ts
proj4(`EPSG:${sourceEPSG}`, 'EPSG:4326', [x, y])
```

**Implementation approach**:
- Parse file → Extract coordinates → Transform with proj4js → Re-serialize to format
- Shapefile: Parse with shpjs → Transform → Export as GeoJSON (can't write .shp in browser)
- GeoJSON: Direct coordinate transformation → Export
- CSV: Parse → Transform coordinate columns → Re-export CSV

**Limitations**:
- Floating-point precision (40.99999999999986 vs 41.0)
- NAD27↔NAD83 requires NTv2 grid files for sub-meter accuracy (~10-20MB bundle size)
- Can't export Shapefile format from browser (would export as GeoJSON with embedded CRS)

---

#### ⚠️ RASTER FORMATS (GeoTIFF) - CHALLENGING

**Why rasters are harder**:
Unlike vectors where you just transform coordinate pairs, raster reprojection requires:

1. **Pixel resampling**: Output grid won't align with input grid
2. **Interpolation**: Estimate values at non-integer coordinates
3. **Memory**: A 12,000×12,000 image = ~1.7GB raw, exceeds browser limits

**Interpolation methods**:
| Method | Best For | Quality |
|--------|----------|---------|
| Nearest Neighbor | Categorical data (land cover) | Preserves values, pixelated |
| Bilinear | Continuous data (elevation, imagery) | Smooth, some blurring |
| Cubic | Noisy data (SAR) | Smoothest, best noise reduction |

**Current JavaScript libraries**:
- **geotiff.js**: Parse only, NO reprojection capability
- **geowarp**: Low-level raster reprojection, experimental, <50MB files only
- **OpenLayers**: Canvas-based triangle reprojection for display (not export)

**Browser memory limits**:
| Browser | Limit |
|---------|-------|
| Chrome/Edge | 1-4 GB per tab |
| Firefox | 2-4 GB per tab |
| Safari | 1-2 GB per tab |

**Recommendation**:
- Phase 1: Detect CRS only, show bounds preview in WGS84
- Phase 2: Integrate geowarp for small files (<50MB)
- Phase 3: Offer optional server-side reprojection for large files

---

#### ⚠️ GEOPACKAGE - FEASIBLE (Read-only)

**Parsing**: geopackage-js uses sql.js (WASM SQLite) to read .gpkg in browser
**Reprojection**: Extract vectors → proj4js transformation → Export as GeoJSON
**Overhead**: sql.js adds ~500KB to bundle

---

### Implementation Phases

**Phase 1 - MVP (Browser-only)**
- [x] Add "Reproject to WGS84" button for all vector formats ✅ DONE
- [x] Add "Download .prj file" for detected/selected CRS ✅ DONE
- [ ] Add "Assign CRS" dropdown for files with UNKNOWN status
- [x] GeoTIFF: Show reprojected bounds only, no pixel transformation ✅ DONE
- [x] Add info message for GeoTIFF explaining raster reprojection limitations ✅ DONE

**Phase 2 - Enhanced**
- [ ] Add custom target CRS selector (EPSG code input)
- [ ] Integrate geowarp for small GeoTIFF reprojection (<50MB)
- [ ] Add memory usage warnings for large files
- [ ] Support GeoPackage vector extraction

**Phase 3 - Advanced**
- [ ] Bundle NAD27/NAD83 grid shift files for accurate transforms
- [ ] Cloud Optimized GeoTIFF (COG) streaming support
- [ ] Optional server-side fallback for large raster reprojection

---

### Key Libraries

| Library | Purpose | Status |
|---------|---------|--------|
| proj4js | Coordinate transformation | ✅ Already using |
| shpjs | Shapefile parsing | ✅ Already using |
| geotiff.js | GeoTIFF parsing | ✅ Already using |
| geowarp | Raster reprojection | 🔄 Evaluate for Phase 2 |
| geopackage-js | GeoPackage parsing | 🔄 Evaluate for Phase 2 |

---

### Why We Can't Fully Reproject GeoTIFFs (Yet)

1. **No browser library exists** for production-ready raster reprojection
2. **Memory constraints** - large imagery exceeds browser tab limits
3. **Computational intensity** - pixel-by-pixel resampling is slow without GPU
4. **Export format** - can't write GeoTIFF from browser (would need to offer PNG/JPEG with world file)

**Workaround options**:
- Suggest users use QGIS/GDAL for raster reprojection
- Offer server-side processing (breaks our "100% browser" promise)
- Only support small files with geowarp

---

## QA Fixes

See `FIXES_TRACKER.md` for all bug fixes and QA improvements.
