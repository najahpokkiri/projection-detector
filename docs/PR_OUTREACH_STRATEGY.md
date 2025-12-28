# Projection Finder - Community Outreach Strategy

**Website:** https://projectionfinder.com
**Target Audience:** GIS professionals, developers, data analysts
**Goal:** Organic traffic through helpful community engagement

---

## Problems Our Tool Solves

1. **Missing .prj file** - "What projection is my shapefile?"
2. **Unknown CRS in GeoTIFF** - Embedded projection not readable
3. **Coordinate confusion** - Meters vs degrees, wrong EPSG assumed
4. **WKT to EPSG conversion** - Need the code from WKT string
5. **CSV/Excel coordinates** - What CRS are these lat/lon values?
6. **GeoJSON projection issues** - Data doesn't align on map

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

**Comment Template (adapt to context):**
```
I've run into this exact issue before! When a shapefile is missing the .prj file,
you can sometimes figure out the projection by analyzing the coordinate ranges.

If coordinates are small decimals (-180 to 180, -90 to 90), it's likely geographic
(WGS84/EPSG:4326). If they're large numbers (hundreds of thousands), it's projected.

There's a free tool at projectionfinder.com that can analyze your file and suggest
likely projections based on the coordinate patterns. Might save you some time
compared to trial-and-error in QGIS.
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

**Answer Template:**
```
To identify an unknown projection:

1. **Check coordinate ranges:**
   - Lat/lon degrees: X in [-180, 180], Y in [-90, 90] → Likely EPSG:4326 (WGS84)
   - Large numbers (100,000+) → Projected CRS (UTM, State Plane, etc.)

2. **Look for regional clues:**
   - UK data with 6-digit eastings → British National Grid (EPSG:27700)
   - European data with 6-7 digit coords → UTM zones or national grids

3. **Try transformation testing:**
   - Reproject assuming different CRS and see which aligns with known locations

For automated detection, tools like [Projection Finder](https://projectionfinder.com)
can analyze coordinate patterns and suggest likely CRS candidates.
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

### High-Priority (Recent, Unanswered or Low-Quality Answers)

**GIS Stack Exchange:**
1. "How to identify the projection of a shapefile with no .prj?"
2. "Determining CRS from coordinate values alone"
3. "What EPSG code matches this WKT?"
4. "Shapefile coordinates don't match - projection issue?"
5. "How to detect projection of CSV coordinates"

**Reddit r/gis:**
1. Weekly help threads - Answer projection questions
2. "Beginner" flair posts about CRS confusion
3. Rant posts about projection problems (commiserate + offer solution)

### Medium-Priority (Older but High Traffic)

- Canonical questions that get linked often
- Top Google results for projection queries
- Popular tutorials missing good tooling recommendations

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
