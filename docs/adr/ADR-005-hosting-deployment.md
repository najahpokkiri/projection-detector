# ADR-005: Hosting and Deployment

**Status:** Superseded by ADR-007; retained as historical 2024 hosting rationale
**Date:** 2024-12-27
**Decision Makers:** Chief Architect

## Context

We need to host a browser-only PWA. The app:
- Has no backend server (all processing in browser)
- Needs to serve static files (HTML, JS, CSS, WASM)
- May need a small serverless function for LLM proxy (optional)
- Must be free (student project)

## Constraints

- **Budget:** $0 (using free tiers)
- **GitHub Student Pack available:** Yes
- **Domain:** Optional (can use platform subdomain)

## Options Considered

| Platform | Static Hosting | Serverless Functions | Free Tier Limits | Best For |
|----------|---------------|---------------------|------------------|----------|
| **Vercel** | Unlimited | 100GB-hrs/month | 100GB bandwidth | React apps |
| **Netlify** | Unlimited | 125k invocations/month | 100GB bandwidth | Static sites |
| **GitHub Pages** | Unlimited | None | Unlimited | Documentation |
| **Cloudflare Pages** | Unlimited | 100k requests/day | Unlimited bandwidth | Performance |

## Decision

**Primary: Vercel** for the main app
**Secondary: Cloudflare Workers** for LLM proxy (if needed)

## Rationale

### Vercel (Main App)
1. **Zero config for Vite/React** - Auto-detects build settings
2. **Preview deployments** - Every PR gets a preview URL
3. **Edge network** - Fast global delivery
4. **GitHub integration** - Auto-deploys on push
5. **Free tier is generous** - 100GB bandwidth, unlimited sites

### Cloudflare Workers (LLM Proxy)
1. **100k requests/day free** - More than enough for dev/demo
2. **Edge execution** - Low latency worldwide
3. **No cold starts** - Unlike Lambda/Vercel functions
4. **Simple deployment** - `wrangler deploy`

### Why Not Others?

- **Netlify:** Equally good, but Vercel has better Vite support
- **GitHub Pages:** No serverless functions if we need LLM proxy
- **Cloudflare Pages:** Great, but Vercel's DX is slightly better for React

## Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                         Users                                │
└─────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────┐
│                    Vercel Edge Network                       │
│  ┌───────────────────────────────────────────────────────┐  │
│  │              Static Assets (CDN)                       │  │
│  │  • HTML, JS, CSS bundles                               │  │
│  │  • WASM files (sql.js)                                 │  │
│  │  • CRS definition JSONs                                │  │
│  └───────────────────────────────────────────────────────┘  │
└─────────────────────────────────────────────────────────────┘
                              │
        ┌─────────────────────┴─────────────────────┐
        │                                           │
        ▼                                           ▼
┌───────────────────┐                   ┌───────────────────┐
│  Browser (Client) │                   │ Cloudflare Worker │
│  • All GIS logic  │ ─── Optional ───▶ │ • LLM API Proxy   │
│  • File parsing   │     AI calls      │ • Rate limiting   │
│  • Transformations│                   │ • Key management  │
└───────────────────┘                   └───────────────────┘
                                                  │
                                                  ▼
                                        ┌───────────────────┐
                                        │ Vertex AI (Gemini)│
                                        └───────────────────┘
```

## Free Tier Limits (More Than Enough)

| Service | Limit | Our Expected Usage |
|---------|-------|-------------------|
| Vercel Hosting | 100GB bandwidth/month | <1GB (static app) |
| Vercel Builds | 6000 min/month | ~50 builds = 100 min |
| Vercel Preview | Unlimited | All PRs |
| CF Workers | 100k requests/day | <1k requests/day |
| CF Workers | 10ms CPU/request | Our proxy ~1ms |

## GitHub Student Pack Benefits

Useful for this project:
- **GitHub Pro** - Unlimited private repos, Actions minutes
- **Namecheap** - Free .me domain for 1 year
- **Heroku** - Not needed (static app)
- **DigitalOcean** - Not needed (no server)
- **JetBrains** - Nice IDEs (optional)

## Deployment Configuration

### vercel.json
```json
{
  "buildCommand": "npm run build",
  "outputDirectory": "dist",
  "framework": "vite",
  "headers": [
    {
      "source": "/(.*)",
      "headers": [
        {
          "key": "Cross-Origin-Opener-Policy",
          "value": "same-origin"
        },
        {
          "key": "Cross-Origin-Embedder-Policy",
          "value": "require-corp"
        }
      ]
    }
  ]
}
```

Note: COOP/COEP headers needed for SharedArrayBuffer (used by some WASM libraries).

### GitHub Actions (Optional)
```yaml
# .github/workflows/deploy.yml
name: Deploy

on:
  push:
    branches: [main]
  pull_request:

jobs:
  deploy:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 20
          cache: 'npm'
      - run: npm ci
      - run: npm run validate
      - run: npm run build
      # Vercel auto-deploys, but this validates first
```

## No Problems Expected

1. **Static site = no server costs** - Everything runs in browser
2. **WASM files are fine** - Vercel serves any file type
3. **Large bundles OK** - Edge CDN handles it
4. **PWA works** - Service worker supported
5. **No CORS issues** - Same-origin for all app resources
6. **LLM proxy optional** - App works fully without AI features

## Potential Issues & Solutions

| Issue | Solution |
|-------|----------|
| Large WASM file (sql.js ~1MB) | Vercel CDN caches aggressively |
| Cold start on CF Worker | Workers have no cold start |
| Bandwidth limit | 100GB is ~100k full page loads |
| Build time | Vite builds are fast (<1 min) |

## Consequences

### Positive
- Zero hosting cost
- Auto-deploys from GitHub
- Preview URLs for PRs
- Global CDN performance
- Easy rollbacks

### Negative
- Vendor lock-in (minor - easy to switch platforms)
- Limited serverless if we need heavy backend later

## Quick Start

```bash
# Install Vercel CLI
npm i -g vercel

# Deploy (first time)
vercel

# Deploy to production
vercel --prod

# Or just push to GitHub - auto-deploys
git push origin main
```

## Related ADRs
- ADR-006: LLM Integration (Cloudflare Worker for proxy)
