# Static Site Styling - Single Source of Truth

## The Problem

When building static HTML pages (like blog posts), styling can get scattered across:
1. Inline `<style>` blocks in each HTML file
2. Shared CSS files
3. Inline style attributes

This causes:
- **Inconsistency**: Same element styled differently in different files
- **Maintenance burden**: Changes require editing multiple files
- **Bugs**: Easy to miss a file when updating

## The Solution: Single Source of Truth

### Principle
**All styles should live in ONE shared CSS file. HTML files should only contain semantic classes.**

### Implementation

#### 1. Shared CSS File Structure
```
public/blog/
├── blog-styles.css      ← ALL styles live here
├── index.html           ← Only uses classes, no inline styles
├── post-1/index.html    ← Only uses classes
├── post-2/index.html    ← Only uses classes
```

#### 2. HTML Template (what each blog post should look like)
```html
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Page Title</title>

  <!-- Favicon -->
  <link rel="icon" type="image/svg+xml" href="/favicon.svg">

  <!-- SINGLE stylesheet - ALL styles come from here -->
  <link rel="stylesheet" href="/blog/blog-styles.css">
</head>
<body>
  <!-- Use semantic classes, no inline styles -->
  <header>
    <div class="header-inner">
      <a href="/" class="logo">
        <div class="logo-icon"><!-- SVG here --></div>
        <span class="logo-text">Brand Name</span>
      </a>
      <a href="/" class="cta-btn">CTA Text</a>
    </div>
  </header>

  <article>
    <div class="container">
      <!-- Content -->
    </div>
  </article>

  <footer>
    <!-- Footer content -->
  </footer>
</body>
</html>
```

#### 3. CSS File Should Handle Everything
```css
/* Font loading */
@import url('https://fonts.googleapis.com/css2?family=...');

/* CSS Variables for theming */
:root {
  --primary-color: #2563eb;
  --text-color: #334155;
  /* etc */
}

/* All component styles */
.header { /* ... */ }
.logo-text { /* ... */ }
.cta-btn { /* ... */ }
/* etc */
```

### Benefits
- **One file to edit**: Change styles in one place, affects all pages
- **Consistent**: All pages look the same automatically
- **Cacheable**: Browser caches the CSS, pages load faster
- **Maintainable**: Easy to audit and update

### Migration Steps (for existing sites)

1. **Audit inline styles**: Find all `<style>` blocks in HTML files
2. **Extract to CSS**: Move all inline styles to the shared CSS file
3. **Remove inline blocks**: Delete `<style>` tags from HTML
4. **Test each page**: Verify styling is correct
5. **Add missing classes**: If HTML uses styles not in CSS, add them

### When Inline Styles Are OK
- **Truly unique one-off styles** that apply to only one element ever
- **Dynamic styles** set by JavaScript
- **Email templates** (which can't use external CSS)

### Anti-patterns to Avoid
- ❌ Copy-pasting style blocks between files
- ❌ Mixing inline and external styles for same element
- ❌ Page-specific CSS files (one per page)
- ❌ Inline style attributes (`style="..."`)

## Refactoring Checklist

When you encounter a project with scattered styles:

- [ ] Identify the shared CSS file (or create one)
- [ ] List all HTML files that need the styles
- [ ] Extract inline styles to shared CSS
- [ ] Remove inline `<style>` blocks from HTML
- [ ] Ensure CSS loads the required fonts
- [ ] Test all pages
- [ ] Document the pattern for future contributors

## Example: Blog Index vs Blog Posts

**WRONG** (current state):
- `blog/index.html` has inline `<style>` with its own logo-text definition
- `blog/post/index.html` uses `blog-styles.css` with different logo-text
- Result: Inconsistent fonts

**RIGHT** (target state):
- `blog/index.html` uses ONLY `blog-styles.css` classes
- `blog/post/index.html` uses ONLY `blog-styles.css` classes
- `blog-styles.css` defines logo-text ONCE
- Result: Always consistent
