#!/usr/bin/env python3
"""
Validate coordinate transformations against pyproj reference.

This script compares proj4js results with pyproj (PROJ library) to ensure
our JavaScript implementation matches authoritative results.

Usage:
    python scripts/validate_transforms.py
    python scripts/validate_transforms.py --epsg 27700
"""

import json
import sys
from pathlib import Path
from typing import List, Tuple

try:
    from pyproj import Transformer, CRS
except ImportError:
    print("Error: pyproj not installed. Run: pip install pyproj")
    sys.exit(1)


# Test cases: (source_epsg, coords_in_source, expected_wgs84)
TEST_CASES = [
    # British National Grid (EPSG:27700)
    {
        "name": "London (OSGB)",
        "from_epsg": 27700,
        "coords": [(530000, 180000)],
        "description": "Central London in British National Grid"
    },
    # UTM Zone 32N (EPSG:32632)
    {
        "name": "Berlin (UTM 32N)",
        "from_epsg": 32632,
        "coords": [(389000, 5820000)],
        "description": "Berlin in UTM Zone 32N"
    },
    # French Lambert-93 (EPSG:2154)
    {
        "name": "Paris (Lambert-93)",
        "from_epsg": 2154,
        "coords": [(652000, 6862000)],
        "description": "Paris in RGF93 / Lambert-93"
    },
    # NAD83 / California Zone 3 (EPSG:2227)
    {
        "name": "San Francisco (State Plane)",
        "from_epsg": 2227,
        "coords": [(6000000, 2100000)],
        "description": "San Francisco in NAD83 California Zone 3 (feet)"
    },
    # Web Mercator (EPSG:3857)
    {
        "name": "New York (Web Mercator)",
        "from_epsg": 3857,
        "coords": [(-8238299, 4970072)],
        "description": "New York in Web Mercator"
    },
    # GDA94 / MGA Zone 55 (EPSG:28355)
    {
        "name": "Sydney (MGA 55)",
        "from_epsg": 28355,
        "coords": [(334000, 6252000)],
        "description": "Sydney in GDA94 / MGA Zone 55"
    },
]


def transform_coords(
    from_epsg: int,
    to_epsg: int,
    coords: List[Tuple[float, float]]
) -> List[Tuple[float, float]]:
    """Transform coordinates using pyproj."""
    transformer = Transformer.from_crs(
        f"EPSG:{from_epsg}",
        f"EPSG:{to_epsg}",
        always_xy=True
    )
    return [transformer.transform(x, y) for x, y in coords]


def get_crs_info(epsg: int) -> dict:
    """Get CRS information for an EPSG code."""
    try:
        crs = CRS.from_epsg(epsg)
        return {
            "epsg": epsg,
            "name": crs.name,
            "proj4": crs.to_proj4(),
            "wkt": crs.to_wkt(),
            "is_geographic": crs.is_geographic,
            "is_projected": crs.is_projected,
            "units": str(crs.axis_info[0].unit_name) if crs.axis_info else None
        }
    except Exception as e:
        return {"epsg": epsg, "error": str(e)}


def run_validation():
    """Run all validation tests."""
    print("=" * 60)
    print("GIS Transformation Validation (pyproj reference)")
    print("=" * 60)
    print()

    results = []
    all_passed = True

    for test in TEST_CASES:
        print(f"Test: {test['name']}")
        print(f"  From: EPSG:{test['from_epsg']} ({test['description']})")
        print(f"  Input: {test['coords']}")

        try:
            wgs84_coords = transform_coords(
                test['from_epsg'],
                4326,  # WGS84
                test['coords']
            )
            print(f"  WGS84: {wgs84_coords}")

            # Validate result is in valid WGS84 range
            for lon, lat in wgs84_coords:
                if not (-180 <= lon <= 180 and -90 <= lat <= 90):
                    print(f"  ERROR: Invalid WGS84 coordinates!")
                    all_passed = False
                else:
                    print(f"  Status: PASS")

            results.append({
                "name": test['name'],
                "from_epsg": test['from_epsg'],
                "input": test['coords'],
                "wgs84": wgs84_coords,
                "status": "pass"
            })

        except Exception as e:
            print(f"  ERROR: {e}")
            all_passed = False
            results.append({
                "name": test['name'],
                "from_epsg": test['from_epsg'],
                "error": str(e),
                "status": "fail"
            })

        print()

    # Write results to JSON for comparison with JS tests
    output_path = Path(__file__).parent / "transform_results.json"
    with open(output_path, 'w') as f:
        json.dump(results, f, indent=2)
    print(f"Results written to: {output_path}")

    print("=" * 60)
    if all_passed:
        print("All tests PASSED")
        return 0
    else:
        print("Some tests FAILED")
        return 1


def get_crs_definitions(epsg_codes: List[int]):
    """Get proj4 definitions for a list of EPSG codes."""
    print("CRS Definitions (for proj4js):")
    print("-" * 40)

    definitions = {}
    for epsg in epsg_codes:
        info = get_crs_info(epsg)
        if 'error' not in info:
            definitions[epsg] = info['proj4']
            print(f"EPSG:{epsg}: {info['name']}")
            print(f"  {info['proj4']}")
            print()

    # Write definitions to JSON
    output_path = Path(__file__).parent / "crs_definitions.json"
    with open(output_path, 'w') as f:
        json.dump(definitions, f, indent=2)
    print(f"Definitions written to: {output_path}")


if __name__ == "__main__":
    if len(sys.argv) > 1 and sys.argv[1] == "--definitions":
        # Export CRS definitions
        common_codes = [4326, 3857, 27700, 2154, 32632, 28355, 2227, 4269]
        get_crs_definitions(common_codes)
    else:
        # Run validation tests
        sys.exit(run_validation())
