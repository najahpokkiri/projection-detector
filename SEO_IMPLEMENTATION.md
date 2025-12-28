# SEO Implementation Tracker

Based on consultations with Gemini 2.5 Pro and Gemini 3 Pro Preview (as $500K SEO consultants for geospatial domain).

## Domain Strategy
- **Primary:** projectionfinder.com
- **Redirects:** findmyprojection.com, whatcrs.com (with UTM tracking)

---

## Implementation Checklist

### 1. Meta & Technical SEO
- [ ] Update canonical URL to projectionfinder.com
- [ ] Update sitemap.xml with projectionfinder.com
- [ ] Update robots.txt
- [ ] Add Schema.org SoftwareApplication markup (enhanced)
- [ ] Ensure H1 is "Projection Finder"
- [ ] Add H2s for each file type (Shapefile, GeoTIFF, GeoJSON, CSV)

### 2. On-Page Content (Critical)
- [ ] Add "A free tool by Axis Spatial" with link
- [ ] Add FAQ section below the tool
- [ ] Add "How it works" brief explanation
- [ ] Add privacy/security statement prominently ("Files never leave your browser")
- [ ] Include both "projection" AND "CRS" terminology in content

### 3. Target Keywords in Content
- [ ] "Find projection of shapefile"
- [ ] "Missing .prj file"
- [ ] "Detect GeoTIFF projection"
- [ ] "EPSG code finder"
- [ ] "Unknown coordinate system"
- [ ] "Coordinate Reference System (CRS)"

### 4. Feature Enhancements for SEO Value
- [ ] Output EPSG code prominently
- [ ] Output WKT string (already done)
- [ ] Add "Download .prj file" feature (already done)
- [ ] Position as "pre-step to epsg.io"

### 5. Footer & Branding
- [ ] Add "By Axis Spatial" link in footer
- [ ] Add link to epsg.io for "Learn more about this CRS"

---

## Detailed SEO Tasks

### Task 1: Update Canonical URLs
Files: index.html, sitemap.xml
Change: findmyprojection.com → projectionfinder.com

### Task 2: Add Axis Spatial Branding
Location: Header or footer
Content: "A free tool by Axis Spatial" with link to axisspatial.com

### Task 3: Add FAQ Section
Location: Below the main tool on homepage
Questions to include:
- What is a .prj file?
- Which file types are supported?
- Is my data secure?
- How does projection detection work?
- What is an EPSG code?

### Task 4: Add "How It Works" Section
Location: Below dropzone or in about section
Content: Brief explanation of client-side processing, coordinate analysis, EPSG matching

### Task 5: Enhance Security Messaging
Location: Multiple places (dropzone, footer)
Content: "100% browser-based • Files never leave your device • No server upload"

### Task 6: Add File-Type Specific H2s
Location: Below main H1
Content: Subheadings for each file type to capture specific queries

### Task 7: Bridge CRS and Projection Terminology
Location: Throughout content
Strategy: Use "projection" in user-facing copy, "CRS" in technical contexts

### Task 8: Add epsg.io Integration Link
Location: CRS result display
Content: "View on epsg.io" link when EPSG code is detected

---

## Search Queries to Target

### High-Intent "Panic" Queries
- Recover missing .prj file shapefile
- Identify unknown coordinate system shapefile
- Fix undefined spatial reference error
- Shapefile projection is unknown

### Tool Queries
- Online projection detector
- Check shapefile projection online
- GeoTIFF metadata viewer online
- Extract EPSG from prj file

### Informational (Blog Content Later)
- What is a .prj file
- How to fix missing projection error
- WGS84 vs NAD83 explained

---

## Progress Log

| Date | Task | Status |
|------|------|--------|
| 2025-12-28 | Created SEO tracker | Done |
| 2025-12-28 | Update canonical URLs | ✅ Done |
| 2025-12-28 | Add Axis Spatial branding | ✅ Done |
| 2025-12-28 | Add FAQ section | ✅ Done |
| 2025-12-28 | Add How It Works | ✅ Done |
| 2025-12-28 | Enhance security messaging | ✅ Done |
| 2025-12-28 | Add file-type H2s | ✅ Done |
| 2025-12-28 | Add epsg.io link | ✅ Done |
| 2025-12-28 | Bridge CRS/Projection terminology | ✅ Done |

## Future Feature: Reproject & Save
User feedback: The tool detects projections but doesn't allow saving files with the correct projection or reprojecting to a different CRS. This would complete the workflow for users with missing .prj files or wrong projections. Consider adding:
- "Save with projection" for files missing CRS metadata
- "Reproject to WGS84" export option
- Support for other target CRS via EPSG selection
