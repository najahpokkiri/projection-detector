# Devil's Advocate Analysis & Implementation Plan

**Date:** December 2024
**Purpose:** Critical evaluation of Projection Detector + test plan + implementation roadmap

---

## Part 1: Devil's Advocate Analysis of Current Features

### 1.1 Shapefile Parser - Critical Issues

| Feature | Current State | Devil's Advocate Critique |
| --- | --- | --- |
| **PRJ Parsing** | Regex pattern matching for ~15 common CRS | **FAILS** on ESRI WKT without AUTHORITY tag (most real-world files!) |
| **WGS84 Detection** | Looks for "WGS_1984" or "WGS84" | **FALSE POSITIVE** if WGS84 is datum but projection is UTM |
| **BNG Detection** | Pattern matches "British_National_Grid" | Works but **doesn't extract EPSG:27700** - returns null |
| **UTM Detection** | Extracts zone from "UTM_zone_NN" | **Only North zones** - no Southern hemisphere handling |
| **Fallback** | Returns GUESSED with coordinate analysis | Users get list but **no explanation why specific CRS rank higher** |

**Test Case (will fail):**
```
Natural Earth .prj: GEOGCS["GCS_WGS_1984",DATUM["D_WGS_1984"...
Expected: EPSG:4326
Actual: null (no AUTHORITY tag)
```

### 1.2 GeoTIFF Parser - Critical Issues

| Feature | Current State | Critique |
| --- | --- | --- |
| **GeoKey Extraction** | Uses ProjectedCSTypeGeoKey/GeographicTypeGeoKey | Works for standard files |
| **User-Defined CRS** | Returns UNKNOWN with citation | **No attempt to analyze** the WKT/citation |
| **COG Support** | Not tested | **May fail** on Cloud-Optimized GeoTIFFs with tiled structure |
| **Multi-band** | Only reads first band metadata | **May miss** per-band CRS variations |

### 1.3 GeoJSON Parser - Critical Issues

| Feature | Current State | Critique |
| --- | --- | --- |
| **RFC 7946 Compliance** | Assumes WGS84 for degree coords | **Ignores axis order** - RFC 7946 uses lon/lat, EPSG:4326 is lat/lon |
| **Legacy CRS** | Parses `urn:ogc:def:crs:EPSG::XXXX` | **Doesn't handle CRS84** which is different from EPSG:4326 |
| **Projected Detection** | Falls back to coordinate analysis | **No hint** that this was a GeoJSON (expected to be WGS84) |

**Test Case (axis order issue):**
```json
"crs": { "type": "name", "properties": { "name": "urn:ogc:def:crs:OGC:1.3:CRS84" } }
```
CRS84 = lon/lat order, EPSG:4326 = lat/lon order. Same coordinates, different meaning!

### 1.4 Coordinate Analyzer - Critical Issues

| Feature | Current State | Critique |
| --- | --- | --- |
| **Degree Detection** | x ∈ [-180,180], y ∈ [-90,90] | **FALSE NEGATIVE** for antimeridian-crossing data (lon > 180) |
| **Meter Detection** | abs(x) > 1000 | **FALSE POSITIVE** for feet data near 1000-10000 range |
| **Axis Swap** | Checks if X looks like latitude | **Only works if X ∈ [-90,90]** - breaks for other swapped CRS |
| **Region Detection** | None | **Cannot distinguish** between similar CRS (UTM32N vs UTM33N) |
| **Centroid Use** | Calculates but not used for ranking | **Wasted computation** |

### 1.5 CRS Registry - Critical Issues

| Feature | Current State | Critique |
| --- | --- | --- |
| **Tier 1 Coverage** | ~50 CRS | **Missing** 95% of US State Plane zones |
| **Bounds Check** | Uses static bounds | **Some bounds overlap** (UTM zones share edges) |
| **Lazy Loading** | Planned but not implemented | **No fallback** for unknown EPSG codes |
| **ESRI WKT** | Not supported | **Cannot match** ESRI-style WKT to EPSG |

---

## Part 2: Test Cases with Real Files

### 2.1 Downloaded Test Files

| File | CRS | PRJ Content | Expected Result |
| --- | --- | --- | --- |
| `ne_110m_admin_0_countries.zip` | WGS84 | ESRI WKT (no AUTHORITY) | Should detect EPSG:4326 |
| `OSGB_Grid_100km.shp` | BNG | ESRI WKT (no AUTHORITY) | Should detect EPSG:27700 |
| `OSGB_Grid_100km.geojson` | CRS84 | Legacy CRS property | Should recognize CRS84 ≠ EPSG:4326 |

### 2.2 Edge Cases to Test

