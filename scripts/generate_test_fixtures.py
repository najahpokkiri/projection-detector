#!/usr/bin/env python3
"""
Generate test fixture files for GIS parsing tests.

Creates sample Shapefiles, GeoJSON, and GeoTIFF files for testing.

Usage:
    python scripts/generate_test_fixtures.py
"""

import json
import zipfile
from pathlib import Path
from io import BytesIO

try:
    import shapely.geometry as geom
    import fiona
    from fiona.crs import CRS
except ImportError:
    print("Error: Required packages not installed.")
    print("Run: pip install shapely fiona")
    exit(1)


FIXTURES_DIR = Path(__file__).parent.parent / "src" / "__tests__" / "fixtures"


def create_geojson_fixtures():
    """Create GeoJSON test fixtures."""
    FIXTURES_DIR.mkdir(parents=True, exist_ok=True)

    # Valid WGS84 GeoJSON (RFC 7946 compliant)
    wgs84_geojson = {
        "type": "FeatureCollection",
        "features": [
            {
                "type": "Feature",
                "geometry": {
                    "type": "Point",
                    "coordinates": [-0.1276, 51.5074]  # London
                },
                "properties": {"name": "London"}
            },
            {
                "type": "Feature",
                "geometry": {
                    "type": "Point",
                    "coordinates": [-73.9857, 40.7484]  # NYC
                },
                "properties": {"name": "New York"}
            }
        ]
    }

    with open(FIXTURES_DIR / "wgs84_points.geojson", 'w') as f:
        json.dump(wgs84_geojson, f, indent=2)
    print(f"Created: wgs84_points.geojson")

    # GeoJSON with projected coordinates (looks like meters)
    projected_geojson = {
        "type": "FeatureCollection",
        "features": [
            {
                "type": "Feature",
                "geometry": {
                    "type": "Point",
                    "coordinates": [530000, 180000]  # London in OSGB
                },
                "properties": {"name": "London (OSGB)"}
            },
            {
                "type": "Feature",
                "geometry": {
                    "type": "Polygon",
                    "coordinates": [[
                        [530000, 180000],
                        [531000, 180000],
                        [531000, 181000],
                        [530000, 181000],
                        [530000, 180000]
                    ]]
                },
                "properties": {"name": "London area (OSGB)"}
            }
        ]
    }

    with open(FIXTURES_DIR / "projected_osgb.geojson", 'w') as f:
        json.dump(projected_geojson, f, indent=2)
    print(f"Created: projected_osgb.geojson")

    # GeoJSON with swapped axes (lat/lon instead of lon/lat)
    swapped_geojson = {
        "type": "FeatureCollection",
        "features": [
            {
                "type": "Feature",
                "geometry": {
                    "type": "Point",
                    "coordinates": [51.5074, -0.1276]  # Swapped!
                },
                "properties": {"name": "London (swapped axes)"}
            }
        ]
    }

    with open(FIXTURES_DIR / "swapped_axes.geojson", 'w') as f:
        json.dump(swapped_geojson, f, indent=2)
    print(f"Created: swapped_axes.geojson")


def create_prj_file_content(epsg: int) -> str:
    """Get WKT for common EPSG codes."""
    # Common WKT definitions
    wkt_defs = {
        4326: 'GEOGCS["WGS 84",DATUM["WGS_1984",SPHEROID["WGS 84",6378137,298.257223563]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433]]',
        27700: 'PROJCS["OSGB 1936 / British National Grid",GEOGCS["OSGB 1936",DATUM["OSGB_1936",SPHEROID["Airy 1830",6377563.396,299.3249646]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433]],PROJECTION["Transverse_Mercator"],PARAMETER["latitude_of_origin",49],PARAMETER["central_meridian",-2],PARAMETER["scale_factor",0.9996012717],PARAMETER["false_easting",400000],PARAMETER["false_northing",-100000],UNIT["metre",1]]',
        32632: 'PROJCS["WGS 84 / UTM zone 32N",GEOGCS["WGS 84",DATUM["WGS_1984",SPHEROID["WGS 84",6378137,298.257223563]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433]],PROJECTION["Transverse_Mercator"],PARAMETER["latitude_of_origin",0],PARAMETER["central_meridian",9],PARAMETER["scale_factor",0.9996],PARAMETER["false_easting",500000],PARAMETER["false_northing",0],UNIT["metre",1]]'
    }
    return wkt_defs.get(epsg, wkt_defs[4326])


def create_minimal_shapefile_zip(name: str, include_prj: bool, epsg: int = 4326) -> bytes:
    """Create a minimal valid Shapefile ZIP for testing."""
    # Create minimal .shp, .shx, .dbf content
    # This is a simplified version - for real files use fiona

    buffer = BytesIO()
    with zipfile.ZipFile(buffer, 'w', zipfile.ZIP_DEFLATED) as zf:
        # Minimal shapefile components (placeholder - use fiona for real ones)
        zf.writestr(f"{name}.shp", b"")  # Would need actual shapefile bytes
        zf.writestr(f"{name}.shx", b"")
        zf.writestr(f"{name}.dbf", b"")

        if include_prj:
            zf.writestr(f"{name}.prj", create_prj_file_content(epsg))

    return buffer.getvalue()


def main():
    print("Generating test fixtures...")
    print(f"Output directory: {FIXTURES_DIR}")
    print()

    create_geojson_fixtures()

    print()
    print("Done! Fixtures created in:", FIXTURES_DIR)
    print()
    print("Note: For Shapefile fixtures, use QGIS or ogr2ogr to create")
    print("proper binary files. The GeoJSON fixtures are ready to use.")


if __name__ == "__main__":
    main()
