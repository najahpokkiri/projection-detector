# ADR-004: CRS Database Strategy

**Status:** Accepted
**Date:** 2024-12-27
**Decision Makers:** Chief Architect

## Context

The tool needs to identify coordinate reference systems (CRS) from GIS files. When CRS is missing, we rank candidates by testing transformations. This requires a database of CRS definitions (EPSG codes + proj4 strings).

Key trade-off:
- **Small curated list:** Fast load, low false positives, but may miss obscure projections
- **Full EPSG database:** Comprehensive, but ~500 KB gzipped and more false positives

## Research Findings

- EPSG database contains ~6,500-7,000 CRS entries
- Many are deprecated, regional variants, or highly specialized
- Top ~100 codes cover 80-90% of real-world use cases
- Common "missing" projections: UK OSGB (27700), French Lambert (2154), German Gauss-Kruger
- proj4js-definitions package: ~500 KB gzipped for full database

## Options Considered

| Option | Bundle Size | Coverage | False Positive Risk | Maintenance |
|--------|-------------|----------|---------------------|-------------|
| Full database bundled | ~500 KB | 100% | High | Low |
| **Tiered lazy loading** | ~15 KB initial | 80-100% | Low | Medium |
| Curated only | ~15 KB | 80% | Low | High |
| Remote API only | 0 KB | 100% | Low | Depends on API |

## Decision

**We will use a tiered loading strategy:**

1. **Tier 1 (Bundled):** ~100 essential codes, always available
2. **Tier 2 (Lazy):** Regional packs loaded on demand
3. **Tier 3 (Remote):** Single code fetch from epsg.io API
4. **Tier 4 (Optional):** Full database download for power users

## Rationale

1. **Fast Initial Load:** 15 KB vs 500 KB significantly impacts First Contentful Paint
2. **Progressive Enhancement:** Most users never need obscure projections
3. **Offline Capable:** Tier 1 works fully offline; Tier 2+ cached in IndexedDB
4. **Reduced False Positives:** Smaller candidate pool = more meaningful rankings
5. **Fallback Path:** Remote API ensures we never completely fail

## Tier Structure

### Tier 1: Core (~100 codes, ~15 KB gzipped)

**Universal Geographic:**
```
4326  - WGS 84 (GPS standard)
4269  - NAD83 (North America)
4267  - NAD27 (legacy North America)
4258  - ETRS89 (Europe)
3857  - Web Mercator
```

**UTM Zones (most populous):**
```
32610-32619 - UTM 10N-19N (Continental USA)
32630-32637 - UTM 30N-37N (Europe, Middle East)
32754-32756 - UTM 54S-56S (Australia)
```

**Common National Grids:**
```
27700 - British National Grid (UK)
2154  - RGF93 Lambert-93 (France)
28992 - Amersfoort RD New (Netherlands)
25832 - ETRS89 UTM 32N (Germany, Scandinavia)
2193  - NZGD2000 (New Zealand)
28354-28356 - GDA94 MGA zones (Australia)
```

### Tier 2: Regional Packs (~30 KB each)

| Pack | Codes | Trigger |
|------|-------|---------|
| `europe.json` | ~200 | Bbox in European bounds |
| `north-america.json` | ~150 | Bbox in NA bounds |
| `oceania.json` | ~50 | Bbox in AU/NZ bounds |
| `state-plane.json` | ~300 | US State Plane zones |

### Tier 3: Remote Fetch

```typescript
// Fetch single code from epsg.io
const response = await fetch(`https://epsg.io/${code}.proj4`)
const proj4String = await response.text()
```

### Tier 4: Full Database

Optional "Download all definitions" button for power users. Stored in IndexedDB (~500 KB).

## Consequences

### Positive

- Fast initial load (15 KB vs 500 KB)
- Reduced false positives in ranking
- Works offline with Tier 1
- Progressive enhancement for edge cases

### Negative

- More complex loading logic
- Regional packs may not cover all cases
- Requires IndexedDB for caching

## Implementation

### Directory Structure

```
src/
  crs/
    definitions/
      tier1-core.ts          # Always bundled
    regions/
      europe.json            # Lazy loaded
      north-america.json
      oceania.json
      state-plane-us.json
    CRSRegistry.ts           # Central registry
    CRSLoader.ts             # Lazy loading logic
    types.ts                 # CRS type definitions
```

### CRS Registry

```typescript
// src/crs/CRSRegistry.ts
import proj4 from 'proj4'
import { tier1Definitions } from './definitions/tier1-core'

class CRSRegistry {
  private loaded = new Map<number, string>()
  private db: IDBDatabase | null = null

  constructor() {
    // Load Tier 1 immediately
    this.registerBatch(tier1Definitions)
  }