```typescript
// Test 1: ESRI WKT without AUTHORITY
const esriWkt = 'GEOGCS["GCS_WGS_1984",DATUM["D_WGS_1984",SPHEROID["WGS_1984",6378137.0,298.257223563]],PRIMEM["Greenwich",0.0],UNIT["Degree",0.017453292519943295]]'
// Expected: Detect as EPSG:4326

// Test 2: British National Grid ESRI WKT
const bngWkt = 'PROJCS["OSGB_1936_British_National_Grid",...]'
// Expected: Detect as EPSG:27700

// Test 3: CRS84 (NOT EPSG:4326)
const crs84 = { "crs": { "type": "name", "properties": { "name": "urn:ogc:def:crs:OGC:1.3:CRS84" } } }
// Expected: Recognize as CRS84 with lon/lat axis order warning

// Test 4: Shapefile without .prj (UTM coordinates)
// Coords: [500000, 5400000] (typical UTM)
// Expected: Rank UTM zones, highlight uncertainty

// Test 5: Swapped axis coordinates
// Coords appear as [[51.5, -0.12]] (lat first, lon second)
// Expected: Detect axis swap, suggest correction

// Test 6: State Plane coordinates (feet)
// Coords: [2000000, 500000] (California zone)
// Expected: Detect as feet, rank State Plane zones

// Test 7: Antarctic data (EPSG:3031)
// Coords: Large negative Y values
// Expected: Detect polar projection

// Test 8: Mixed-precision coordinates
// Some coords: [51.5, -0.12], others: [51.500000, -0.120000]
// Expected: Handle without issues
```

### 2.3 Tests That Will Currently FAIL

Based on analysis, these will fail with current implementation:

1. **Natural Earth .prj** - No AUTHORITY tag → returns null EPSG
2. **OSGB .prj** - No AUTHORITY tag → returns null EPSG
3. **CRS84 GeoJSON** - Parsed as unknown URN
4. **State Plane (feet)** - Only 3 zones in registry
5. **Southern UTM zones** - Pattern only matches "N" zones
6. **Antimeridian data** - Longitude > 180 breaks degree detection

---

## Part 3: Research - Improvement Approaches

### 3.1 ESRI WKT to EPSG Mapping

**Option A: Full WKT Parser + Database Lookup**
- Pros: Most accurate, handles all cases
- Cons: Complex, needs large database (~10MB)
- Implementation: Parse WKT, hash key params, lookup in DB

**Option B: Extended Pattern Matching**
- Pros: Simple, lightweight, fast
- Cons: Won't catch all variants
- Implementation: Add patterns for common ESRI WKT variations

**Option C: Proj4 Definition Matching**
- Pros: proj4js already used, can compare definitions
- Cons: Requires converting WKT to proj4 first
- Implementation: Use proj4 to parse WKT, compare with registry

**Recommendation: Option B (Extended Pattern Matching) + Option C fallback**

### 3.2 CRS84 vs EPSG:4326 Handling

**Option A: Treat as Identical**
- Pros: Simple, most software does this
- Cons: Technically incorrect, causes issues at poles

**Option B: Distinguish with Warning**
- Pros: Accurate, educates users
- Cons: May confuse beginners

**Option C: Auto-detect Axis Order**
- Pros: Handles real-world messiness
- Cons: Can make wrong assumptions

**Recommendation: Option B - Distinguish with clear explanation**

### 3.3 Expanding CRS Registry

**Option A: Bundle All ~4000 EPSG Codes**
- Pros: Complete coverage
- Cons: ~2MB bundle size, slow initial load
- Implementation: Single large JSON file

**Option B: Lazy Load by Region**
- Pros: Balanced coverage and size
- Cons: Requires network for unknown codes
- Implementation: Tier 1 (~100), Tier 2 (regional packs)

**Option C: Runtime Fetch from epsg.io**
- Pros: Always current, no bundle bloat
- Cons: Requires network, slower
- Implementation: Fetch on demand, cache results

**Recommendation: Option B - Expand Tier 1 to ~200, add regional lazy loading**

### 3.4 Better Coordinate Analysis

**Option A: Machine Learning Model**
- Pros: Can learn complex patterns
- Cons: Overkill, hard to explain decisions
- Implementation: Train on labeled coordinate datasets

**Option B: Rule-Based Enhancement**
- Pros: Transparent, predictable, explainable
- Cons: Manual rule creation
- Implementation: Add region hints, centroid matching

**Option C: Transformation Testing**
- Pros: Validates guesses by testing transforms
- Cons: Slow for many candidates
- Implementation: Transform sample coords, check if result is valid

**Recommendation: Option B + Option C for top candidates**

---

## Part 4: Implementation Plan (TDD Approach)

### Phase 1: Fix Critical WKT Parsing Issues (High Priority)

**Week 1: ESRI WKT Pattern Matching**

