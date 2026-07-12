# SEO Improvement Plan — Projection Finder

**Generated:** 2026-03-26
**Last updated:** 2026-07-12
**Data Sources:** Google Search Console (90 days), Bing Webmaster Tools (90 days)
**Goal:** Double organic traffic within 60 days

## Execution Status (as of 2026-07-12)

| Phase | Status | Notes |
|-------|--------|-------|
| 1.1 Shapefile blog title/meta | ✅ Done | Title rewritten to "Find Shapefile Projection — Free .prj Checker & Fixer Tool" |
| 1.2 NAD83 blog title/meta | ✅ Done | Rewritten to "NAD83 vs WGS84: The 1–2 Meter Difference Explained" |
| 1.3 GeoTIFF blog title/meta | ✅ Done | "Find GeoTIFF Projection — Read CRS from Any Raster File (Free Tool)" |
| 1.4 GeoJSON blog title/meta | ✅ Done | "Fix GeoJSON Projection — Why Coordinates Show in the Ocean (Free Fixer)" |
| 1.5 Homepage H1 | ✅ Done | H1 present in App.tsx |
| 2.1 Submit sitemap to Bing | ⚠️ Via IndexNow | IndexNow pinged 2026-07-12 (HTTP 200). Explicit Bing Webmaster API submission needs BING_API_KEY. |
| 2.2 Submit URLs via IndexNow | ✅ Done | `scripts/ping-search-engines.sh` ran 2026-07-12, 14 URLs, HTTP 200 |
| 2.3 Bing "Other Codes" | ✅ Verified | Redirect chain: http→https (308), non-www→www (307). IndexNow key file live (200). |
| 3.1 .prj File blog post | ✅ Done | `/blog/what-is-a-prj-file/` |
| 3.2 CRS Could Not Be Parsed | ✅ Done | `/blog/crs-could-not-be-parsed/` |
| 3.3 GeoTIFF Missing Projection | ✅ Done | `/blog/geotiff-missing-projection/` |
| 3.4 Reproject Shapefiles Online | ✅ Done | `/blog/reproject-shapefiles-online/` |
| 4.1 Cross-links between posts | ✅ Done | All posts link to 2+ related posts |
| 4.2 3-card "Related Guides" section | ✅ Done | All 12 posts converted from `<ul>` to `<div class="related-cards">` card grid (53 cards total). Shapefile post heading normalised "Related Articles"→"Related Guides". CSS added to blog-styles.css section 22. |
| 4.3 Blog index restructuring | ✅ Done | Categorised (File Formats / Common Problems / Datums & Projections), keyword intro, FAQPage schema + visible FAQ. Sitemap lastmod updated. |
| 5.1 Homepage URL consolidation | ✅ Verified | Canonical set to `https://www.projectionfinder.com/`. http→https 308, non-www→www 307 (Vercel default; 308 would need Vercel domain config change). |
| 5.2 FAQ schema on top posts | ✅ Done | All 12 blog posts have FAQPage schema |
| 5.3 dateModified in Article schema | ✅ Done | All 12 blog posts have dateModified |
| 5.4 llms.txt | ✅ Done | `public/llms.txt` present |
| 6.1 Weekly report cron | ⬜ Pending | Not set up |
| 6.2 KPI tracking | ⬜ Ongoing | Manual check via GSC/Bing dashboard |
| 6.3 Monthly content refresh | ⬜ Ongoing | First refresh done 2026-07-12 (blog index) |

---

## Current State Summary

### Traffic (90 days: Dec 25 — Mar 24)

| Engine | Clicks | Impressions | CTR | Avg Position |
|--------|--------|-------------|-----|--------------|
| Google | ~25 | ~900 | ~2.8% | ~10.5 |
| Bing | 20 | 283 | 7.1% | ~5.0 |
| **Combined** | **~45** | **~1,183** | **~3.8%** | — |

### Page Performance (GSC, 90 days)

| Page | Clicks | Impressions | CTR | Avg Pos | Verdict |
|------|--------|-------------|-----|---------|---------|
| Homepage `/` | 25 | 397 | 5.3-13% | 8.7-10.8 | Decent CTR, improve position |
| `/blog/how-to-find-shapefile-projection/` | 1 | **189** | **0.5%** | 10.4 | **CRITICAL — highest impr, worst CTR** |
| `/blog/nad83-vs-wgs84-datum-offset/` | 0 | **112** | **0.0%** | 10.0 | **CRITICAL — zero clicks, page 2** |
| `/blog/how-to-find-geotiff-projection/` | 2 | 68 | 2.9% | 7.2 | Moderate — needs CTR boost |
| `/blog/how-to-find-geojson-projection/` | 1 | 52 | 1.9% | 8.0 | Moderate — needs CTR boost |
| `/blog/convert-wkt-to-epsg-code/` | 3 | 48 | **6.2%** | 7.3 | **BEST performer — double down** |
| `/blog/` | 0 | 8 | 0.0% | 22.0 | Low priority |
| CSV, Excel, Null Island blogs | 0 | 0 | — | — | Not ranking yet |

