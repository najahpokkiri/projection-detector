# Projection Detector - Product Requirements Document

**Version:** 2.0
**Last Updated:** 2024-12-27
**Status:** Draft - Pending Approval

---

## 1. Executive Summary

Projection Detector is a **browser-only** tool that helps GIS professionals identify coordinate reference systems (CRS) in spatial data files. It extracts CRS metadata when present and ranks likely candidates when metadata is missing—a common problem that cannot be reliably "auto-detected" from coordinates alone.

**Key Differentiators:**
- Runs entirely in the browser (no file uploads to servers)
- Clear distinction between "CRS found" vs "CRS guessed"
- Explainable scoring with evidence strings
- Optional AI enhancement (Vertex AI) for contextual hints
- Offline-first PWA architecture

---

## 2. Problem Statement

### The "Mystery Shapefile" Problem

GIS analysts frequently receive spatial data files with missing or incorrect CRS metadata:
- Shapefiles missing `.prj` files
- GeoJSON with projected coordinates mislabeled as WGS84
- Data from legacy systems with undocumented projections
- CSV files with coordinate columns but no CRS indication

**Current Pain Points:**
1. Trial-and-error reprojection in QGIS/ArcGIS
2. Sending files back to data providers for clarification
3. Incorrect assumptions leading to spatial errors
4. No quick way to validate CRS before importing into workflows

---

## 3. Target Users

### Primary Users
| User Type | Need | Pain Point |
|-----------|------|------------|
| **GIS Analyst** | Quickly identify CRS for client datasets | Wastes hours on trial-and-error |
| **Data Scientist** | Validate coordinates before analysis | Axis-order mistakes cause errors |
| **Remote Sensing Specialist** | Inspect GeoTIFF extent/CRS | Desktop tools are heavyweight |
| **Web Developer** | Debug map tile alignment issues | Lacks GIS expertise |

### User Environment
- Modern browser (Chrome, Firefox, Safari, Edge)
- Files range from KB to ~100MB
- May work offline or behind corporate firewalls
- Varying GIS expertise (beginner to expert)

---

## 4. User Stories

### Epic 1: CRS Extraction (Deterministic)
> As a GIS analyst, I want to immediately see the CRS when my file contains it, so I can confidently use the data.

**Stories:**
- US-1.1: Given a Shapefile ZIP with a `.prj` file, show the WKT and EPSG code with status "FOUND"
- US-1.2: Given a GeoTIFF with embedded CRS, display projection info, extent, and pixel size
- US-1.3: Given a GeoPackage, list all layers with their respective SRS entries
- US-1.4: Given a GeoJSON, assume WGS84 per RFC 7946 unless coordinates suggest otherwise

### Epic 2: CRS Ranking (Heuristic)
> As a data scientist, I want the tool to suggest likely CRS options when metadata is missing, so I can make an informed decision.

**Stories:**
- US-2.1: Given a file without CRS, generate top 5 candidates with confidence scores
- US-2.2: Show evidence for each candidate (e.g., "coordinates look like meters", "bbox plausible for EPSG:27700")
- US-2.3: Preview transformed data on a basemap for visual sanity-checking
- US-2.4: Never show a single "detected" CRS unless metadata confirms it

### Epic 3: Export & Integration
> As a GIS analyst, I want to export usable CRS definitions, so I can fix my data in other tools.

**Stories:**
- US-3.1: Copy WKT/PROJ string to clipboard
- US-3.2: Download `.prj` file for Shapefiles
- US-3.3: Export JSON "case report" with detection results for documentation

### Epic 4: CSV Support
> As a data scientist, I want to load CSV files and identify which columns contain coordinates, so I can assign a CRS.

**Stories:**
- US-4.1: Auto-detect coordinate column pairs (lat/lon, x/y, easting/northing)
- US-4.2: Handle various delimiters (comma, tab, semicolon)
- US-4.3: Apply same ranking logic as other formats

