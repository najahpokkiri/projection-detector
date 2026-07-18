# PF-600 native GDAL raster inspection proof

Generated locally at 2026-07-18T18:30:40.071Z. This is local Docker evidence only; it creates no Cloudflare resource and does not expose raster conversion or COG production capability.

## Image and runtime

- Base is digest-pinned: `ghcr.io/osgeo/gdal:ubuntu-small-3.13.1@sha256:836d1646ff9ab30d7db947c7b9690de55f34c2fd7cc5af6086a0854ccb378f59`. Local image: `projectionfinder-gdal-raster:pf600-local`.
- Runtime envelope: UID/GID 65532, read-only root, 16 MiB noexec tmpfs, no network, no capabilities, no-new-privileges, 128 PIDs, 384 MiB and 1 CPU.
- The fixed action vocabulary admits only `/input/source.tif` to the GTiff inspection path. No user argv, path, output name, or GDAL operation is accepted.

## Derived binary cases

The harness derives ephemeral TIFF bytes from the CC0 PF-005 raster metadata descriptors without changing them: continuous RGB/UInt16, categorical palette, palette+nodata+mask indicator, Float32 elevation, no-CRS, malformed/truncated, and a declared-dimension raster bomb. It records normalized facts only: dimensions, band type/color/nodata/mask, transform presence, CRS presence, tiling and compression. It never emits pixels.

## Capability-matrix recommendation

Keep all raster conversion, COG, resampling, reprojection, and lossy rows **gated/unsupported**. Permit only an explicitly bounded `inspect` row after the parent acceptance has attached PG-02, PG-08, and PG-09 evidence. Suggested limits: 256 MiB input, 32,768 per axis, 268,435,456 pixels, 16 bands, 512 MiB declared samples; GTiff only; no outbound network; no pixel/raw output.

## Measurements

```json
{
  "image": {
    "baseDigest": "ghcr.io/osgeo/gdal@sha256:836d1646ff9ab30d7db947c7b9690de55f34c2fd7cc5af6086a0854ccb378f59|383327347",
    "built": "sha256:25935c20df04f48b7c748539020341b125920923a1f569032b90117f7736a6bc|383344114"
  },
  "inspections": {
    "continuous": {
      "dimensions": [
        8,
        8
      ],
      "bands": [
        {
          "type": "UInt16",
          "colorInterpretation": "Red",
          "nodata": null,
          "mask": null
        },
        {
          "type": "UInt16",
          "colorInterpretation": "Green",
          "nodata": null,
          "mask": null
        },
        {
          "type": "UInt16",
          "colorInterpretation": "Blue",
          "nodata": null,
          "mask": null
        }
      ],
      "geotransform": [
        0,
        1,
        0,
        0,
        0,
        -1
      ],
      "hasCrs": true,
      "tiled": null,
      "compression": "NONE"
    },
    "categorical": {
      "dimensions": [
        6,
        6
      ],
      "bands": [
        {
          "type": "Byte",
          "colorInterpretation": "Palette",
          "nodata": 0,
          "mask": null
        }
      ],
      "geotransform": [
        0,
        1,
        0,
        0,
        0,
        -1
      ],
      "hasCrs": true,
      "tiled": null,
      "compression": "NONE"
    },
    "paletteMask": {
      "dimensions": [
        4,
        3
      ],
      "bands": [
        {
          "type": "Byte",
          "colorInterpretation": "Palette",
          "nodata": 255,
          "mask": null
        }
      ],
      "geotransform": [
        0,
        1,
        0,
        0,
        0,
        -1
      ],
      "hasCrs": true,
      "tiled": null,
      "compression": "NONE"
    },
    "alphaMask": {
      "dimensions": [
        4,
        3
      ],
      "bands": [
        {
          "type": "Byte",
          "colorInterpretation": "Red",
          "nodata": null,
          "mask": [
            "PER_DATASET",
            "ALPHA"
          ]
        },
        {
          "type": "Byte",
          "colorInterpretation": "Green",
          "nodata": null,
          "mask": [
            "PER_DATASET",
            "ALPHA"
          ]
        },
        {
          "type": "Byte",
          "colorInterpretation": "Blue",
          "nodata": null,
          "mask": [
            "PER_DATASET",
            "ALPHA"
          ]
        },
        {
          "type": "Byte",
          "colorInterpretation": "Alpha",
          "nodata": null,
          "mask": null
        }
      ],
      "geotransform": [
        0,
        1,
        0,
        0,
        0,
        -1
      ],
      "hasCrs": true,
      "tiled": null,
      "compression": "NONE"
    },
    "elevation": {
      "dimensions": [
        5,
        5
      ],
      "bands": [
        {
          "type": "Float32",
          "colorInterpretation": "Gray",
          "nodata": -9999,
          "mask": null
        }
      ],
      "geotransform": [
        0,
        1,
        0,
        0,
        0,
        -1
      ],
      "hasCrs": true,
      "tiled": null,
      "compression": "NONE"
    },
    "noCrs": {
      "dimensions": [
        2,
        2
      ],
      "bands": [
        {
          "type": "Byte",
          "colorInterpretation": "Gray",
          "nodata": null,
          "mask": null
        }
      ],
      "geotransform": [
        0,
        1,
        0,
        0,
        0,
        -1
      ],
      "hasCrs": false,
      "tiled": null,
      "compression": "NONE"
    }
  },
  "cold": {
    "status": 0,
    "wallMs": 12909.710314000002,
    "maxRss": 19188940.8,
    "outputBytes": 20,
    "files": [
      "benchmark.json",
      "container.cid"
    ]
  },
  "warm": {
    "status": 0,
    "wallMs": 12293.109864999999,
    "maxRss": 20227031.04,
    "outputBytes": 20,
    "files": [
      "benchmark.json",
      "container.cid"
    ]
  }
}
```

