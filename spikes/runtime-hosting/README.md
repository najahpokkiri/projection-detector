# PF-104 runtime-hosting spikes

This directory is an isolated, non-production evidence lane for PF-104. It
does not change the application, root package manifest, API Workers, live
Cloudflare resources, or routing. Each runnable spike writes its result to
standard output; the closure records the command, environment, and outcome.

## Layout

- `browser-baseline/` — a browser Web Worker benchmark for deterministic
  Web-Mercator/WGS84 round trips and UI responsiveness.
- `browser-gdal-wasm/` — an intentionally separate Vite bundle experiment for
  `gdal3.js`; its dependency and lock file are local to this spike.
- `worker-wasm/` — a tiny, bounded Workers-compatible WebAssembly control.
- `static-assets/` — a dry-run-only Workers Static Assets configuration and
  local checks against the root Vite `dist` directory.

Run from the repository root. The individual commands are documented in
`docs/status/2026-07-16-pf-104-runtime-hosting-closure.md`.
