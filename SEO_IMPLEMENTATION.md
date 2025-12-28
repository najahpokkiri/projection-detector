# SEO Implementation Tracker

Based on consultations with Gemini 2.5 Pro and Gemini 3 Pro Preview (as $500K SEO consultants for geospatial domain).

## Domain Strategy
- **Primary:** projectionfinder.com
- **Redirects:** findmyprojection.com, whatcrs.com (with UTM tracking)

---

## Implementation Checklist

### 1. Meta & Technical SEO
- [ ] Update canonical URL to projectionfinder.com
- [ ] Update sitemap.xml with projectionfinder.com
- [ ] Update robots.txt
- [ ] Add Schema.org SoftwareApplication markup (enhanced)
- [ ] Ensure H1 is "Projection Finder"
- [ ] Add H2s for each file type (Shapefile, GeoTIFF, GeoJSON, CSV)

### 2. On-Page Content (Critical)
- [ ] Add "A free tool by Axis Spatial" with link
- [ ] Add FAQ section below the tool
- [ ] Add "How it works" brief explanation
- [ ] Add privacy/security statement prominently ("Files never leave your browser")
- [ ] Include both "projection" AND "CRS" terminology in content

### 3. Target Keywords in Content
- [ ] "Find projection of shapefile"
- [ ] "Missing .prj file"
- [ ] "Detect GeoTIFF projection"
- [ ] "EPSG code finder"
- [ ] "Unknown coordinate system"
- [ ] "Coordinate Reference System (CRS)"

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

### High-Intent "Panic" Queries
- Recover missing .prj file shapefile
- Identify unknown coordinate system shapefile
- Fix undefined spatial reference error
- Shapefile projection is unknown

### Tool Queries
- Online projection detector
- Check shapefile projection online
- GeoTIFF metadata viewer online
- Extract EPSG from prj file

### Informational (Blog Content Later)
- What is a .prj file
- How to fix missing projection error
- WGS84 vs NAD83 explained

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

## QA Fixes (2025-12-28)

### Issues

| # | Issue | Priority | Status |
|---|-------|----------|--------|
| 1 | Add Toast Notifications for Copy Actions | Minor | ✅ Done |
| 2 | Add Hover States to Format Tags | Minor | ✅ Done |
| 3 | Fix Vercel Speed Insights 503 Error | Minor | ✅ Done |

### Improvements

| # | Improvement | Status |
|---|-------------|--------|
| 4 | Add Loading State for File Processing | ✅ Already implemented |
| 5 | Make epsg.io Link More Prominent | ✅ Done |

### Details

**1. Toast Notifications for Copy Actions**
- No visual feedback when clicking "Copy WKT" or "Copy PROJ4"
- Add toast showing "Copied to clipboard!" for 2-3 seconds
- Position: bottom-center or top-right
- Handle clipboard API errors gracefully

**2. Hover States for Format Tags**
- Format tags in dropzone have no hover feedback
- Add subtle background color change on hover
- Smooth 150-200ms transition
- Maintain disabled state for "GeoPackage (soon)"

**3. Vercel Speed Insights 503 Error**
- `/_vercel/speed-insights/vitals` returns 503
- Check vercel.json config or remove if not needed

**4. Loading State for File Processing**
- Show spinner/progress during file analysis
- Disable upload zone while processing
- Show "Analyzing file..." text

**5. epsg.io Link More Prominent**
- Current link is subtle
- Consider more visible styling or tooltip