### Epic 5: AI-Enhanced Detection (Optional)
> As a user, I want AI to help interpret filenames and provide hints, while ensuring my geometry data stays private.

**Stories:**
- US-5.1: Parse filenames for geographic hints (e.g., "london_osgb.shp" → UK)
- US-5.2: Accept natural language hints ("data from Bavaria, UTM zone 32")
- US-5.3: Explain why candidates are ranked certain ways
- US-5.4: Toggle AI features on/off with clear privacy messaging

---

## 5. Functional Requirements

### R1: File Ingestion (Local Only)

| Requirement | Details | Priority |
|------------|---------|----------|
| R1.1 | Drag & drop zone + file picker | Must |
| R1.2 | Parse Shapefile from ZIP | Must |
| R1.3 | Parse GeoTIFF | Must |
| R1.4 | Parse GeoJSON | Must |
| R1.5 | Parse GeoPackage | Should |
| R1.6 | Parse CSV with coordinate detection | Should |
| R1.7 | Process files up to 100MB | Must |
| R1.8 | No server upload - all parsing client-side | Must |

### R2: CRS Extraction (When Present)

| Requirement | Details | Priority |
|------------|---------|----------|
| R2.1 | Shapefile: Read `.prj` WKT, match to EPSG if possible | Must |
| R2.2 | GeoTIFF: Extract GeoKey tags for CRS | Must |
| R2.3 | GeoTIFF: Display extent (bbox) and pixel size | Must |
| R2.4 | GeoPackage: Read `gpkg_spatial_ref_sys` table | Should |
| R2.5 | Display status badge: "FOUND" vs "GUESSED" | Must |

### R3: CRS Ranking (When Missing)

| Requirement | Details | Priority |
|------------|---------|----------|
| R3.1 | Sample N points (default: 100) for analysis | Must |
| R3.2 | Detect coordinate patterns (degrees vs meters vs feet) | Must |
| R3.3 | Test both X/Y and Y/X axis orders | Must |
| R3.4 | Generate top 5 candidates with scores (0-100) | Must |
| R3.5 | Provide human-readable evidence for each candidate | Must |
| R3.6 | Support region hint to narrow candidates | Should |

### R4: Preview & Validation

| Requirement | Details | Priority |
|------------|---------|----------|
| R4.1 | Transform sample points to WGS84 for preview | Must |
| R4.2 | Display on interactive basemap (Leaflet) | Must |
| R4.3 | Allow user to select candidate and see preview update | Must |
| R4.4 | Show bbox overlay on map | Should |

### R5: Export

| Requirement | Details | Priority |
|------------|---------|----------|
| R5.1 | Copy WKT to clipboard | Must |
| R5.2 | Copy PROJ string to clipboard | Should |
| R5.3 | Download `.prj` file | Must |
| R5.4 | Export JSON case report | Should |

### R6: AI Enhancement (Optional)

| Requirement | Details | Priority |
|------------|---------|----------|
| R6.1 | Filename parsing for geographic hints | Should |
| R6.2 | Natural language CRS hint input | Could |
| R6.3 | Candidate ranking explanations | Could |
| R6.4 | Privacy toggle with clear messaging | Must (if AI enabled) |
| R6.5 | Never send coordinates to external services | Must |

---

## 6. Non-Functional Requirements

### NFR1: Performance
- Initial page load: < 3 seconds on 3G
- File parsing (10MB): < 5 seconds
- Candidate ranking: < 2 seconds
- Map preview render: < 500ms

### NFR2: Reliability
- Works offline after initial load (PWA)
- Graceful degradation if Web Workers unavailable
- All GIS operations deterministic (same input = same output)

### NFR3: Usability
- Mobile-responsive layout
- Keyboard accessible
- Clear loading states for long operations
- Contextual help for GIS concepts

### NFR4: Privacy
- No file uploads to external servers
- AI features optional and clearly labeled
- Only metadata (never geometry) sent to AI
- No analytics without consent

