# Projection Finder - Community Outreach Strategy

**Website:** https://projectionfinder.com
**Target Audience:** GIS professionals, developers, data analysts
**Goal:** Organic traffic through helpful community engagement

---

## Problems Our Tool Solves

### Primary Problems (Updated Dec 2024)
1. **Wrong/incorrect projection** - .prj file exists but has wrong CRS info
2. **Data showing in wrong location** - Coordinates don't align on map
3. **GeoJSON with projected coordinates** - Mislabeled as WGS84 but actually UTM/State Plane
4. **Verify CRS is correct** - Quick sanity check before using data

### Secondary Problems
5. **Missing .prj file** - "What projection is my shapefile?"
6. **Unknown CRS in GeoTIFF** - Embedded projection not readable
7. **Coordinate confusion** - Meters vs degrees, wrong EPSG assumed
8. **WKT to EPSG conversion** - Need the code from WKT string
9. **CSV/Excel coordinates** - What CRS are these lat/lon values?

---

## Platform Strategy

### Reddit

**Subreddits to monitor:**
- r/gis (146k members) - Primary target
- r/QGIS (32k members) - Open source GIS users
- r/ArcGIS (18k members) - Esri users
- r/geospatial (15k members) - General geospatial
- r/learnpython (with GIS questions)
- r/datascience (when GIS-related)

**Account Strategy:**
- **Option A: Personal account** - More authentic, builds your reputation
- **Option B: Throwaway** - Less traceable but looks spammy
- **Recommendation:** Use personal account. Be genuinely helpful first, mention tool naturally.

**Comment Templates (adapt to context):**

**For "wrong location" issues:**
```
This is often caused by the .prj file having incorrect projection info, not just
missing. Before you reproject, it's worth verifying what CRS the data is actually in.

If you upload the file to projectionfinder.com, it'll show the CRS metadata AND
preview on a map so you can immediately see if the projection is correct or wrong.
Saved me a lot of trial-and-error.
```

**For "missing .prj" issues:**
```
When a shapefile is missing the .prj file, you can often figure out the projection
by analyzing the coordinate ranges:

- Small decimals (-180 to 180, -90 to 90) → likely WGS84/EPSG:4326
- Large numbers (hundreds of thousands) → likely projected (UTM, State Plane, etc.)

There's a free tool at projectionfinder.com that analyzes coordinate patterns and
suggests likely projections. It also previews on a map so you can verify before
committing. Beats the trial-and-error approach in QGIS.
```

**For GeoJSON issues:**
```
GeoJSON is supposed to be WGS84 per the spec, but lots of tools export projected
coordinates anyway. If your coordinates are in meters, it's probably UTM or a
national grid mislabeled as WGS84.

projectionfinder.com can detect this - it'll show your data on a map and if it
appears off the coast of Africa (0,0), you know the CRS is wrong. It'll also
suggest what the actual CRS likely is.
```

### Stack Exchange / GIS Stack Exchange

**Site:** https://gis.stackexchange.com

**Account Strategy:**
- **Must use real account** - Stack Exchange tracks and bans promotional accounts
- Build reputation by answering questions WITHOUT promoting tool first
- After ~100 rep, can include links naturally in answers
- **Important:** Answer must be complete without the link; link is supplementary

**Search queries for relevant questions:**
- `shapefile missing prj`
- `unknown projection shapefile`
- `detect CRS coordinate`
- `what projection are my coordinates`
- `identify EPSG from coordinates`
- `GeoTIFF projection unknown`
- `WKT to EPSG`
- `CSV coordinates projection`

**Answer Template (for wrong/unknown projection):**
```
The issue is often that the .prj file exists but has *incorrect* projection info,
not just missing. Here's how to diagnose:

1. **Verify current CRS visually:**
   - Preview the data on a basemap to see if it appears in the expected location
   - If it shows at (0,0) off Africa's coast, coordinates are likely in a projected CRS
   - If it's in the wrong country, the CRS definition is probably wrong

2. **Check coordinate ranges for clues:**
   - Lat/lon degrees: X in [-180, 180], Y in [-90, 90] → Geographic CRS (WGS84/NAD83)
   - Large numbers (100,000+) → Projected CRS (UTM, State Plane, national grids)

3. **Regional patterns:**
   - UK with 6-digit eastings → British National Grid (EPSG:27700)
   - US with 6-7 digit coords → State Plane or UTM zones
   - European 6-7 digit → UTM or national grids

4. **Tools that help:**
   - [Projection Finder](https://projectionfinder.com) - analyzes file and previews on map
   - QGIS Find Projection Tool - tests against reference area
   - [ProjPicker](https://projpicker.readthedocs.io/) - command-line tool

The key is verifying visually *before* reprojecting, since projecting with the
wrong source CRS makes things worse.
```

