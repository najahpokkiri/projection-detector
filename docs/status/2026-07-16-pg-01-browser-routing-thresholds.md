# PG-01 browser/local routing thresholds — 2026-07-16

Status: **bounded evidence complete for the PF-105 decision**. This closes the
missing browser JavaScript/Web Worker measurement lane without changing product
behavior. The raw deterministic report is
`spikes/browser-routing-thresholds/results/full-matrix.json`.

## Scope and evidence boundary

The harness uses the current product `parseGeoJSON` and `parseCSV` operations,
loaded by Vite and executed inside a real module Web Worker. It transfers the
UTF-8 input `ArrayBuffer` to the Worker and transfers a compact JSON result back.
The accepted PF-005 cases are the eight `vector-*` files listed below. The four
`synthetic-*` cases are deterministic Point FeatureCollection controls and are
explicitly not accepted product files.

This is inspection/detection evidence only. It does not claim Shapefile ZIP,
GeoTIFF, GeoPackage, XLSX, archive extraction, reprojection, transform, export,
or lossy operations.

## Reproduction

```sh
node spikes/browser-routing-thresholds/run.mjs \
  --engine=all --repeat=3 \
  --out spikes/browser-routing-thresholds/results/full-matrix.json
```

The runner starts a local Vite server, launches each requested Playwright engine
that is actually installed, runs the cases sequentially three times, writes the
JSON report, and terminates its local server. The harness itself is in:

- `spikes/browser-routing-thresholds/index.html`
- `spikes/browser-routing-thresholds/worker.js`
- `spikes/browser-routing-thresholds/run.mjs`
- `spikes/browser-routing-thresholds/vite.config.mjs`

Environment: Node `v22.22.0`, Playwright `1.57.0`, Linux x86_64,
Chromium `143.0.7499.4`, Firefox `144.0.2`, and WebKit `26.0`.

## Browser availability and result

| Engine | Result | Evidence |
| --- | --- | --- |
| Chromium 143 | completed | 39 measurements; no failed Worker result, page error, or console error |
| Firefox 144 | completed | 39 measurements; no failed Worker result, page error, or console error |
| WebKit 26 | completed | 39 measurements; no failed Worker result, page error, or console error |

The report contains **117 measurements**: 13 cases × 3 repeats × 3 engines.
Every completed case had `workerTerminated: true`; no Worker crash occurred.
The only expected operation error was PF-005 `vector-nonfinite`, which returned
`Invalid JSON` in all nine runs without crashing the Worker. The 4 MiB synthetic
cancellation control hard-terminated the Worker within 1–2 ms in all nine runs;
this proves a browser-level kill path, not cooperative parser cancellation.

The benchmark uses a dedicated Vite config that preserves the repository `@`
alias but does not inherit production hosting headers. This keeps the lane on
ordinary module-Worker parser behavior. An intermediate WebKit run proved that
the product config's current COEP policy blocks this module-Worker import graph;
that hosting-policy finding is not counted as a parser result and must be
resolved before PF-400 enables the production Worker path.

## Measurements

Elapsed time includes Worker creation, input transfer, parser execution, and
result transfer. `worker p95` is parser-side compute time. `frame max` and
`>50 ms` are main-page `requestAnimationFrame` observations. Output transfer is
the compact result buffer; input transfer equals the input byte count because
the input buffer is transferred, not cloned.