Cold/warm values are local cached-image Docker observations, not Cloudflare cold-start or cost evidence.

## Assertions

| Assertion | Result | Evidence |
|---|---|---|
| bomb container admission denied | pass | PF600_DIMENSIONS_DENIED |
| malformed container admission denied | pass | PF600_TIFF_MALFORMED |
| truncated container admission denied | pass | PF600_TIFF_MALFORMED |
| tooManyBands container admission denied | pass | PF600_TIFF_METADATA_DENIED |
| declaredSamples container admission denied | pass | PF600_DECLARED_SAMPLES_DENIED |
| oversize container admission denied | pass | PF600_INPUT_BYTES_DENIED |
| continuous multiband UInt16 | pass | {"dimensions":[8,8],"bands":[{"type":"UInt16","colorInterpretation":"Red","nodata":null,"mask":null},{"type":"UInt16","colorInterpretation":"Green","nodata":null,"mask":null},{"type":"UInt16","colorInterpretation":"Blue","nodata":null,"mask":null}],"geotransform":[0,1,0,0,0,-1],"hasCrs":true,"tiled":null,"compression":"NONE"} |
| categorical palette/nodata | pass | {"dimensions":[6,6],"bands":[{"type":"Byte","colorInterpretation":"Palette","nodata":0,"mask":null}],"geotransform":[0,1,0,0,0,-1],"hasCrs":true,"tiled":null,"compression":"NONE"} |
| alpha mask band | pass | {"dimensions":[4,3],"bands":[{"type":"Byte","colorInterpretation":"Red","nodata":null,"mask":["PER_DATASET","ALPHA"]},{"type":"Byte","colorInterpretation":"Green","nodata":null,"mask":["PER_DATASET","ALPHA"]},{"type":"Byte","colorInterpretation":"Blue","nodata":null,"mask":["PER_DATASET","ALPHA"]},{"type":"Byte","colorInterpretation":"Alpha","nodata":null,"mask":null}],"geotransform":[0,1,0,0,0,-1],"hasCrs":true,"tiled":null,"compression":"NONE"} |
| float elevation/nodata | pass | {"dimensions":[5,5],"bands":[{"type":"Float32","colorInterpretation":"Gray","nodata":-9999,"mask":null}],"geotransform":[0,1,0,0,0,-1],"hasCrs":true,"tiled":null,"compression":"NONE"} |
| no-CRS inspection remains no-CRS | pass | {"dimensions":[2,2],"bands":[{"type":"Byte","colorInterpretation":"Gray","nodata":null,"mask":null}],"geotransform":[0,1,0,0,0,-1],"hasCrs":false,"tiled":null,"compression":"NONE"} |
| deterministic inspection | pass | normalized repeated inspection equality |
| non-root | pass | 65532/65532 |
| read-only/no-network/cap-drop | pass | 65532:65532|true|none|["ALL"]|["no-new-privileges:true"] |
| network denial | pass | fixed external HTTPS probe denied |
| argv allowlist | pass | PF600_ARGV_DENIED |
| GDAL version and GTiff inventory | pass | GDAL 3.13.1 "Iowa City", released 2026/06/01; GTiff -raster- (rw+uvs): GeoTIFF (*.tif, *.tiff) |
| cold/warm benchmark | pass | {"cold":{"status":0,"wallMs":12909.710314000002,"maxRss":19188940.8,"outputBytes":20,"files":["benchmark.json","container.cid"]},"warm":{"status":0,"wallMs":12293.109864999999,"maxRss":20227031.04,"outputBytes":20,"files":["benchmark.json","container.cid"]}} |
| RSS observation | pass | 20227031.04 B |
| SIGTERM target started | pass | 41d4d63456942471f78a725514cbf8a8c06d2288616a92828e4f9de9fe90cce0 |
| cancel/SIGTERM leaves no final artifact | pass | {"status":143,"files":["container.cid"]} |

## Remaining gates

- PG-02, PG-08, and PG-09 evidence is not created by this harness and must be attached before product exposure.
- Driver/version/digest proof does not prove a Cloudflare Container entitlement, regional behavior, or production resource envelope.