  private registerBatch(definitions: Record<number, string>) {
    for (const [code, def] of Object.entries(definitions)) {
      const epsg = parseInt(code)
      this.loaded.set(epsg, def)
      proj4.defs(`EPSG:${epsg}`, def)
    }
  }

  has(epsgCode: number): boolean {
    return this.loaded.has(epsgCode)
  }

  get(epsgCode: number): string | undefined {
    return this.loaded.get(epsgCode)
  }

  getAllCodes(): number[] {
    return Array.from(this.loaded.keys())
  }

  async loadRegion(region: 'europe' | 'north-america' | 'oceania' | 'state-plane'): Promise<void> {
    // Check IndexedDB cache first
    const cached = await this.getFromCache(region)
    if (cached) {
      this.registerBatch(cached)
      return
    }

    // Fetch and cache
    const response = await fetch(`/crs/regions/${region}.json`)
    const definitions = await response.json()
    await this.saveToCache(region, definitions)
    this.registerBatch(definitions)
  }

  async loadByCode(epsgCode: number): Promise<boolean> {
    if (this.has(epsgCode)) return true

    try {
      const response = await fetch(`https://epsg.io/${epsgCode}.proj4`)
      if (!response.ok) return false

      const proj4String = await response.text()
      if (!proj4String || proj4String.includes('error')) return false

      this.loaded.set(epsgCode, proj4String)
      proj4.defs(`EPSG:${epsgCode}`, proj4String)

      // Cache for offline use
      await this.cacheSingleCode(epsgCode, proj4String)
      return true
    } catch {
      return false
    }
  }

  private async getFromCache(key: string): Promise<Record<number, string> | null> {
    // IndexedDB implementation
    if (!this.db) await this.initDB()
    // ... fetch from cache
    return null
  }

  private async saveToCache(key: string, data: Record<number, string>): Promise<void> {
    // IndexedDB implementation
  }

  private async cacheSingleCode(code: number, def: string): Promise<void> {
    // Add to single-codes cache in IndexedDB
  }

  private async initDB(): Promise<void> {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open('crs-cache', 1)
      request.onerror = () => reject(request.error)
      request.onsuccess = () => {
        this.db = request.result
        resolve()
      }
      request.onupgradeneeded = (event) => {
        const db = (event.target as IDBOpenDBRequest).result
        db.createObjectStore('regions', { keyPath: 'name' })
        db.createObjectStore('codes', { keyPath: 'code' })
      }
    })
  }
}

export const crsRegistry = new CRSRegistry()
```

### Auto-Load by Region Detection

```typescript
// src/crs/CRSLoader.ts
import { crsRegistry } from './CRSRegistry'

interface BBox {
  minX: number
  minY: number
  maxX: number
  maxY: number
}

export async function loadRelevantRegions(bbox: BBox): Promise<void> {
  const regions: string[] = []

  // Detect relevant regions from bbox
  if (isInEurope(bbox)) regions.push('europe')
  if (isInNorthAmerica(bbox)) regions.push('north-america')
  if (isInOceania(bbox)) regions.push('oceania')

  await Promise.all(regions.map(r => crsRegistry.loadRegion(r as any)))
}

function isInEurope(bbox: BBox): boolean {
  // Rough European bounds
  return bbox.minX > -30 && bbox.maxX < 60 &&
         bbox.minY > 30 && bbox.maxY < 75
}

function isInNorthAmerica(bbox: BBox): boolean {
  return bbox.minX > -170 && bbox.maxX < -50 &&
         bbox.minY > 15 && bbox.maxY < 85
}

function isInOceania(bbox: BBox): boolean {
  return bbox.minX > 110 && bbox.maxX < 180 &&
         bbox.minY > -50 && bbox.maxY < 0
}
```

### Tier 1 Definition Format

```typescript
// src/crs/definitions/tier1-core.ts
export const tier1Definitions: Record<number, string> = {
  4326: '+proj=longlat +datum=WGS84 +no_defs +type=crs',
  4269: '+proj=longlat +datum=NAD83 +no_defs +type=crs',
  3857: '+proj=merc +a=6378137 +b=6378137 +lat_ts=0 +lon_0=0 +x_0=0 +y_0=0 +k=1 +units=m +no_defs +type=crs',
  27700: '+proj=tmerc +lat_0=49 +lon_0=-2 +k=0.9996012717 +x_0=400000 +y_0=-100000 +ellps=airy +units=m +no_defs +type=crs',
  2154: '+proj=lcc +lat_0=46.5 +lon_0=3 +lat_1=49 +lat_2=44 +x_0=700000 +y_0=6600000 +ellps=GRS80 +units=m +no_defs +type=crs',
  // ... ~95 more codes
}
```

## Related ADRs

- ADR-001: Build Tooling
- ADR-005: LLM Integration (may suggest missing codes)