```typescript
// 1. Write failing tests first
describe('ESRI WKT Detection', () => {
  it('detects WGS84 from ESRI WKT without AUTHORITY', () => {
    const wkt = 'GEOGCS["GCS_WGS_1984",DATUM["D_WGS_1984",...]'
    expect(parseWktToEpsg(wkt)).toBe(4326)
  })

  it('detects British National Grid from ESRI WKT', () => {
    const wkt = 'PROJCS["OSGB_1936_British_National_Grid",...]'
    expect(parseWktToEpsg(wkt)).toBe(27700)
  })

  it('detects UTM zones from ESRI WKT', () => {
    const wkt = 'PROJCS["WGS_84_UTM_zone_32N",...]'
    expect(parseWktToEpsg(wkt)).toBe(32632)
  })
})
```

**Implementation Tasks:**
1. Create `src/services/detection/wktParser.ts`
2. Add ESRI datum mapping (D_WGS_1984 → WGS84)
3. Add ESRI projection mapping (Transverse_Mercator + params → UTM)
4. Add comprehensive CRS fingerprinting

### Phase 2: Expand CRS Registry (Medium Priority)

**Add 150+ More CRS:**
- All UTM zones (North + South)
- All US State Plane zones (NAD83)
- European national grids
- Australian MGA zones

**Lazy Loading Infrastructure:**
```typescript
// 1. Write test for lazy loading
it('loads regional CRS pack on demand', async () => {
  expect(registry.has(2227)).toBe(false) // CA State Plane
  await registry.loadRegion('usa-state-plane')
  expect(registry.has(2227)).toBe(true)
})
```

### Phase 3: Improve Coordinate Analysis (Medium Priority)

**Tasks:**
1. Add centroid-to-region matching
2. Implement transformation validation for top candidates
3. Add axis order detection for all CRS types
4. Handle antimeridian-crossing data

```typescript
// Test for axis order detection
it('detects lon/lat vs lat/lon axis order', () => {
  // These coords look like [lat, lon]
  const coords = [[51.5, -0.12], [48.85, 2.35]]
  const result = analyzeCoordinates(coords)
  expect(result.likelyAxisOrder).toBe('lat,lon')
  expect(result.suggestedSwap).toBe(true)
})
```

### Phase 4: CRS84/EPSG:4326 Distinction (Low Priority)

```typescript
// Test for CRS84 recognition
it('recognizes CRS84 as distinct from EPSG:4326', () => {
  const crs = parseCrsProperty({
    type: 'name',
    properties: { name: 'urn:ogc:def:crs:OGC:1.3:CRS84' }
  })
  expect(crs.code).toBe('CRS84')
  expect(crs.axisOrder).toBe('lon,lat')
  expect(crs.equivalentEpsg).toBe(4326)
  expect(crs.warning).toContain('axis order')
})
```

---

## Part 5: Test Matrix

| Test ID | Input | Current Result | Expected Result | Priority |
| --- | --- | --- | --- | --- |
| T1 | NE .prj (ESRI WKT) | null | 4326 | **HIGH** |
| T2 | OSGB .prj (ESRI WKT) | null | 27700 | **HIGH** |
| T3 | CRS84 GeoJSON | UNKNOWN | CRS84 + warning | MEDIUM |
| T4 | UTM South zone | null | 327XX | MEDIUM |
| T5 | State Plane (feet) | GUESSED (wrong) | GUESSED (correct) | MEDIUM |
| T6 | Axis swapped coords | May detect | Always detect | LOW |
| T7 | Antimeridian data | UNKNOWN | WGS84 + warning | LOW |
| T8 | User-defined GeoTIFF | UNKNOWN | Parse citation | LOW |

---

## Part 6: Success Metrics

After implementation, the system should:

1. **ESRI WKT Detection Rate:** 95%+ (currently ~10%)
2. **Top-5 Accuracy:** 90%+ for common CRS
3. **False Positive Rate:** < 5%
4. **Bundle Size:** < 500KB (currently ~200KB)
5. **Detection Time:** < 500ms for typical files

---

## Part 7: Risk Assessment

| Risk | Impact | Mitigation |
| --- | --- | --- |
| WKT patterns miss edge cases | Medium | Fallback to coordinate analysis |
| Lazy loading network failures | Low | Cache + offline Tier 1 |
| False confidence in wrong CRS | High | Always show alternatives |
| Breaking changes to existing behavior | Medium | Extensive test coverage |

---

## Appendix: WKT Pattern Database

Common ESRI WKT patterns to match:

```
GCS_WGS_1984 → 4326
GCS_North_American_1983 → 4269
GCS_ETRS_1989 → 4258
GCS_GDA_1994 → 4283
GCS_OSGB_1936 → 4277

OSGB_1936_British_National_Grid → 27700
NAD_1983_StatePlane_California_* → 2225-2229
WGS_84_UTM_zone_*N → 32601-32660
WGS_84_UTM_zone_*S → 32701-32760
Lambert_Conformal_Conic (France) → 2154
RD_New (Netherlands) → 28992
```
