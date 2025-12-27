# Projection Detector - Development Guide

## Project Overview

Browser-only tool for detecting CRS/projections in GIS files. Extracts metadata when present, ranks candidates when missing.

**Key Principle:** Never claim certainty when CRS is missing. Always show "FOUND" vs "GUESSED" status.

## Tech Stack

| Layer | Technology | Why |
|-------|------------|-----|
| Framework | React 18 + TypeScript | Type safety, component model |
| Build | Vite 5 | Fast dev, native WASM/Worker support |
| Styling | Tailwind CSS | Rapid UI development |
| Testing | Vitest + Playwright | TDD workflow, E2E for PWA |
| Map | Leaflet + react-leaflet | Lightweight preview |
| GIS Parsing | shpjs, geotiff.js, proj4 | Browser-native |
| Hosting | Vercel (free tier) | Zero config, auto-deploy |

## Development Workflow

### TDD Cycle (Always Follow)
```
1. Write failing test first
2. Run: npm run test:unit -- --run
3. See it fail (RED)
4. Write minimal code to pass
5. Run tests (GREEN)
6. Refactor while tests pass
7. npm run validate before commit
```

### Commands
```bash
npm run dev          # Start dev server (http://localhost:5173)
npm run test:unit    # Vitest watch mode
npm run test:e2e     # Playwright E2E tests
npm run validate     # Full validation (format + lint + type-check + test)
npm run build        # Production build
npm run preview      # Preview production build
```

### Slash Commands Available
- `/tdd` - Start TDD cycle for a feature
- `/validate` - Run full validation
- `/test-watch` - Start continuous testing
- `/build-preview` - Build and preview production
- `/e2e` - Run E2E tests
- `/gis-validate` - Validate transforms with Python

## File Structure

```
src/
├── components/
│   ├── common/           # Reusable: Button, Card, Modal
│   ├── features/         # Feature: FileDropzone, CRSDisplay, MapPreview
│   └── layout/           # Layout: Header, Sidebar
├── hooks/                # Custom React hooks
├── services/             # Business logic
│   ├── parsers/          # File format parsers
│   └── detection/        # CRS detection logic
├── workers/              # Web Workers for heavy ops
├── crs/                  # CRS definitions and registry
├── types/                # TypeScript types
├── __tests__/            # Test utilities and fixtures
│   └── fixtures/         # Sample GIS files
└── App.tsx

docs/
├── PRD.md                # Product requirements
├── adr/                  # Architecture decisions
└── research/             # Technical research

scripts/
├── validate_transforms.py  # Python reference validation
└── generate_test_fixtures.py

.claude/
├── settings.json         # Permissions and hooks
├── hooks/                # Auto-test, file protection
├── skills/               # TDD, React, GIS patterns
└── commands/             # Slash commands
```

## CRS Detection Logic

### Status Types
- **FOUND**: CRS extracted from file metadata (deterministic)
- **GUESSED**: CRS inferred from coordinate analysis (heuristic)
- **UNKNOWN**: Cannot determine, user must select

### Detection Flow
```
File → Parse → Has CRS metadata?
                    │
        ┌───────────┴───────────┐
        ▼                       ▼
      YES                      NO
        │                       │
   Status: FOUND          Analyze coords
        │                       │
   Return EPSG            Rank candidates
                                │
                          Status: GUESSED
```

### Coordinate Analysis
```typescript
// Detect if coordinates look like degrees or meters
if (Math.abs(x) <= 180 && Math.abs(y) <= 90) {
  // Likely geographic (degrees)
  candidates = [4326, 4269, 4258]  // WGS84, NAD83, ETRS89
} else if (Math.abs(x) > 100000) {
  // Likely projected (meters/feet)
  // Check region hints, test transformations
}
```

## Key Patterns

### Web Worker for Heavy Operations
```typescript
// src/workers/gis.worker.ts
self.onmessage = async (e) => {
  const { type, payload } = e.data
  switch (type) {
    case 'PARSE_SHAPEFILE':
      const result = await parseShapefile(payload)
      self.postMessage({ type: 'PARSED', result })
      break
  }
}
```