### Bing Index Status

| Metric | Value | Issue |
|--------|-------|-------|
| Pages in index | **4** | Only 4 of 10 URLs indexed |
| Sitemap submitted | **No** | **No sitemap in Bing at all** |
| Crawl errors | 0 | Clean |
| URL submission quota | 10,000/day | Unused |

### Key Keyword Clusters

| Cluster | Google Pos | Bing Pos | Total Impr | Dedicated Content? |
|---------|-----------|----------|------------|-------------------|
| "projection finder" / "crs finder" | 2.6 / 5.2 | 1.0 / 6.7 | 40 | Homepage (yes) |
| "shapefile projection" variants | 10.4 | 4.0 | 200+ | Blog post (yes) |
| "nad83 vs wgs84" / datum variants | 20.6 | — | 120+ | Blog post (yes) |
| "geotiff projection/crs" | 7.5 | 4.0 | 80+ | Blog post (yes) |
| "geojson crs/projection" | 9.0 | 4.4 | 60+ | Blog post (yes) |
| "wkt to epsg" | 7.3 | — | 48 | Blog post (yes) |
| "prj file" / "what is prj" | 50-60 | 2-6 | 20+ | **No dedicated content** |
| "crs could not be parsed" | — | 8.0 | 11 | **No dedicated content** |
| "geotiff no projection" | 7.5 | — | 11 | **No dedicated content** |
| "reproject shapefiles online" | — | 5.0 | 3 | **No dedicated content** |

---

## Phase 1: Quick Wins (Week 1) — On-Page Optimisation

### 1.1 Fix Shapefile Blog Title & Meta (Priority: CRITICAL)

**Problem:** 189 impressions, 0.5% CTR, position 10.4 — users see it but don't click.

**Current:**
- Title: `How to Find the Projection of a Shapefile (When .prj is Missing or Wrong)`
- Meta: `Complete guide to finding and fixing shapefile projections. Learn how to identify unknown CRS when the .prj file is missing, wrong, or you don't trust it. Free tool included.`

**Proposed:**
- Title: `Find Shapefile Projection — Free .prj Checker & Fixer Tool`
- Meta: `Upload your Shapefile and instantly detect or fix the projection. Works when the .prj is missing, wrong, or corrupt. 100% free, runs in your browser. No signup.`

**Why:** Current title is informational. Proposed title leads with action + "Free" + "Tool" — proven CTR boosters in SERP. Shorter title = less truncation.

### 1.2 Fix NAD83 vs WGS84 Title & Meta (Priority: CRITICAL)

**Problem:** 112 impressions, 0.0% CTR, position 10.0 — appearing but completely ignored.

**Current:**
- Title: `NAD83 vs WGS84: Why Your GIS Data Has a Slight Offset (1-2 Meters)`
- Meta: `Understand the 1-2 meter difference between NAD83 and WGS84 datums...`

**Proposed:**
- Title: `NAD83 vs WGS84 — What's the Difference? (When It Actually Matters)`
- Meta: `The 1-2m offset between NAD83 and WGS84 breaks survey data but not web maps. Quick guide: when to transform, when to ignore, and how to check your data.`

