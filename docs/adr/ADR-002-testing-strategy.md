# ADR-002: Testing Strategy

**Status:** Accepted
**Date:** 2024-12-27
**Decision Makers:** Chief Architect

## Context

We are building a browser-only GIS tool using Test-Driven Development (TDD). The testing strategy must support:

- Fast feedback loops during development
- Unit testing of GIS parsing/transformation logic
- Component testing for React UI
- Web Worker testing (GIS operations run in workers)
- E2E testing for PWA/offline functionality
- WASM module testing (sql.js for GeoPackage)

## Options Considered

### Unit/Integration Testing

| Option | Pros | Cons |
|--------|------|------|
| **Vitest** | Native Vite integration, 2-10x faster than Jest, ESM native | Newer, smaller ecosystem |
| **Jest** | Mature, large ecosystem, familiar | Slow, ESM support experimental, separate config |

### E2E Testing

| Option | Pros | Cons |
|--------|------|------|
| **Playwright** | Multi-browser, excellent PWA support, parallel execution | Slightly steeper learning curve |
| **Cypress** | Time-travel debugging, good DX | Limited Safari, PWA support requires workarounds |

## Decision

**We will use Vitest for unit/integration tests and Playwright for E2E tests.**

## Rationale

### Vitest Selection

1. **Speed:** 2-10x faster than Jest due to native ESM and Vite's transform pipeline
2. **Configuration Sharing:** Uses `vite.config.ts`, no separate test config maintenance
3. **Watch Mode:** Instant re-runs on file change, perfect for TDD
4. **Web Worker Support:** Built-in support for testing workers via `pool: 'forks'`
5. **TypeScript:** Out-of-box support without transform configuration
6. **JSDOM Integration:** `@testing-library/react` works seamlessly

### Playwright Selection

1. **PWA Testing:** Full Service Worker support with `serviceWorkers: 'allow'`
2. **Offline Testing:** `context.setOffline(true)` enables reliable offline simulation
3. **Multi-Browser:** Chrome, Firefox, Safari out of the box
4. **Parallel Execution:** Faster CI runs with worker-based parallelism
5. **Trace Viewer:** Excellent debugging for flaky tests

## Consequences

### Positive

- TDD workflow is fast and enjoyable
- Confidence in PWA offline behavior
- Cross-browser compatibility verified automatically

### Negative

- Two test frameworks to learn (minor)
- Playwright tests are slower than unit tests (expected)

## Implementation

### Project Structure

```
src/
├── components/
│   ├── FileDropzone.tsx
│   └── FileDropzone.test.tsx      # Vitest + RTL
├── services/
│   ├── ShapefileParser.ts
│   └── ShapefileParser.test.ts    # Vitest
├── workers/
│   ├── gis.worker.ts
│   └── gis.worker.test.ts         # Vitest with worker pool
e2e/
├── offline.spec.ts                 # Playwright
├── file-detection.spec.ts
└── fixtures/
    └── sample.shp.zip
```

### Vitest Configuration

```typescript
// vitest.config.ts
import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: './src/test/setup.ts',
    include: ['src/**/*.{test,spec}.{js,ts,jsx,tsx}'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html'],
      exclude: ['e2e/**', '**/*.d.ts'],
    },
    pool: 'forks', // Better isolation for worker tests
  },
})
```

### Playwright Configuration

```typescript
// playwright.config.ts
import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: 'html',

  use: {
    baseURL: 'http://localhost:5173',
    trace: 'on-first-retry',
    serviceWorkers: 'allow', // Critical for PWA testing
  },

  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
  ],

  webServer: {
    command: 'npm run preview',
    url: 'http://localhost:5173',
    reuseExistingServer: !process.env.CI,
  },
})
```

### Test Setup File

```typescript
// src/test/setup.ts
import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach, vi } from 'vitest'

afterEach(() => {
  cleanup()
})

// Mock File API if needed
global.File = class MockFile {
  name: string
  type: string
  constructor(parts: BlobPart[], name: string, options?: FilePropertyBag) {
    this.name = name
    this.type = options?.type || ''
  }
}

// Mock URL.createObjectURL
global.URL.createObjectURL = vi.fn(() => 'mock-url')
global.URL.revokeObjectURL = vi.fn()
```

### Example Tests

#### Unit Test (GIS Logic)

```typescript
// src/services/CoordinateAnalyzer.test.ts
import { describe, it, expect } from 'vitest'
import { analyzeCoordinates } from './CoordinateAnalyzer'

describe('CoordinateAnalyzer', () => {
  it('detects degree-like coordinates', () => {
    const coords = [
      [0.5, 51.5],   // London area
      [-73.9, 40.7], // NYC area
    ]
    const result = analyzeCoordinates(coords)

    expect(result.unitHint).toBe('degrees')
    expect(result.likelyGeographic).toBe(true)
  })

  it('detects meter-like coordinates', () => {
    const coords = [
      [500000, 5500000], // UTM-like
      [530000, 180000],  // British National Grid-like
    ]
    const result = analyzeCoordinates(coords)

    expect(result.unitHint).toBe('meters')
    expect(result.likelyGeographic).toBe(false)
  })
})
```