| PF-005 case | Input bytes | Features / coordinates | Worst engine elapsed p95 ms | Worst engine Worker p95 ms | Worst frame / >50 ms | Fidelity across engines |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| `vector-wgs84-mixed` | 845 | 3 / 8 | 79 | 2 | 17.22 / 0 | pass |
| `vector-utm33n` | 325 | 1 / 1 | 63 | 2 | 17.14 / 0 | pass |
| `vector-axis-order` | 448 | 1 / 1 | 65 | 1.4 | 17.16 / 0 | **fail; see below** |
| `vector-antimeridian-polar` | 475 | 2 / 7 | 77 | 2 | 17.16 / 0 | pass |
| `vector-invalid-bow-tie` | 326 | 1 / 5 | 84 | 2 | 17.20 / 0 | pass; inspect-only |
| `vector-unknown-crs` | 279 | 1 / 1 | 62 | 2 | 17.16 / 0 | pass |
| `vector-nonfinite` | 146 | expected error | 79 | 1 | 17.24 / 0 | pass; expected error |
| `vector-mixed-csv` | 120 | 3 / 3 | 85 | 2 | 17.18 / 0 | pass |

Synthetic controls establish the numeric envelope; they are not representative
product fixtures:

| Engine | 512 KiB elapsed p95 / Worker p95 ms | 4 MiB elapsed p95 / Worker p95 ms | 4 MiB hard-kill ms | Fidelity / crashes / frames >50 ms |
| --- | ---: | ---: | ---: | --- |
| Chromium | 56.7 / 15.5 | 114.6 / 66 | 1.3 | pass / 0 / 0 |
| Firefox | 94 / 13 | 140 / 63 | 2 | pass / 0 / 0 |
| WebKit | 75 / 14 | 126 / 65 | 2 | pass / 0 / 0 |

Browser memory was not observable through a successful standard API call in
this run, so all 117 `memoryBytes` values are **null**. Browser RSS is not
exposed by the standard API and all 117 `rssBytes` values are **null**. Neither
null field was converted to zero or used as a pass criterion. The dedicated
ordinary-Worker harness was not cross-origin isolated in any engine.

## Fidelity finding that affects routing

The PF-005 `vector-axis-order` fixture is marked
`deny-automatic-axis-swap`. The current parser returned `FOUND`, `EPSG:4326`,
one feature, and `axisOrderWarning: false` in all nine runs. The harness marks
this fidelity check failed. No swap or transform was attempted. This case must
not enter an automatic local route until the product’s explicit-axis policy is
fixed and separately accepted.

## Conservative PF-105 recommendation

Adopt a numeric **browser/local bound**, not a universal browser ceiling:

```text
local route only when
  operation ∈ {parseGeoJSON, parseCSV}
  AND inputBytes ≤ 1,048,576
  AND featureCount ≤ 3,000
  AND coordinateCount ≤ 3,000
  AND the input is not axis-order ambiguous, invalid for the requested operation,
      an archive, a raster, or an unsupported format
```

The 1 MiB / 3,000-feature / 3,000-coordinate bound is deliberately below the
4 MiB synthetic control and is anchored by the passing 512 KiB control at
2,913 features and coordinates across all three engines. The 4 MiB control
completed at p95 115–140 ms with no observed frame over 50 ms, but it is
synthetic and therefore remains a
**bound/reject** result rather than an adopted product threshold. Inputs above
any bound should not silently fall back to local parsing; they remain outside
this PG-01 evidence and need a separately accepted route.

Reject automatic local routing for transforms/exports, Shapefile ZIP, GeoTIFF,
GeoPackage, XLSX, archive operations, and the axis-order fixture. Do not raise
the existing temporary 100 MB local safety limit based on this spike. A future
threshold increase needs representative large PF-005 files, observable memory
or an approved alternative, production-header Web Worker compatibility, and
cooperative cancellation evidence.

## Scoped checks

```sh
node --check spikes/browser-routing-thresholds/run.mjs
node --check spikes/browser-routing-thresholds/worker.js
node --check spikes/browser-routing-thresholds/vite.config.mjs
node scripts/fixture-verify.mjs
node --test fixtures/projectionfinder/tests/corpus.test.mjs
```

All five checks passed. No product source, configuration, Cloudflare resource,
DNS, Pages resource, `.opencode/**`, `docs/planning/**`, or unrelated worker was
modified. No commit or push was performed.
