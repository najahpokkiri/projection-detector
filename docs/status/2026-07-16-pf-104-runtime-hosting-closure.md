# PF-104 runtime-hosting closure — 2026-07-16

Scope: a read-only/local evidence lane from pushed PG-00 checkpoint
`eef9ad9`. This closes the PF-104 alternatives only. It made no deployment,
purchase, Pages project, live-resource change, DNS change, or application/API
source change. The runnable source is under `spikes/runtime-hosting/`.

## Decision summary

| Option | Decision | Evidence boundary |
| --- | --- | --- |
| Existing browser JavaScript in a real Web Worker | **ADOPT** for deterministic detection, inspection, preview, local export, and small proven vector operations. | A Chromium Web Worker control is fast and preserves the frame budget for a synthetic 100,000-coordinate round trip. It is not a measured maximum file-size or cross-browser envelope. |
| Browser GDAL/ogr2ogr Wasm | **BOUND** as a comparative spike, not a production dependency. | `gdal3.js@2.8.1` initializes locally, but its first-load payload is about 40.20 MB before application/HTTP overhead. No conversion-fidelity corpus, memory/RSS, CSP, or browser-matrix proof exists. |
| General Worker-isolate GDAL Wasm | **REJECT**. | Cloudflare imposes a 128 MB isolate cap including Wasm, and local workerd rejects dynamic byte-array compilation. A separately measured, pre-compiled tiny codec/validator remains only a future bounded exception. |
| Ordinary Workers Static Assets for the Vite SPA | **ADOPT, bounded by preview/header parity.** | A current Vite `dist` passes a Workers Static Assets dry-run with SPA fallback and the API remains separate. Current `dist/_headers` has cache rules but not the security-header parity needed before production routing. |
| Workers for Platforms | **REJECT**. | It is for multi-tenant untrusted-code dispatch. The account has no dispatch-namespace access and the read-only endpoint requires a purchase. PF-104 does not authorize that purchase. |
| Existing shared server | **REJECT**. | The master plan explicitly rejects the existing 32 GB/other-server fallback; repository state has no native GDAL runtime or general format writer to reuse. |
| External conversion API | **REJECT**. | The master plan explicitly rejects an external-API production fallback; the repository inventory found no conversion-provider integration to validate or promote. |

## Reproduction and measurements

All commands below run from the repository root. Cloudflare CLI/API commands
use `/usr/local/bin/with-cloudflare`; `--dry-run` exits before a deployment.

### 1. Browser JavaScript / Web Worker baseline — ADOPT

```sh
node spikes/runtime-hosting/browser-baseline/run.mjs
```

Chromium 143 headless result:

```json
{
  "mode": "browser-web-worker",
  "count": 100000,
  "elapsedMs": 53,
  "workerComputeMs": 18.7,
  "maxRoundTripErrorDegrees": 5.684341886080802e-14,
  "maxFrameIntervalMs": 16.7,
  "frameSamples": 3,
  "transferBytes": 1600000,
  "crossOriginIsolated": false,
  "memoryApiAvailable": false,
  "rssBytes": null
}
```

The probe uses deterministic Web-Mercator/WGS84 forward-and-round-trip math in
a real module Worker. It had no crash or console error. Browser RSS is not
available through the standard API in this run; this is explicitly `null`, not
treated as zero. CSP was not exercised because this isolated local page does
not install a CSP. The 16.7 ms maximum frame interval is encouraging only for
this small synthetic control; PG-01 still needs the supported-browser and
representative-file memory/latency matrix.

### 2. Browser GDAL Wasm — BOUND

```sh
npm --prefix spikes/runtime-hosting/browser-gdal-wasm install --ignore-scripts
npm --prefix spikes/runtime-hosting/browser-gdal-wasm run probe
npm --prefix spikes/runtime-hosting/browser-gdal-wasm run build
npm --prefix spikes/runtime-hosting/browser-gdal-wasm run run
```

The isolated package is `gdal3.js@2.8.1` (LGPL-2.1-or-later). It is staged
from the package's documented browser-builder layout, rather than added to the
root manifest. Measured package/bundle artifacts:

| Artifact | Bytes |
| --- | ---: |
| `gdal3WebAssembly.wasm` | 28,219,835 |
| `gdal3WebAssembly.data` | 11,595,145 |
| GDAL worker JS | 191,138 |
| Vite application entry JS | 193,090 |
| First-load total before HTTP framing/compression | 40,199,208 |

The actual browser initialization completed in **636.9 ms** with
`initialized: true`, no failed requests or console errors, and
`crossOriginIsolated: false`. Browser RSS and
`performance.measureUserAgentSpecificMemory` were unavailable (`null`/false).
The probe makes no conversion claim: it proves availability and initialization,
not GDAL driver/format fidelity. CSP was not exercised under a production
policy. Those absent fidelity, memory, browser-matrix, CSP, and adversarial
crash measurements prevent adoption; the roughly 40.20 MB first-load payload
also materially exceeds the current SPA's 1.87 MB total `dist` size.

### 3. Worker Wasm — REJECT as a general engine

```sh
node spikes/runtime-hosting/worker-wasm/index.mjs
/usr/local/bin/with-cloudflare npx wrangler deploy --dry-run \
  --config spikes/runtime-hosting/worker-wasm/wrangler.jsonc
/usr/local/bin/with-cloudflare npx wrangler dev --local \
  --config spikes/runtime-hosting/worker-wasm/wrangler.jsonc --port 8790
```

