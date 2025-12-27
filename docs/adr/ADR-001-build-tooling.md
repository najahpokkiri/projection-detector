# ADR-001: Build Tooling

**Status:** Accepted
**Date:** 2024-12-27
**Decision Makers:** Chief Architect

## Context

We need to select a build tool for a React-based PWA that:
- Bundles large WASM files (sql.js ~1MB for GeoPackage support)
- Supports Web Workers for heavy GIS operations
- Enables offline-first PWA architecture
- Provides fast development experience

## Options Considered

### Option 1: Vite
- Native ESM in development (instant HMR)
- Rollup for production builds (excellent tree-shaking)
- Built-in Web Worker support via `?worker` suffix
- Native WASM import support
- `vite-plugin-pwa` for service worker generation
- Growing ecosystem, strong community

### Option 2: Webpack
- Most mature bundler
- Extensive plugin ecosystem
- Requires more configuration for WASM/Workers
- Slower development server (requires bundling)
- `workbox-webpack-plugin` for PWA

### Option 3: Parcel
- Zero-config philosophy
- Decent WASM/Worker support
- Less control over bundle optimization
- Smaller ecosystem

## Decision

**We will use Vite 5.x as our build tool.**

## Rationale

1. **Developer Experience:** Vite's ESM-native dev server provides instant HMR (<50ms), critical for TDD workflow
2. **WASM Support:** Native WASM imports work out of the box; sql.js can be loaded from `public/wasm/`
3. **Web Workers:** Simple syntax: `new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })`
4. **PWA:** `vite-plugin-pwa` provides Workbox integration with minimal config
5. **Bundle Size:** Rollup's tree-shaking is superior for minimizing final bundle
6. **Future-Proof:** Vite is the recommended tool for new React projects

## Consequences

### Positive
- Fast iteration during development
- Clean configuration files
- Modern tooling aligns with browser standards

### Negative
- Team needs to learn Vite-specific patterns
- Some Webpack plugins have no Vite equivalent (rare)

### Neutral
- Migration from Webpack would be straightforward if ever needed

## Implementation Notes

```typescript
// vite.config.ts
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      workbox: {
        globPatterns: ['**/*.{js,css,html,wasm}'],
        maximumFileSizeToCacheInBytes: 50 * 1024 * 1024, // 50MB for WASM
      },
    }),
  ],
  optimizeDeps: {
    exclude: ['sql.js'], // Don't pre-bundle WASM dependencies
  },
  worker: {
    format: 'es',
  },
})
```

## Related ADRs
- ADR-002: Testing Strategy
- ADR-004: GeoPackage WASM Handling