### CRS Registry (Tiered Loading)
```typescript
// Tier 1: Always bundled (~100 codes)
// Tier 2: Lazy load by region
// Tier 3: Fetch single code from epsg.io
await crsRegistry.loadRegion('europe')  // Lazy load
await crsRegistry.loadByCode(27700)     // Single fetch
```

### React Component Pattern
```typescript
interface Props {
  onResult: (result: CRSResult) => void
}

export function FileDropzone({ onResult }: Props) {
  const [loading, setLoading] = useState(false)
  // ...
}
```

## Testing Guidelines

### Unit Tests (Vitest)
```typescript
describe('CoordinateAnalyzer', () => {
  it('detects degree-like coordinates', () => {
    const result = analyzeCoordinates([[0.5, 51.5]])
    expect(result.looksLikeDegrees).toBe(true)
  })
})
```

### Component Tests (React Testing Library)
```typescript
it('shows loading state while parsing', async () => {
  render(<FileDropzone onResult={vi.fn()} />)
  // simulate file drop
  expect(screen.getByTestId('loading')).toBeInTheDocument()
})
```

### E2E Tests (Playwright)
```typescript
test('detects CRS from Shapefile', async ({ page }) => {
  await page.goto('/')
  await page.setInputFiles('[data-testid="file-input"]', 'fixtures/with-prj.zip')
  await expect(page.locator('[data-testid="crs-status"]')).toHaveText('FOUND')
})
```

## Python Environment (for validation)

```bash
# Setup
python -m venv .venv
source .venv/bin/activate  # or .venv\Scripts\activate on Windows
pip install -r requirements.txt

# Validate transforms against pyproj
python scripts/validate_transforms.py

# Generate test fixtures
python scripts/generate_test_fixtures.py
```

## Deployment

- **Platform:** Vercel (free tier)
- **Auto-deploy:** Push to main → deploys automatically
- **Preview:** Every PR gets a preview URL
- **Domain:** Use Vercel subdomain (projection-detector.vercel.app)

```bash
# Manual deploy
vercel --prod

# Or just push to GitHub
git push origin main
```

## Conventions

### Naming
- Components: PascalCase (`FileDropzone.tsx`)
- Hooks: camelCase with `use` prefix (`useFileParser.ts`)
- Utils: camelCase (`coordinateAnalyzer.ts`)
- Tests: Same name + `.test.tsx`

### Git Commits
- Format: `type: description`
- Types: `feat`, `fix`, `test`, `docs`, `refactor`, `chore`
- Example: `feat: add British National Grid to tier 1 CRS`

### Code Style
- Prettier for formatting (auto-runs on save)
- ESLint for linting
- TypeScript strict mode
- No `any` types (use `unknown` + type guards)

## Common Issues

### WASM Loading Errors
Check `vite.config.ts` has correct WASM handling:
```typescript
optimizeDeps: { exclude: ['sql.js'] }
```

### Web Worker Import Errors
Use correct import syntax:
```typescript
new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
```

### Tests Hanging
Ensure workers are terminated in `afterEach`:
```typescript
afterEach(() => worker.terminate())
```

### Map Not Rendering
Import Leaflet CSS:
```typescript
import 'leaflet/dist/leaflet.css'
```

## Resources

- [Vite Docs](https://vitejs.dev/)
- [Vitest Docs](https://vitest.dev/)
- [React Testing Library](https://testing-library.com/react)
- [proj4js](https://github.com/proj4js/proj4js)
- [geotiff.js](https://geotiffjs.github.io/)
- [EPSG.io](https://epsg.io/)

## Emergency Commands

```bash
# Node modules corrupted
rm -rf node_modules && npm install

# TypeScript errors
npm run type-check

# Clear Vite cache
rm -rf node_modules/.vite

# Reset test database
rm -rf coverage
```

---

**Remember:** Always write tests first. Never claim CRS certainty when guessing.