The Node control instantiates a 41-byte add module in **0.474 ms** and returns
42; it establishes only that the test module is valid. Wrangler bundles the
local Worker at **0.71 KiB** (**0.38 KiB gzip**) with no bindings. In local
workerd, the actual Worker request fails with HTTP **500** in **5–9 ms**:

```text
CompileError: WebAssembly.instantiate(): Wasm code generation disallowed by embedder
```

This is expected evidence against dynamic byte-array module compilation, not a
transient deployment problem. Cloudflare's [WebAssembly documentation](https://developers.cloudflare.com/workers/runtime-apis/webassembly/)
states that `WebAssembly.instantiate()` supports only pre-compiled modules.
Cloudflare's [Workers limits](https://developers.cloudflare.com/workers/platform/limits/)
also set **128 MB per isolate including JavaScript heap and Wasm allocations**,
with **3 MB/10 MB Worker-size** and **1 s startup** plan limits. A general GDAL
runtime has no fidelity, RSS, native-filesystem/process, or crash-recovery
proof within those constraints. CSP is not applicable to this server-side
runtime. A pre-compiled, tiny static codec/validator could be evaluated later
as a new bounded spike; it is not adopted here.

### 4. Ordinary Workers Static Assets / Vite `dist` — ADOPT, header-bound

```sh
npm run build
node spikes/runtime-hosting/static-assets/check-dist.mjs
/usr/local/bin/with-cloudflare npx wrangler deploy --dry-run \
  --config spikes/runtime-hosting/static-assets/wrangler.jsonc
```

The root production build succeeded in **5.08 s**. The generated `dist` check
found **46 files**, **1,874,688 bytes** total; its largest JS asset is
**569,875 bytes** (Vite emitted its existing over-500 kB chunk warning). The
dry-run read **65 assets** from `dist`, created the `ASSETS` binding, and ended
with `--dry-run: exiting now.` No Worker was uploaded or deployed.

The spike configuration uses `assets.directory: ../../../dist` and
`not_found_handling: single-page-application`, matching Cloudflare's
[Static Assets SPA routing](https://developers.cloudflare.com/workers/static-assets/).
The build retains its root description, canonical link, `index, follow`
robots directive, and JSON-LD. `dist/_headers` is copied and contains the
existing `Cache-Control` rules. It does **not** contain `Content-Security-Policy`
or `X-Content-Type-Options`, so production header parity remains a blocker for
the otherwise feasible frontend move. No route/DNS change was made; Vercel is
therefore still the bounded rollback target until preview parity is accepted.

### 5. Workers for Platforms — REJECT

Officially, [Workers for Platforms](https://developers.cloudflare.com/cloudflare-for-platforms/workers-for-platforms/)
is for isolated, multi-tenant execution of customer/AI untrusted code. Its
[official starter](https://developers.cloudflare.com/cloudflare-for-platforms/workers-for-platforms/get-started/)
would deploy a platform, so it was not run.

Read-only live account evidence on 2026-07-16 UTC, through
`/usr/local/bin/with-cloudflare`:

```text
GET /accounts/{account}/subscriptions       -> 200; Workers Paid is present;
                                                no Workers for Platforms plan
GET /accounts/{account}/workers/dispatch/namespaces
                                             -> 403, error 10121:
                                                "You do not have access to dispatch namespaces."
                                                "You can purchase it ..."
GET /accounts/{account}/workers/scripts     -> 200; 6 scripts
```

This proves ordinary Workers access does not imply dispatch-namespace
entitlement. PF-104 forbids a Workers for Platforms purchase and the product
has no multi-tenant untrusted-code requirement, so the option is closed.

### 6. Existing-server and external-API fallbacks — REJECT

The master plan's explicit evidence is controlling:

- It records no general format writers, repair engine, GDAL runtime, packaging
  engine, or COG writer in the current repository.
- It says the existing 32 GB/other-server fallback is not to be used: shared
  ownership, availability, security, network, and operational responsibility
  are unproven.
- It says an external conversion API is not to be used: a failed capability
  must be measured rather than exporting user content or adding another
  processor.

The PF-104 repository inventory found no server-hosted native conversion
runtime and no third-party conversion API integration to promote. No fallback
was contacted, provisioned, or benchmarked because either action would violate
the stated authorization boundary. If a future Container path fails, the
authorized behavior is to disable that capability, preserve working paths, and
record failure/demand telemetry — not silently route content to a shared server
or external API.

## Handoff to PF-105/PG-03/04

1. PG-01 subsequently completed 117 real Web Worker measurements across
   Chromium, Firefox, and WebKit. ADR-007 freezes the conservative local route;
   the synthetic controls remain bounds rather than representative ceilings.
2. Browser GDAL remains optional until it demonstrates a value that offsets its
   approximately 40.20 MB first-load cost and closes fidelity, license, CSP,
   memory, crash, and cross-origin-isolation evidence.
3. Static Assets needs a preview-parity run and explicit production security
   header plan before custom-domain/DNS routing; its SPA configuration and
   rollback posture are locally proven only.
4. Worker Wasm does not reopen general GDAL-in-isolate work. Any tiny
   pre-compiled module needs a separate acceptance spike.
