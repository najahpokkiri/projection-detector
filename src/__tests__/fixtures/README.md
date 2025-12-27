# Test Fixtures

This directory contains sample GIS files for testing CRS detection.

## Included Fixtures

### GeoJSON Files

| File | CRS | Expected Detection |
|------|-----|-------------------|
| `wgs84-london.geojson` | EPSG:4326 | FOUND (RFC 7946 default) |
| `osgb-london.geojson` | EPSG:27700 | GUESSED (meter-like coords) |
| `utm32n-berlin.geojson` | EPSG:32632 | GUESSED (meter-like coords) |
| `nad83-california.geojson` | EPSG:2227 | GUESSED (feet-like coords) |
| `swapped-axes.geojson` | EPSG:4326 (swapped) | GUESSED (axis swap detected) |

## Additional Test Data Sources

### Free GIS Data Downloads

1. **Natural Earth** (public domain)
   - https://www.naturalearthdata.com/downloads/
   - Global shapefiles at various scales
   - Good for testing: 1:10m cultural/physical

2. **OpenStreetMap Extracts**
   - https://download.geofabrik.de/
   - Shapefiles by region
   - Good for testing: small country/city extracts

3. **UK Ordnance Survey Open Data**
   - https://osdatahub.os.uk/downloads/open
   - OSGB (EPSG:27700) shapefiles
   - Good for testing: BNG detection

4. **US Census TIGER/Line**
   - https://www.census.gov/geographies/mapping-files/time-series/geo/tiger-line-file.html
   - NAD83 shapefiles
   - Good for testing: US projections

5. **GeoTIFF Samples**
   - https://github.com/rasterio/rasterio/tree/main/tests/data
   - Various CRS GeoTIFFs
   - Good for testing: raster metadata extraction

6. **QGIS Sample Data**
   - https://github.com/qgis/QGIS-Sample-Data
   - Mixed formats, various CRS
   - Good for testing: edge cases

### Creating Test Fixtures

#### Using QGIS
```bash
# Export layer with specific CRS
# Layer → Export → Save Features As...
# Choose format (Shapefile, GeoJSON, GeoPackage)
# Set CRS to desired projection
```

#### Using ogr2ogr
```bash
# Convert between CRS
ogr2ogr -f GeoJSON output.geojson input.shp -s_srs EPSG:4326 -t_srs EPSG:27700

# Create Shapefile without .prj (for testing missing CRS)
ogr2ogr -f "ESRI Shapefile" output.shp input.geojson
rm output.prj
zip output.zip output.shp output.shx output.dbf
```

#### Using Python (pyproj/geopandas)
```python
import geopandas as gpd

# Read and reproject
gdf = gpd.read_file('input.geojson')
gdf_projected = gdf.to_crs('EPSG:27700')
gdf_projected.to_file('output_osgb.geojson', driver='GeoJSON')
```

## Test Matrix

For comprehensive testing, include:

| Format | With CRS | Without CRS | Wrong CRS | Notes |
|--------|----------|-------------|-----------|-------|
| Shapefile (.zip) | with-prj.zip | no-prj.zip | wrong-prj.zip | Most common |
| GeoJSON | wgs84.geojson | projected.geojson | swapped.geojson | RFC 7946 |
| GeoTIFF | with-geokeys.tif | no-geokeys.tif | - | Metadata in tags |
| GeoPackage | valid.gpkg | - | - | Always has CRS |

## Fixture Naming Convention

```
{crs-hint}-{location}.{extension}
```

Examples:
- `wgs84-london.geojson` - WGS84 data of London
- `osgb-london.geojson` - OSGB data of London
- `utm32n-berlin.geojson` - UTM 32N data of Berlin
- `no-prj-london.zip` - Shapefile without .prj
