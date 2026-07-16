# ProjectionFinder PF-005 corpus

This is a synthetic, CC0-1.0, test-only corpus for PG-01/PG-02 and later
fidelity/security gates. Every declared input is listed in `manifest.v1.json`
with a SHA-256, intended invariants, fidelity tier, and accept/deny disposition.
`scripts/fixture-generate.mjs` creates the ignored bounded binary probes.

Run from the repository root:

```sh
node scripts/fixture-generate.mjs
node scripts/fixture-verify.mjs
node scripts/benchmark-fixtures.mjs --facts-only
node --test fixtures/projectionfinder/tests/corpus.test.mjs
```

The raster files are explicitly metadata descriptors, not GeoTIFF/COG binaries.
They exercise measurement contracts without claiming native-driver fidelity. The
archive files are structural denial probes: never extract, decrypt, recursively
unpack, or execute them. The largest generated fixture is 512 KiB.

Native GDAL/PROJ gates still need separately licensed public source samples,
driver/image-digest evidence, real grids, and engine-level F1/F2 comparison.