#### Component Test (React)

```typescript
// src/components/FileDropzone.test.tsx
import { render, screen, fireEvent } from '@testing-library/react'
import { describe, it, expect, vi } from 'vitest'
import { FileDropzone } from './FileDropzone'

describe('FileDropzone', () => {
  it('renders drop zone with instructions', () => {
    render(<FileDropzone onFileDrop={vi.fn()} />)

    expect(screen.getByText(/drop gis file/i)).toBeInTheDocument()
  })

  it('calls onFileDrop when file is dropped', async () => {
    const onFileDrop = vi.fn()
    render(<FileDropzone onFileDrop={onFileDrop} />)

    const file = new File([''], 'test.geojson', { type: 'application/json' })
    const dropzone = screen.getByTestId('dropzone')

    fireEvent.drop(dropzone, {
      dataTransfer: { files: [file] },
    })

    expect(onFileDrop).toHaveBeenCalledWith(file)
  })
})
```

#### Worker Test

```typescript
// src/workers/gis.worker.test.ts
import { describe, it, expect, beforeAll, afterAll } from 'vitest'

describe('GIS Worker', () => {
  let worker: Worker

  beforeAll(() => {
    worker = new Worker(
      new URL('./gis.worker.ts', import.meta.url),
      { type: 'module' }
    )
  })

  afterAll(() => {
    worker.terminate()
  })

  it('parses GeoJSON and returns features', async () => {
    const geojson = {
      type: 'FeatureCollection',
      features: [{ type: 'Feature', geometry: { type: 'Point', coordinates: [0, 0] }, properties: {} }]
    }

    const result = await new Promise((resolve) => {
      worker.onmessage = (e) => resolve(e.data)
      worker.postMessage({ type: 'PARSE_GEOJSON', payload: JSON.stringify(geojson) })
    })

    expect(result).toEqual({
      type: 'PARSED',
      featureCount: 1,
      geometryTypes: ['Point'],
    })
  })
})
```

#### E2E Test (PWA Offline)

```typescript
// e2e/offline.spec.ts
import { test, expect } from '@playwright/test'

test.describe('Offline functionality', () => {
  test('app works offline after initial load', async ({ page, context }) => {
    // Load app and wait for service worker
    await page.goto('/')
    await page.waitForFunction(() =>
      navigator.serviceWorker.ready
    )

    // Go offline
    await context.setOffline(true)

    // Reload and verify app still works
    await page.reload()
    await expect(page.locator('[data-testid="app-root"]')).toBeVisible()
    await expect(page.locator('[data-testid="dropzone"]')).toBeVisible()
  })

  test('detects CRS from GeoJSON while offline', async ({ page, context }) => {
    await page.goto('/')
    await page.waitForFunction(() => navigator.serviceWorker.ready)

    await context.setOffline(true)

    // Create a test GeoJSON file
    const geojson = JSON.stringify({
      type: 'FeatureCollection',
      features: [{
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [-0.1, 51.5] },
        properties: {}
      }]
    })

    // Upload via file input
    const fileInput = page.locator('input[type="file"]')
    await fileInput.setInputFiles({
      name: 'test.geojson',
      mimeType: 'application/json',
      buffer: Buffer.from(geojson),
    })

    // Verify detection result
    await expect(page.locator('[data-testid="crs-status"]')).toContainText('WGS84')
  })
})
```

### NPM Scripts

```json
{
  "scripts": {
    "test": "vitest",
    "test:ui": "vitest --ui",
    "test:run": "vitest run",
    "test:coverage": "vitest run --coverage",
    "test:e2e": "playwright test",
    "test:e2e:ui": "playwright test --ui",
    "test:all": "npm run test:run && npm run test:e2e"
  }
}
```

### CI Configuration

```yaml
# .github/workflows/test.yml
name: Test

on: [push, pull_request]

jobs:
  unit-tests:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 20
          cache: 'npm'
      - run: npm ci
      - run: npm run test:coverage
      - uses: codecov/codecov-action@v4

  e2e-tests:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 20
          cache: 'npm'
      - run: npm ci
      - run: npx playwright install --with-deps
      - run: npm run build
      - run: npm run test:e2e
      - uses: actions/upload-artifact@v4
        if: failure()
        with:
          name: playwright-report
          path: playwright-report/
```

## TDD Workflow

1. **Write failing test first** (Red)
2. **Implement minimal code to pass** (Green)
3. **Refactor while tests pass** (Refactor)
4. **Run `vitest --watch`** for instant feedback
5. **Commit when green**

## Related ADRs

- ADR-001: Build Tooling
- ADR-003: Map Library Selection