### NFR5: Browser Support
- Chrome/Edge 90+
- Firefox 90+
- Safari 15+
- No IE11 support

---

## 7. Technical Architecture

### Stack Decisions

| Layer | Technology | Rationale |
|-------|------------|-----------|
| Framework | React 18 | Component model, ecosystem |
| Build | Vite 5 | Fast dev, native WASM/Worker support |
| Styling | Tailwind CSS | Rapid UI development |
| Testing | Vitest + Playwright | TDD workflow, E2E for PWA |
| Map | Leaflet + react-leaflet | Lightweight, sufficient for preview |

### GIS Libraries

| Purpose | Library | Notes |
|---------|---------|-------|
| Shapefile | shpjs | ZIP parsing, returns GeoJSON |
| GeoTIFF | geotiff.js | Metadata + optional pixel access |
| GeoPackage | @ngageoint/geopackage | WASM via sql.js |
| Transforms | proj4 | CRS definitions + reprojection |

### CRS Database Strategy

**Tiered Loading:**
1. **Tier 1 (Bundled):** ~100 common codes, ~15KB gzipped
2. **Tier 2 (Lazy):** Regional packs loaded on demand, ~30KB each
3. **Tier 3 (Remote):** Single code fetch from epsg.io API
4. **Tier 4 (Optional):** Full database download for power users

### AI Integration

- **Provider:** Google Vertex AI (Gemini 2.0 Flash)
- **Proxy:** Cloudflare Workers (API key security, CORS)
- **Privacy:** Redaction layer ensures no coordinates sent
- **Fallback:** Tool fully functional without AI

---

## 8. UI/UX Wireframe

```
┌─────────────────────────────────────────────────────────────┐
│  Projection Detector                    [AI: OFF] [?] [☰]  │
├─────────────────────────────────────────────────────────────┤
│                                                             │
│  ┌─────────────────────────────────────────────────────┐   │
│  │                                                     │   │
│  │     Drop GIS file here or click to browse          │   │
│  │                                                     │   │
│  │     Shapefile (.zip) | GeoTIFF | GeoJSON | GPKG    │   │
│  │                                                     │   │
│  └─────────────────────────────────────────────────────┘   │
│                                                             │
├─────────────────────────────────────────────────────────────┤
│  ┌──────────────────────┐  ┌────────────────────────────┐  │
│  │ RESULTS              │  │ PREVIEW                    │  │
│  │                      │  │                            │  │
│  │ Status: [FOUND]      │  │    ┌────────────────────┐  │  │
│  │                      │  │    │                    │  │  │
│  │ EPSG:27700           │  │    │   [Map Preview]    │  │  │
│  │ British National Grid│  │    │                    │  │  │
│  │                      │  │    │                    │  │  │
│  │ [Copy WKT] [.prj]    │  │    └────────────────────┘  │  │
│  │                      │  │                            │  │
│  │ ─────────────────    │  │  Bounds: 0, 0, 700000,... │  │
│  │                      │  │  Features: 1,234          │  │
│  │ Or guessed:          │  │                            │  │
│  │ ○ EPSG:27700  92%    │  │                            │  │
│  │ ○ EPSG:4326   45%    │  │                            │  │
│  │ ○ EPSG:32630  23%    │  │                            │  │
│  │                      │  │                            │  │
│  └──────────────────────┘  └────────────────────────────┘  │
│                                                             │
└─────────────────────────────────────────────────────────────┘
```

---

## 9. Acceptance Criteria

### AC1: Shapefile with .prj
```gherkin
Given a Shapefile ZIP containing a valid .prj file
When the user drops the file
Then display status "FOUND"
And show the WKT content
And offer "Copy WKT" and "Download .prj" buttons
And preview features on map
```

### AC2: Shapefile without .prj
```gherkin
Given a Shapefile ZIP without a .prj file
When the user drops the file
Then display status "GUESSED"
And show top 5 candidates with scores and evidence
And preview selected candidate on map
And never claim a single "detected" CRS
```

