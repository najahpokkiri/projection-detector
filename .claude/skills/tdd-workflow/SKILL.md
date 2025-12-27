---
name: tdd-workflow
description: Implement features using Test-Driven Development. Use when adding new features or fixing bugs - always write tests first.
allowed-tools: Read, Glob, Grep, Edit, Write, Bash(npm run test:*), Bash(npx vitest:*)
---

# Test-Driven Development Workflow

## Core TDD Cycle

### 1. RED - Write Failing Test First
```typescript
// src/__tests__/FeatureName.test.ts
import { describe, it, expect } from 'vitest'

describe('FeatureName', () => {
  it('should do expected behavior', () => {
    // Arrange
    const input = { /* test data */ }

    // Act
    const result = featureFunction(input)

    // Assert
    expect(result).toEqual(expectedOutput)
  })
})
```

### 2. GREEN - Minimal Implementation
Write only enough code to pass the test. No more.

### 3. REFACTOR - Clean Up
Improve code while keeping tests green.

## Test Commands

```bash
# Watch mode (during development)
npm run test:unit

# Single run (CI/validation)
npm run test:unit -- --run

# Specific file
npm run test:unit -- src/__tests__/MyComponent.test.tsx

# With coverage
npm run test:coverage

# E2E tests
npm run test:e2e
```

## Testing Patterns for This Project

### GIS Parsing Tests
```typescript
describe('ShapefileParser', () => {
  it('extracts CRS from .prj file', async () => {
    const zipBuffer = await loadFixture('with-prj.zip')
    const result = await parseShapefile(zipBuffer)

    expect(result.crs.status).toBe('FOUND')
    expect(result.crs.epsg).toBe(27700)
  })

  it('returns candidates when .prj missing', async () => {
    const zipBuffer = await loadFixture('no-prj.zip')
    const result = await parseShapefile(zipBuffer)

    expect(result.crs.status).toBe('GUESSED')
    expect(result.crs.candidates.length).toBeGreaterThan(0)
  })
})
```

### React Component Tests
```typescript
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

describe('FileDropzone', () => {
  it('calls onFileDrop when file is dropped', async () => {
    const onDrop = vi.fn()
    render(<FileDropzone onFileDrop={onDrop} />)

    // Simulate file drop
    const file = new File(['{}'], 'test.geojson', { type: 'application/json' })
    await userEvent.upload(screen.getByTestId('dropzone'), file)

    expect(onDrop).toHaveBeenCalledWith(file)
  })
})
```

### Web Worker Tests
```typescript
describe('GIS Worker', () => {
  let worker: Worker

  beforeEach(() => {
    worker = new Worker(new URL('../workers/gis.worker.ts', import.meta.url))
  })

  afterEach(() => worker.terminate())

  it('parses GeoJSON in worker thread', async () => {
    const result = await postAndWait(worker, {
      type: 'PARSE_GEOJSON',
      payload: geojsonFixture
    })

    expect(result.featureCount).toBe(10)
  })
})
```

## File Structure

```
src/
├── __tests__/
│   ├── fixtures/           # Test data files
│   │   ├── sample.geojson
│   │   ├── with-prj.zip
│   │   └── no-prj.zip
│   ├── utils/              # Test utilities
│   │   └── test-helpers.ts
│   └── setup.ts            # Global test setup
├── components/
│   ├── Component.tsx
│   └── Component.test.tsx  # Colocated tests
└── services/
    ├── Parser.ts
    └── Parser.test.ts
```

## Best Practices

1. **One assertion per test** when possible
2. **Test behavior, not implementation**
3. **Use descriptive test names** - should read like documentation
4. **Isolate tests** - no shared mutable state
5. **Fast tests** - mock external dependencies
6. **Run tests before committing** - `npm run validate`
