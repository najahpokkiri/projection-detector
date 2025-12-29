# Projection Finder

> Browser-only tool for detecting CRS/projections in GIS files. Live at [projectionfinder.com](https://projectionfinder.com)
>
> A free tool by [Axis Spatial](https://axisspatial.com) - B2B Geospatial Consultancy

## The Problem We Solve

GIS professionals frequently encounter **CRS (Coordinate Reference System) problems** that break their workflows:

| Problem | Example | How Projection Finder Helps |
|---------|---------|----------------------------|
| **Wrong/incorrect CRS metadata** | .prj file exists but has wrong projection | Verify by previewing on map, generate correct .prj |
| **GeoJSON mislabeled as WGS84** | Projected coordinates but claims WGS84 per spec | Detect coordinate patterns, suggest actual CRS |
| **Corrupted/empty .prj files** | File exists but is 0 bytes or malformed | Extract CRS from coordinates, generate valid .prj |
| **GeoTIFF with bad embedded CRS** | Metadata exists but is wrong | Verify extent on map, identify likely CRS |
| **Legacy data, undocumented projections** | Old data with no CRS info | Rank candidates with confidence scores |
| **Software assigning wrong defaults** | Tool defaults to previous CRS | Independent verification without desktop GIS |

**Key insight:** The problem is NOT just "missing .prj files" - the .prj often EXISTS but contains WRONG information. Projection Finder helps users verify CRS is correct and fix it when it's not.

## Quick Reference

| Command | Description |
|---------|-------------|
| `npm run dev` | Start dev server (localhost:5173) |
| `npm run validate` | Full validation (format + lint + types + tests) |
| `npm run build` | Production build |

## Key Principle

**Never claim certainty when CRS is missing.** Always show:
- `FOUND` - CRS extracted from metadata (deterministic)
- `GUESSED` - CRS inferred from coordinates (heuristic)
- `UNKNOWN` - Cannot determine, user must select

---

## Documentation Index

| Document | Purpose |
|----------|---------|
| [FIXES_TRACKER.md](./FIXES_TRACKER.md) | Bug fixes and QA improvements |
| [SEO_IMPLEMENTATION.md](./SEO_IMPLEMENTATION.md) | SEO tasks and feature roadmap |
| [docs/PRD.md](./docs/PRD.md) | Product requirements |
| [docs/adr/](./docs/adr/) | Architecture decision records |
| [docs/BLOG_STYLE_GUIDE.md](./docs/BLOG_STYLE_GUIDE.md) | Blog design system documentation |

---

## Blog System

All blog posts at `/public/blog/` use a shared external stylesheet.

| File | Purpose |
|------|---------|
| `/public/blog/blog-styles.css` | Shared CSS for all blog posts |
| `/docs/BLOG_STYLE_GUIDE.md` | Design tokens, typography, components |

**Typography:**
- Headlines: Instrument Serif (editorial)
- Body: Source Sans 3 (readable)
- UI/Subheads: DM Sans (geometric)
- Code: JetBrains Mono

**Key Design Elements:**
- H2 headings have teal left accent bar
- Code blocks have gradient rainbow top border
- CTA boxes have decorative globe pattern
- Tables have rounded corners + hover highlighting

**Adding a New Blog Post:**
1. Create `/public/blog/[slug]/index.html`
2. Add `<link rel="stylesheet" href="/blog/blog-styles.css">` in head
3. Add to `/public/sitemap.xml`
4. Add card to `/public/blog/index.html`

---

## Claude Code Configuration

### Slash Commands

| Command | Description |
|---------|-------------|
| `/validate` | Run full validation pipeline |
| `/tdd` | Start TDD cycle for a feature |
| `/auto-tdd` | Autonomous TDD loop until tests pass |
| `/test-watch` | Start Vitest in watch mode |
| `/e2e` | Run Playwright E2E tests |
| `/build-preview` | Build and preview production |
| `/gis-validate` | Validate transforms with Python |
| `/deploy` | Deploy to Vercel |

### Skills

| Skill | Description |
|-------|-------------|
| `react-patterns` | Production-grade React components |
| `tdd-workflow` | Test-Driven Development patterns |
| `gis-detection` | GIS parsing and CRS detection logic |

### Hooks

| Hook | Trigger | Action |
|------|---------|--------|
| `protect-files.js` | Before Edit/Write | Prevents edits to protected files |
| `auto-test.js` | After Edit/Write | Runs relevant tests automatically |
| `autonomous-stop.js` | Loop detection | Stops runaway processes |

### Permissions

**Allowed:**
- npm/node commands, git operations, Python
- Edit: `src/`, `e2e/`, `docs/`, `scripts/`, `.claude/`
- Read/Search: All files

**Denied:**
- `rm -rf`, `git reset --hard`, `sudo`
- Edit: `.env*`, `package-lock.json`

---

## Tech Stack

| Layer | Technology |
|-------|------------|
| Framework | React 18 + TypeScript |
| Build | Vite 5 |
| Styling | Tailwind CSS |
| Testing | Vitest + Playwright |
| Map | Leaflet + react-leaflet |
| GIS Parsing | shpjs, geotiff.js, proj4 |
| Hosting | Vercel |

---

## File Structure

```
src/
├── components/
│   ├── common/       # Toast, shared UI
│   └── features/     # FileDropzone, CRSDisplay, MapPreview
├── services/
│   ├── parsers/      # Shapefile, GeoTIFF, GeoJSON, CSV
│   └── detection/    # Coordinate analysis
├── crs/              # EPSG registry
├── hooks/            # useFileParser
└── types/            # TypeScript definitions

.claude/
├── settings.json     # Permissions & hooks config
├── commands/         # Slash command definitions
├── skills/           # Skill definitions
└── hooks/            # Hook scripts
```

---

## CRS Detection Flow

```
File → Parse → Has CRS metadata?
                    │
        ┌───────────┴───────────┐
        YES                     NO
        │                       │
   Status: FOUND          Analyze coordinates
        │                       │
   Return EPSG            Rank candidates
                                │
                          Status: GUESSED
```

---

## Conventions

- **Components**: PascalCase (`FileDropzone.tsx`)
- **Hooks**: camelCase with `use` prefix (`useFileParser.ts`)
- **Tests**: Same name + `.test.tsx`
- **Commits**: `type: description` (feat, fix, test, docs, refactor)

---

## External AI Consultation

When needing design advice, UX recommendations, or a second opinion:
- Use the `/gemini3` skill with `gemini-3-pro-preview` model
- Do NOT use `mcp__gemini-cli__ask-gemini` directly - use the Skill tool instead

---

## Emergency Commands

```bash
rm -rf node_modules && npm install  # Reset node_modules
rm -rf node_modules/.vite           # Clear Vite cache
npm run type-check                  # Check TypeScript
```