---

## Search Queries to Find Posts

### Reddit Search
```
site:reddit.com "shapefile" "projection" "unknown"
site:reddit.com "prj file" "missing"
site:reddit.com "what projection" shapefile
site:reddit.com "EPSG" "identify" coordinates
site:reddit.com "GeoTIFF" "projection" "unknown"
site:reddit.com "coordinates" "wrong" "projection"
site:reddit.com/r/gis "projection" "help"
site:reddit.com/r/QGIS "CRS" "unknown"
```

### GIS Stack Exchange Search
```
site:gis.stackexchange.com shapefile unknown projection
site:gis.stackexchange.com identify CRS from coordinates
site:gis.stackexchange.com missing prj file
site:gis.stackexchange.com detect EPSG coordinates
site:gis.stackexchange.com WKT to EPSG
site:gis.stackexchange.com GeoTIFF projection
```

### Google Search (for forums/blogs)
```
"what projection is my shapefile" -site:esri.com
"missing prj file" forum
"identify projection from coordinates" help
"unknown CRS" shapefile forum
```

---

## Target Posts to Comment On

### Esri Community (High Traffic, Recent)

| Post | Problem | Status | Comment Strategy |
|------|---------|--------|------------------|
| [Shapefile won't project](https://community.esri.com/t5/arcgis-pro-questions/shapefile-won-t-project/td-p/1376656) | Shapefile displays in wrong place after projecting | Solved | Suggest verification tool before projecting |
| [Please help, Wrong Projection??](https://community.esri.com/t5/data-management-questions/please-help-wrong-projection/td-p/32109) | Data in wrong location, CRS confusion | Solved | Alternative to trial-and-error |
| [Shapefile Is In Same Place After Projecting](https://community.esri.com/t5/arcgis-pro-questions/shapefile-is-in-same-place-after-projecting/td-p/1388881) | Projecting doesn't move data to correct location | Open | Define vs Project confusion |
| [Shapefiles projecting incorrectly with local coords](https://community.esri.com/t5/arcgis-pro-questions/shapefiles-projecting-incorrectly-with-local/td-p/1068908) | Local coordinate system issues | Open | Suggest identification before fixing |
| [Layer's don't match / Wrong Projection?](https://community.esri.com/t5/data-management-questions/layer-s-don-t-match-wrong-projection/td-p/29975) | Layers misaligned due to CRS mismatch | Solved | Verification workflow |
| [Shapefile not overlaying with other layers](https://community.esri.com/t5/coordinate-reference-systems-questions/shapefile-not-overlaying-with-other-layers-even/td-p/829563) | Same projection but not aligning | Open | Datum/CRS verification |
| [Reassigning Projection and/or GCS](https://community.esri.com/t5/arcgis-pro-questions/reassigning-projection-and-or-gcs/td-p/1401242) | Need to fix incorrect CRS definition | Solved | Define Projection alternative |
| [Adding projection for shapefile with unknown CRS](https://community.esri.com/t5/arcgis-mapping-and-charting-questions/i-am-trying-to-add-a-projection-for-a-shapefile/td-p/65615) | Unknown CRS, need to identify | Open | Direct tool recommendation |

### GitHub Issues (Developer Audience)

| Repository | Issue | Problem | Comment Strategy |
|------------|-------|---------|------------------|
| [r-spatial/sf #449](https://github.com/r-spatial/sf/issues/449) | GeoJSON projection read incorrectly as WGS84 | GeoJSON CRS interpretation | Mention common GeoJSON CRS issues |
| [mbloch/mapshaper #377](https://github.com/mbloch/mapshaper/issues/377) | Missing CRS field in GeoJSON export | GeoJSON export loses CRS | Alternative verification |
| [calvinmetcalf/shapefile-js #62](https://github.com/calvinmetcalf/shapefile-js/issues/62) | Geometry in original projection | Shapefile.js projection handling | Complementary tool |
| [geopandas/geopandas #1027](https://github.com/geopandas/geopandas/issues/1027) | Auto-reproject to WGS84 for GeoJSON | GeoJSON CRS conventions | Verification before export |
| [qgis/QGIS #58173](https://github.com/qgis/QGIS/issues/58173) | Add CRS to GeoJSON when not CRS84 | GeoJSON CRS handling | Related discussion |
| [mbloch/mapshaper #430](https://github.com/mbloch/mapshaper/issues/430) | Output .prj always same WKT string | Wrong .prj generation | Verification tool |
| [qgis/QGIS #35301](https://github.com/qgis/QGIS/issues/35301) | No PRJ written to shapefile | Missing .prj on export | Pre-export verification |

### GIS Stack Exchange (Canonical Questions)

| Question | Views | Problem | Comment Strategy |
|----------|-------|---------|------------------|
| [Identifying Coordinate System of Shapefile when Unknown](https://gis.stackexchange.com/questions/7839) | High | Classic "unknown projection" question | Add as alternative method |
| Search: `shapefile unknown projection` | - | Various similar questions | Monitor for new questions |
| Search: `GeoJSON wrong coordinates` | - | Projected coords in GeoJSON | Add verification step |
| Search: `prj file incorrect` | - | Wrong .prj content | Verification before fixing |

### Helpful Resources (Link in Comments)

| Resource | URL | When to Reference |
|----------|-----|-------------------|
| I Hate Coordinate Systems | https://ihatecoordinatesystems.com/ | Commiserate + offer solution |
| ArcGIS: Fix data wrong place | https://learn.arcgis.com/en/projects/fix-data-when-it-appears-in-the-wrong-place/ | After suggesting verification |
| Mapscaping: Identifying CRS | https://mapscaping.com/identifying-coordinate-systems-for-shapefiles/ | General education |
| ProjPicker Docs | https://projpicker.readthedocs.io/en/latest/usage_examples/finding_missing_projection.html | Compare tools |

### Reddit r/gis Targets

| Type | Strategy |
|------|----------|
| Weekly help threads | Answer projection questions, mention tool naturally |
| "Beginner" flair posts | Educational + tool recommendation |
| Rant posts about projections | Commiserate + "here's something that helped me" |
| Search: `wrong location shapefile` | Direct problem our tool solves |
| Search: `CRS confusion QGIS` | Verification workflow suggestion |

---

## LLM SEO & Featured Snippets Strategy

### Getting Featured in LLM Search (ChatGPT, Perplexity, Claude)

**Key Insights (Dec 2024 Research):**

1. **Optimize for Bing** - ChatGPT uses Bing for web search, not Google
   - Submit sitemap to Bing Webmaster Tools
   - Bing favors exact-match keywords in titles
   - Ensure proper `robots.txt` allows Bing crawlers

2. **Allow AI Crawlers** - Add to `robots.txt`:
   ```
   User-agent: OAI-SearchBot
   Allow: /

   User-agent: anthropic-ai
   Allow: /

   User-agent: PerplexityBot
   Allow: /
   ```

3. **Structured Content**
   - Use clear H2/H3 hierarchy with question-format headings
   - FAQ sections are pulled directly by ChatGPT
   - Direct, concise answers (40-60 words) at start of sections
   - HowTo schema for procedural content

4. **Unique Data & Authority**
   - Original research, statistics, and data get cited more
   - Authoritative sources on niche topics get priority
   - Internal linking to related content builds topical authority

5. **Schema Markup** - Implemented in all blog posts:
   - `FAQPage` - Questions pulled by LLMs for Q&A
   - `Article` - Publication metadata
   - `HowTo` - Step-by-step procedures
   - `BreadcrumbList` - Site navigation context

### Google Featured Snippets

**Optimization Tactics:**

1. **Answer Boxes (Paragraph Snippets)**
   - Put 40-60 word direct answer after question heading
   - Start with "X is..." or "To do X, you need to..."
   - Use bold for key terms

2. **List Snippets**
   - Numbered lists for "how to" queries (5-8 steps)
   - Bullet points for "types of" or "examples of" queries
   - H2 as question, immediate list follows

3. **Table Snippets**
   - Comparison tables with clear headers
   - Use HTML tables, not images
   - Keep rows concise

4. **Question-Based Headings** - Match search queries:
   - "How to find the projection of a shapefile"
   - "Why is my GIS data showing at 0,0"
   - "What is the difference between NAD83 and WGS84"

### Twitter/X Marketing

**Best Practices for Engagement:**

1. **Timing**
   - First 30 minutes critical for algorithm boost
   - Tweet when GIS professionals are active (8-10 AM, 12-1 PM)

2. **Format**
   - Threads get 60% more profile visits than single tweets
   - Media (images/GIFs) get 2-3x engagement
   - 71-100 characters optimal for replies/engagement
   - Use line breaks for readability

3. **Content Strategy**
   - Lead with problem: "Shapefile appearing in the wrong place?"
   - Share before/after screenshots
   - Use relevant hashtags: #GIS #QGIS #geospatial #mapping

4. **Thread Template:**
   ```
   1/5 Ever uploaded a shapefile only to find it appearing in the ocean? 🗺️

   Here's what's actually happening (and how to fix it) 🧵

   2/5 The problem isn't usually that the .prj file is MISSING...
   it's that the .prj file is WRONG.

   3/5 [Image: data at 0,0 coordinates]
   This is called "Null Island" - your data lands here when
   projected coordinates get interpreted as lat/lon.

   4/5 Before reprojecting, you need to IDENTIFY the real CRS.
   Look at the coordinate ranges:
   - Small decimals = degrees
   - Large numbers = meters/feet

   5/5 We built a free tool to help: projectionfinder.com
   Drop your file, see it on a map, and identify the real CRS.
   ```

### Blog Post SEO Checklist

Applied to all 8 blog posts:

- [ ] Title includes primary keyword
- [ ] Meta description 150-160 chars with keyword
- [ ] H1 matches title (single H1 per page)
- [ ] Question-format H2s for featured snippets
- [ ] 40-60 word direct answers after each H2
- [ ] FAQ section with 5+ questions
- [ ] FAQPage schema markup
- [ ] Article schema with author, dates
- [ ] HowTo schema for procedural content
- [ ] Internal links to main tool
- [ ] External links to authoritative sources (QGIS, ArcGIS docs)
- [ ] Alt text on all images
- [ ] Canonical URL set
- [ ] Open Graph tags for social sharing

### Target Keywords by Post

| Post | Primary Keyword | Search Volume |
|------|-----------------|---------------|
| Shapefile projection | how to find shapefile projection | High |
| GeoJSON projection | geojson wrong projection | Medium |
| CSV coordinates | csv file coordinates projection | Medium |
| Excel coordinates | excel lat lon projection | Medium |
| GeoTIFF projection | geotiff projection unknown | Medium |
| WKT to EPSG | convert wkt to epsg | High |
| Null Island 0,0 | gis data showing at 0 0 | Medium |
| NAD83 vs WGS84 | nad83 vs wgs84 difference | High |

---

## Engagement Rules

### DO:
- Be genuinely helpful first
- Provide complete answers that work without the tool
- Mention tool as "one option" among others
- Engage in follow-up discussion
- Upvote other good answers
- Wait before commenting (don't appear immediately)
- Use different approaches for different posts

### DON'T:
- Copy-paste identical responses
- Only comment to promote
- Ignore the actual question
- Spam multiple posts in short time
- Create fake accounts to upvote
- Argue if someone criticizes the tool

---

## Tracking

| Platform | Post URL | Date | Comment | Response |
|----------|----------|------|---------|----------|
| Reddit r/gis | [link] | YYYY-MM-DD | [summary] | [upvotes/replies] |
| GIS SE | [link] | YYYY-MM-DD | [summary] | [upvotes/accepted] |

---

## Content Calendar

**Week 1:**
- [ ] Search and bookmark 10-15 relevant posts
- [ ] Answer 3-5 Stack Exchange questions (no promotion yet)
- [ ] Comment on 2-3 Reddit posts helpfully

**Week 2:**
- [ ] Follow up on Week 1 engagement
- [ ] Answer 3-5 more SE questions (can include tool mention now)
- [ ] Comment on 2-3 more Reddit posts

**Ongoing:**
- Set up Google Alerts for: "shapefile projection unknown", "missing prj file"
- Check r/gis weekly help thread every week
- Monitor GIS Stack Exchange "projection" tag

---

## Account Recommendations

### Reddit
**Recommendation: Use personal account (najah or similar)**
- Pros: Authentic, builds reputation, not suspicious
- Cons: Linked to identity
- Alternative: Create "AxisSpatialDev" branded account (transparent about affiliation)

### Stack Exchange
**Recommendation: Use real identity account**
- Required by TOS for promotional content
- Build rep through genuine answers first
- Disclose affiliation when mentioning own tool

---

## Sample Posts to Find (Action Items)

Use Chrome extension to search these and save links:

1. **Reddit Search:** `site:reddit.com/r/gis projection unknown`
2. **Reddit Search:** `site:reddit.com/r/QGIS missing prj`
3. **GIS SE Search:** `site:gis.stackexchange.com identify projection coordinates`
4. **GIS SE Search:** `site:gis.stackexchange.com shapefile no prj`
5. **Google:** `"what projection" shapefile forum`

---

## Next Steps

1. [ ] Review this document
2. [ ] Decide on account strategy (personal vs branded)
3. [ ] Use Chrome extension to find and bookmark target posts
4. [ ] Start with 2-3 genuine helpful comments (no links)
5. [ ] Gradually introduce tool mentions in subsequent posts
6. [ ] Track engagement in table above
