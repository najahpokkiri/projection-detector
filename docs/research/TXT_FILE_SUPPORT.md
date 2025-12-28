# Research: TXT File Support for Coordinate Data

**Date:** 2025-12-28
**Status:** Research Complete
**Priority:** Medium

## Problem Statement

Users may have coordinate data in plain text (.txt) files that they want to analyze for CRS detection, then export to standard formats (CSV, GeoJSON).

## Current State

The application supports:
- CSV with header row containing lat/lon, x/y, or easting/northing columns
- GeoJSON
- Shapefile (ZIP)
- GeoTIFF

## TXT File Formats in the Wild

### Common Formats

1. **Space-delimited (most common)**
   ```
   51.5074 -0.1278
   48.8566 2.3522
   40.7128 -74.0060
   ```

2. **Tab-delimited**
   ```
   51.5074	-0.1278
   48.8566	2.3522
   ```

3. **With headers**
   ```
   lat lon
   51.5074 -0.1278
   48.8566 2.3522
   ```

4. **Projected coordinates**
   ```
   530048 181583
   532000 182500
   ```

5. **DMS format (complex)**
   ```
   51°30'26"N 0°7'39"W
   48°51'24"N 2°21'7"E
   ```

6. **Mixed with attributes**
   ```
   London 51.5074 -0.1278
   Paris 48.8566 2.3522
   ```

## Implementation Approach

### Parser Design

Create `txtParser.ts` that:

1. **Auto-detect delimiter**
   - Check first line for: tab, comma, semicolon, pipe, space
   - Use most frequent delimiter
   - Fall back to whitespace splitting

2. **Detect coordinate columns**
   - If first row has recognizable headers (lat/lon/x/y), use them
   - Otherwise, scan for columns with numeric values in coordinate range
   - Check pairs of columns for valid coordinate patterns

3. **Coordinate order detection**
   - If values in col 1 are [-90, 90] and col 2 are [-180, 180]: lat, lon
   - If values in col 1 are [-180, 180] and col 2 are [-90, 90]: lon, lat
   - For projected: use existing CRS detection logic

4. **Parse and validate**
   - Skip non-numeric lines (headers, comments)
   - Validate coordinates are in valid range
   - Build GeoJSON features

### Reuse Existing Logic

- `determineCRS()` from csvParser.ts for CRS detection
- `generateCandidates()` for projected coordinate scoring
- `calculateBbox()` for bounding box

### Export Options

After detection, allow export to:

1. **CSV Export**
   ```typescript
   function exportToCSV(result: ParseResult): string {
     const features = result.features.features
     const headers = ['latitude', 'longitude', ...propertyKeys]
     const rows = features.map(f => {
       const [lon, lat] = f.geometry.coordinates
       return [lat, lon, ...propertyValues].join(',')
     })
     return [headers.join(','), ...rows].join('\n')
   }
   ```

2. **GeoJSON Export**
   ```typescript
   function exportToGeoJSON(result: ParseResult): string {
     return JSON.stringify(result.features, null, 2)
   }
   ```

## UI Considerations

1. **File picker**: Add `.txt` to accepted extensions
2. **Results panel**: Add "Export" dropdown with CSV/GeoJSON options
3. **Download**: Use browser's download API to save exported file

## Edge Cases

1. **No coordinates found** - Show error with helpful message
2. **Mixed formats** - Try multiple parsers, use first success
3. **Very large files** - Apply same lightweight mode as other formats
4. **DMS format** - Phase 2 feature, add DMS-to-decimal converter

## Estimated Effort

| Task | Effort |
|------|--------|
| txtParser.ts with tests | Medium |
| Export functionality | Small |
| UI updates | Small |
| DMS support (optional) | Medium |

## Recommended Approach

### Phase 1 (MVP)
- Support simple space/tab/comma-delimited TXT files
- Require lat/lon column headers or auto-detect from position
- Add export to CSV and GeoJSON
- Update file picker to accept .txt

### Phase 2 (Enhancement)
- DMS format support
- More flexible column detection
- Batch export for multiple files

## Test Cases

```typescript
describe('TXT Parser', () => {
  it('parses space-delimited coordinates', async () => {
    const txt = '51.5074 -0.1278\n48.8566 2.3522'
    const result = await parseTXT(txt)
    expect(result.features.features).toHaveLength(2)
  })

  it('detects lat/lon from headers', async () => {
    const txt = 'lat lon\n51.5074 -0.1278'
    const result = await parseTXT(txt)
    expect(result.crs.epsg).toBe(4326)
  })

  it('handles tab-delimited files', async () => {
    const txt = '51.5074\t-0.1278\n48.8566\t2.3522'
    const result = await parseTXT(txt)
    expect(result.features.features).toHaveLength(2)
  })

  it('exports to CSV', () => {
    const csv = exportToCSV(result)
    expect(csv).toContain('latitude,longitude')
  })

  it('exports to GeoJSON', () => {
    const geojson = exportToGeoJSON(result)
    expect(JSON.parse(geojson).type).toBe('FeatureCollection')
  })
})
```

## Decision

Ready for implementation when prioritized. The CSV parser provides a solid foundation - TXT parser can reuse most of the CRS detection logic.

## Files to Create/Modify

1. **Create:** `src/services/parsers/txtParser.ts`
2. **Create:** `src/services/parsers/txtParser.test.ts`
3. **Create:** `src/services/exporters/index.ts`
4. **Modify:** `src/services/fileProcessor.ts` - add TXT routing
5. **Modify:** `src/components/features/FileDropzone.tsx` - add .txt to accepted
6. **Modify:** `src/App.tsx` - add export UI
