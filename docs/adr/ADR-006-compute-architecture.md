# ADR-006: Client-Side Compute Architecture

**Status:** Superseded by ADR-007 for current product architecture; retained as historical local-path rationale
**Date:** 2024-12-27
**Decision Makers:** Chief Architect

## Context

Users upload potentially sensitive GIS files. We need to process these files to detect CRS/projections. Where does this compute happen?

## Decision

**100% client-side compute. Files never leave the user's browser.**

## Architecture

```
┌─────────────────────────────────────────────────────────────────────────┐
│                          USER'S BROWSER                                  │
│  ┌────────────────────────────────────────────────────────────────────┐ │
│  │                         Main Thread                                 │ │
│  │  ┌──────────────┐    ┌──────────────┐    ┌──────────────┐         │ │
│  │  │  React UI    │    │   Results    │    │  Map Preview │         │ │
│  │  │  - Dropzone  │    │   Display    │    │  (Leaflet)   │         │ │
│  │  └──────────────┘    └──────────────┘    └──────────────┘         │ │
│  │         │                    ▲                                      │ │
│  │         │ File               │ Results                              │ │
│  │         ▼                    │                                      │ │
│  │  ┌────────────────────────────────────────────────────────────────┐│ │
│  │  │                     Web Worker Thread                          ││ │
│  │  │  ┌─────────────┐  ┌─────────────┐  ┌─────────────┐            ││ │
│  │  │  │  shpjs      │  │  geotiff.js │  │  proj4js    │            ││ │
│  │  │  │  (Parse ZIP)│  │  (Parse TIF)│  │  (Transform)│            ││ │
│  │  │  └─────────────┘  └─────────────┘  └─────────────┘            ││ │
│  │  │                                                                ││ │
│  │  │  ┌─────────────────────────────────────────────────────────┐  ││ │
│  │  │  │  sql.js (WASM) - For GeoPackage SQLite parsing          │  ││ │
│  │  │  └─────────────────────────────────────────────────────────┘  ││ │
│  │  └────────────────────────────────────────────────────────────────┘│ │
│  └────────────────────────────────────────────────────────────────────┘ │
│                                                                          │
│  Memory: User's RAM | CPU: User's device | Storage: Browser cache        │
└─────────────────────────────────────────────────────────────────────────┘
                                    │
                           Optional │ (AI features only)
                           (metadata only, never geometry)
                                    ▼
                    ┌─────────────────────────────┐
                    │   Cloudflare Worker (Proxy) │
                    │   - Just passes text hints  │
                    │   - Filename: "london.shp"  │
                    │   - Hint: "UK data"         │
                    └─────────────────────────────┘
                                    │
                                    ▼
                    ┌─────────────────────────────┐
                    │      Vertex AI (Gemini)     │
                    │   - Interprets text hints   │
                    │   - Never sees coordinates  │
                    └─────────────────────────────┘
```

## What Runs Where

| Operation | Runs On | Library | Resource Used |
|-----------|---------|---------|---------------|
| File parsing (ZIP) | Browser | shpjs | User's CPU |
| Shapefile decode | Browser | shpjs | User's CPU |
| GeoTIFF metadata | Browser | geotiff.js | User's CPU |
| GeoPackage SQLite | Browser | sql.js (WASM) | User's CPU + RAM |
| Coordinate transform | Browser | proj4js | User's CPU |
| Candidate scoring | Browser | Custom code | User's CPU |
| Map rendering | Browser | Leaflet | User's GPU |
| **File storage** | **Never uploaded** | N/A | User's disk |

## Why Client-Side Only?

### Privacy
- Sensitive GIS data (property boundaries, infrastructure, military, etc.) never leaves device
- No server logs of user files
- GDPR/compliance friendly

### Cost
- No server compute costs
- No storage costs
- No bandwidth costs for large files
- Scales infinitely (each user brings their own compute)

### Performance
- No upload latency (especially for 50-100MB files)
- No server queue
- Instant processing start

### Offline
- Works without internet after initial load (PWA)
- Perfect for field work

## Web Worker Strategy

Heavy operations run in Web Workers to keep UI responsive:

```typescript
// Main thread
const worker = new Worker(new URL('./gis.worker.ts', import.meta.url))
worker.postMessage({ type: 'PARSE', file: arrayBuffer })
worker.onmessage = (e) => setResult(e.data)

// Worker thread (gis.worker.ts)
self.onmessage = async (e) => {
  const { type, file } = e.data

  // This runs on a separate thread
  // UI stays responsive
  const geojson = await shpjs(file)  // CPU-intensive
  const crs = await detectCRS(geojson)

  self.postMessage({ type: 'RESULT', geojson, crs })
}
```

## Memory Considerations

| File Size | Approx. Memory Used | Notes |
|-----------|--------------------| ------|
| 1 MB | ~10 MB | Parsing overhead |
| 10 MB | ~100 MB | Comfortable for most devices |
| 50 MB | ~500 MB | May slow older devices |
| 100 MB | ~1 GB | Warn user, may fail on mobile |

Mitigations:
- Stream large files where possible
- Sample features for analysis (don't load all)
- Clear memory after processing
- Show warnings for very large files

## What About the LLM?

The optional AI features send **only text metadata**, never geometry:

```typescript
// What gets sent to AI (if enabled)
{
  "filename": "london_roads_osgb.shp",
  "user_hint": "data from UK",
  "detected_units": "meters",
  "region_hint": "europe"  // Derived, not actual coords
}

// What NEVER gets sent
{
  "coordinates": [...],  // NEVER
  "geometry": [...],     // NEVER
  "features": [...]      // NEVER
}
```

## Browser Requirements

For full functionality:
- **Web Workers:** All modern browsers
- **WASM:** All modern browsers (for sql.js/GeoPackage)
- **FileReader API:** All modern browsers
- **~1 GB RAM:** For large file handling
- **Modern CPU:** Any device from last 5 years

## Consequences

### Positive
- Maximum privacy
- Zero server costs
- Instant processing
- Works offline
- Unlimited scale

### Negative
- Limited by user's device capability
- Very large files may fail on weak devices
- Can't do server-side preprocessing
- WASM adds ~1MB to initial download

## Related ADRs
- ADR-005: Hosting and Deployment
- ADR-007: LLM Integration (text-only proxy)