### AC3: GeoJSON Validation
```gherkin
Given a GeoJSON file with coordinates in degree range
When the user drops the file
Then assume WGS84 per RFC 7946
And display status "FOUND (assumed WGS84)"
And validate coordinate ranges

Given a GeoJSON file with meter-like coordinates
When the user drops the file
Then switch to candidate ranking mode
And display status "GUESSED"
```

### AC4: Offline Functionality
```gherkin
Given the app has been loaded once with network
When the network is disconnected
And the user drops a file
Then all detection features work normally
And map tiles may show cached or empty
```

---

## 10. Milestones

### Phase 1: MVP Core (Target: Week 2)
- [ ] Shapefile ZIP parsing + CRS extraction
- [ ] GeoJSON parsing + RFC 7946 validation
- [ ] GeoTIFF metadata extraction
- [ ] Basic candidate ranking (Tier 1 CRS only)
- [ ] WKT/.prj export
- [ ] Map preview with Leaflet

### Phase 2: Enhanced Detection (Target: Week 4)
- [ ] GeoPackage support
- [ ] CSV coordinate detection
- [ ] Tier 2 CRS lazy loading
- [ ] Improved scoring algorithm
- [ ] PWA with offline support

### Phase 3: AI Integration (Target: Week 6)
- [ ] Vertex AI proxy setup
- [ ] Filename parsing
- [ ] Natural language hints
- [ ] Candidate explanations
- [ ] Privacy controls

### Phase 4: Polish (Target: Week 8)
- [ ] Batch mode (multiple files)
- [ ] Case report export
- [ ] Performance optimization
- [ ] Accessibility audit
- [ ] Documentation

---

## 11. Risks & Mitigations

| Risk | Impact | Probability | Mitigation |
|------|--------|-------------|------------|
| Large file crashes browser | High | Medium | Web Workers, streaming, file size limits |
| CRS database too large | Medium | Low | Tiered loading, lazy fetch |
| False positives in ranking | Medium | Medium | Clear "guessed" status, require user confirmation |
| WASM loading fails | Medium | Low | Fallback to non-WASM parsing where possible |
| AI API costs exceed budget | Low | Low | Aggressive caching, optional feature |

---

## 12. Success Metrics

| Metric | Target | Measurement |
|--------|--------|-------------|
| Correct CRS extraction rate | 99% | Test suite with known files |
| Top-5 candidate accuracy | 80% | User feedback, test cases |
| Time to result | < 5 seconds | Performance monitoring |
| PWA lighthouse score | > 90 | Lighthouse audit |
| User satisfaction | > 4/5 | In-app feedback |

---

## 13. Open Questions

1. **State Plane Coverage:** Include all US State Plane zones in Tier 1, or lazy-load?
   - **Recommendation:** Lazy-load as regional pack

2. **Raster Preview:** Should we render a thumbnail of GeoTIFF rasters?
   - **Recommendation:** Post-MVP, optional feature

3. **Batch Export Format:** ZIP of individual .prj files or single JSON manifest?
   - **Recommendation:** Both options

---

## Appendix A: Glossary

| Term | Definition |
|------|------------|
| **CRS** | Coordinate Reference System - defines how coordinates map to Earth |
| **EPSG** | Database of CRS definitions maintained by IOGP |
| **WKT** | Well-Known Text - text format for describing CRS |
| **PROJ** | String format for defining projections (used by proj4) |
| **PRJ** | Shapefile component containing WKT projection definition |

## Appendix B: References

1. [EPSG Registry](https://epsg.io/)
2. [RFC 7946 - GeoJSON](https://datatracker.ietf.org/doc/html/rfc7946)
3. [QGIS Projections Guide](https://docs.qgis.org/latest/en/docs/user_manual/working_with_projections/)
4. [proj4js GitHub](https://github.com/proj4js/proj4js)