**Why:** Current title answers the question in the SERP (users don't need to click). Proposed title creates curiosity gap with "When It Actually Matters."

### 1.3 Optimise GeoTIFF Blog (Priority: HIGH)

**Current title:** `How to Find the Projection of a GeoTIFF File (Read CRS from Raster)`
**Proposed:** `Find GeoTIFF Projection — Read CRS from Any Raster File (Free Tool)`

### 1.4 Optimise GeoJSON Blog (Priority: HIGH)

**Current title:** `How to Find the Projection of a GeoJSON File (When Coordinates Are Wrong)`
**Proposed:** `Fix GeoJSON Projection — Why Coordinates Show in the Ocean (Free Fixer)`

### 1.5 Homepage H1 Tag

**Problem:** No `<h1>` tag found on the homepage. Add one.
**Proposed H1:** `Detect & Fix Wrong Projections in GIS Files`

---

## Phase 2: Bing Indexing Fix (Week 1) — Technical

### 2.1 Submit Sitemap to Bing (Priority: CRITICAL)

Only 4 of 10 pages are indexed because **no sitemap has been submitted**.

```bash
# Via Bing Webmaster API
ssh openclaw@89.167.96.65
source ~/.openclaw/.env && export BING_API_KEY
python3 -c "
import urllib.request, urllib.parse, json, os
api_key = os.environ['BING_API_KEY']
site = 'https://www.projectionfinder.com/'
base = 'https://ssl.bing.com/webmaster/api.svc/json'
encoded = urllib.parse.quote(site, safe='')
sitemap_url = 'https://www.projectionfinder.com/sitemap.xml'

url = f'{base}/SubmitSitemap?apikey={api_key}&siteUrl={encoded}&sitemapUrl={urllib.parse.quote(sitemap_url, safe=\"\")}'
req = urllib.request.Request(url, method='POST')
resp = urllib.request.urlopen(req, timeout=30)
print(f'Status: {resp.status}')
"
```

### 2.2 Submit All URLs to Bing via API (Priority: HIGH)

Submit all 10 URLs individually for faster indexing:

```bash
# Use the seo-submit-urls.py script on server with SITE_URL override
# Or submit via IndexNow (already set up in ping-search-engines.sh)
cd /Users/najah/Documents/projects/projection-detector
bash scripts/ping-search-engines.sh
```

### 2.3 Investigate Bing "Other Codes" (28 non-2xx in 7 days)

Crawl health shows 28 "other" HTTP codes. Investigate:
- Could be 301/308 redirects from non-www → www (expected, but verify)
- Check if any pages return errors for BingBot specifically
- `curl -sI -H "User-Agent: bingbot" https://www.projectionfinder.com/`

---

## Phase 3: New Content (Weeks 2-3) — Target Untapped Keywords

### 3.1 New Blog Post: "What Is a .prj File? (And How to Read, Fix, or Create One)"

**Target keywords:** prj file, what is prj file, open prj file, prj file missing, projection file
**Combined search signal:** 20+ impressions/week across Google + Bing, position 2-60 (fragmented)
**Why:** Multiple queries about .prj files but no dedicated content. Currently these queries hit the shapefile blog post which isn't optimised for them.

**Outline:**
1. What is a .prj file (WKT format explained)
2. How to open and read one (text editor)
3. Common problems (missing, wrong, corrupt, empty)
4. How to generate a correct .prj (link to Projection Finder tool)
5. FAQ: QGIS, ArcGIS, GDAL approaches
6. CTA: upload to Projection Finder to verify

### 3.2 New Blog Post: "Fix: 'The CRS of a Map Projection Could Not Be Parsed'"

**Target keywords:** the crs of a map projection could not be parsed, crs mismatch, invalid crs
**Bing signal:** 11 impressions at position 8.0 (Bing-only keyword)
**Why:** This is a specific QGIS/GIS error message. Error-message blog posts convert extremely well because users are actively searching for solutions.

**Outline:**
1. What causes this error (corrupt WKT, unsupported CRS, encoding issues)
2. Step-by-step fixes (QGIS, ArcGIS, command-line)
3. How to verify and replace the CRS
4. CTA: use Projection Finder to detect the correct CRS

### 3.3 New Blog Post: "GeoTIFF Missing Projection — How to Find and Fix It"

**Target keywords:** geotiff with no projection information, geotiff no crs, geotiff missing projection
**Google signal:** 11 impressions at position 7.5 (new keyword, Google-only)
**Why:** Existing geotiff blog focuses on reading CRS, not on the "missing" case. Dedicated troubleshooting content for this specific problem.

### 3.4 New Blog Post: "Reproject Shapefiles Online — Free Browser Tool"

**Target keywords:** reproject shapefiles online, online shapefile reprojection, change shapefile crs
**Bing signal:** 3 impressions at position 5.0
**Why:** This is a feature-request keyword. Even if the tool doesn't reproject yet, a guide showing how to detect + fix + reproject using QGIS/ogr2ogr with Projection Finder as step 1 captures this intent.

---

## Phase 4: Internal Linking & Structure (Week 2)

### 4.1 Add Cross-Links Between All Blog Posts

Every blog post should link to at least 2 other related posts:

| From | Link To |
|------|---------|
| Shapefile → | GeoJSON, CSV, .prj file (new), WKT-to-EPSG |
| GeoJSON → | Shapefile, GeoTIFF, Null Island |
| GeoTIFF → | Shapefile, GeoTIFF Missing (new) |
| NAD83 vs WGS84 → | Shapefile, GeoJSON, Homepage tool |
| WKT to EPSG → | Shapefile, .prj file (new) |
| CSV → | Excel, GeoJSON |
| Each post → Homepage tool CTA |

### 4.2 Add "Related Posts" Section to Blog Template

At the bottom of each blog post, add a 3-card "Related Guides" section linking to other posts. This increases pages/session and distributes link equity.

### 4.3 Blog Index Page Improvement

The blog index (`/blog/`) ranks at position 22. Improve it:
- Add a brief intro paragraph with target keywords
- Structure posts by category (File Formats, Common Problems, Datums & Projections)
- Add FAQ schema

---

## Phase 5: Technical SEO (Week 3)

### 5.1 Fix Duplicate Homepage URLs in GSC

GSC shows traffic split between:
- `https://www.projectionfinder.com/` (7 clicks, 54 impr)
- `/` (18 clicks, 341 impr)
- `http://projectionfinder.com/` (0 clicks, 3 impr)

These should consolidate. Verify:
- Canonical tag points to `https://www.projectionfinder.com/`
- All internal links use the canonical URL
- Redirect chain: `http://` → `https://www.` (308, not 307)

### 5.2 Add FAQ Schema to Top Blog Posts

Add `FAQPage` structured data to:
1. Shapefile projection post (highest impressions)
2. NAD83 vs WGS84 post
3. GeoTIFF post

FAQ schema can earn rich results and increase SERP real estate.

### 5.3 Add `dateModified` to All Blog Posts

Update `dateModified` in Article schema to signal freshness. Google favours recently updated content for "how to" queries.

### 5.4 Verify `llms.txt` and AI Crawler Access

Already done per CLAUDE.md, but verify monthly as AI search grows.

---

## Phase 6: Ongoing Monitoring

### 6.1 Set Up Weekly Report Cron

```bash
# On server, run weekly report every Monday at 8am
# Add to crontab or systemd timer
SITE_URL=https://projectionfinder.com python3 ~/.openclaw/scripts/seo-weekly-report.py --days 7 --output ~/reports/projectionfinder-$(date +%Y%m%d).md
```

### 6.2 Track These KPIs Weekly

| KPI | Current | 30-Day Target | 60-Day Target |
|-----|---------|---------------|---------------|
| GSC Clicks/week | ~4 | 15 | 30 |
| GSC Impressions/week | ~150 | 400 | 800 |
| Avg CTR | 2.8% | 5% | 7% |
| Pages indexed (Google) | 9 | 10 | 12+ |
| Pages indexed (Bing) | 4 | 10 | 12+ |
| Avg Position (top posts) | 10.4 | 7 | 5 |
| Blog posts published | 8 | 10 | 12 |

### 6.3 Monthly Content Refresh

Re-check top 5 posts monthly:
- Update `dateModified`
- Add new FAQs based on search query data
- Refresh any outdated tool instructions
- Add internal links to new posts

---

## Execution Priority (Ordered by Impact/Effort)

| # | Action | Impact | Effort | Week |
|---|--------|--------|--------|------|
| 1 | Submit sitemap to Bing | HIGH | 5 min | 1 |
| 2 | Submit all URLs via IndexNow | HIGH | 5 min | 1 |
| 3 | Rewrite shapefile blog title/meta | HIGH | 15 min | 1 |
| 4 | Rewrite NAD83 blog title/meta | HIGH | 15 min | 1 |
| 5 | Add H1 to homepage | MED | 5 min | 1 |
| 6 | Rewrite geotiff + geojson titles | MED | 15 min | 1 |
| 7 | Add cross-links to all posts | MED | 1 hr | 1 |
| 8 | Write ".prj File" blog post | HIGH | 2 hrs | 2 |
| 9 | Write "CRS Could Not Be Parsed" post | MED | 2 hrs | 2 |
| 10 | Write "GeoTIFF Missing Projection" post | MED | 2 hrs | 2 |
| 11 | Add FAQ schema to top 3 posts | MED | 1 hr | 2 |
| 12 | Fix homepage URL consolidation | MED | 30 min | 2 |
| 13 | Write "Reproject Online" post | LOW | 2 hrs | 3 |
| 14 | Blog index restructure | LOW | 1 hr | 3 |
| 15 | Set up weekly report cron | LOW | 15 min | 3 |

---

## SEO Skill Updates Made

Updated `/Users/najah/.claude/skills/seo/SKILL.md` with:
- Server-based GSC/Bing access (recommended approach)
- Service account email: `vertex-search-agent@openclaw-search-axis.iam.gserviceaccount.com`
- Bing API key location and env var names
- Scripts available on server
- Known limitation: gcloud CLI can't do webmasters scope (documented root cause)

## GSC Service Account Setup Done

Added `vertex-search-agent@openclaw-search-axis.iam.gserviceaccount.com` as Restricted user to `projectionfinder.com` in GSC (completed 2026-03-26).
