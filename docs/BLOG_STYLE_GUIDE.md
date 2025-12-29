# Projection Finder Blog - Style Guide

**Last Updated:** January 2025
**Aesthetic Direction:** Refined Technical Editorial

---

## Design Philosophy

For GIS professionals who value precision, the design should feel:
- **Trustworthy** — Clean, professional, no gimmicks
- **Modern** — Contemporary typography and subtle animations
- **Distinctive** — Memorable without being flashy

---

## Typography

### Font Stack

| Purpose | Font | Fallback | Notes |
|---------|------|----------|-------|
| Headlines (h1, h2) | Instrument Serif | Georgia, serif | Editorial feel, distinctive |
| Body & UI | Source Sans 3 | system-ui, sans-serif | Highly readable, professional |
| Subheadings (h3, h4) | DM Sans | sans-serif | Modern geometric sans |
| Code | JetBrains Mono | Fira Code, monospace | Excellent for code blocks |

### Google Fonts Import

```css
@import url('https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&family=Instrument+Serif:ital@0;1&family=JetBrains+Mono:wght@400;500&family=Source+Sans+3:wght@400;500;600&display=swap');
```

### Type Scale (Perfect Fourth - 1.333)

```css
--text-xs: 0.75rem;    /* 12px - Labels, captions */
--text-sm: 0.875rem;   /* 14px - Meta, small text */
--text-base: 1rem;     /* 16px - Base */
--text-lg: 1.125rem;   /* 18px - Body text default */
--text-xl: 1.333rem;   /* ~21px - H3, lead text */
--text-2xl: 1.777rem;  /* ~28px - H2 */
--text-3xl: 2.369rem;  /* ~38px - H1 */
```

---

## Color Palette

### Primary - Warm Teal

```css
--teal-50: #f0fdfa;   /* Background highlights */
--teal-100: #ccfbf1;  /* Tag backgrounds */
--teal-200: #99f6e4;  /* Borders */
--teal-300: #5eead4;  /* Hover states */
--teal-400: #2dd4bf;  /* Accents */
--teal-500: #14b8a6;  /* Primary */
--teal-600: #0d9488;  /* Links, buttons */
--teal-700: #0f766e;  /* Hover states */
--teal-800: #115e59;  /* Dark accents */
--teal-900: #134e4a;  /* Very dark */
```

### Neutrals - Warm Slate

```css
--slate-50: #f8fafc;   /* Light backgrounds */
--slate-100: #f1f5f9;  /* Code backgrounds */
--slate-200: #e2e8f0;  /* Borders */
--slate-500: #64748b;  /* Secondary text */
--slate-600: #475569;  /* Body text */
--slate-700: #334155;  /* Strong text */
--slate-800: #1e293b;  /* Headings */
--slate-900: #0f172a;  /* H1, darkest */
```

### Background

```css
--cream-50: #fefdfb;   /* Main background */
--warm-white: #fffffe; /* Cards, boxes */
```

---

## Component Patterns

### H2 Headings - Left Border Accent

```css
h2 {
  font-family: 'Instrument Serif', Georgia, serif;
  position: relative;
  padding-left: var(--space-5);
}

h2::before {
  content: '';
  position: absolute;
  left: 0;
  top: 0.15em;
  bottom: 0.15em;
  width: 3px;
  background: linear-gradient(180deg, var(--teal-400), var(--teal-600));
  border-radius: 2px;
}
```

### Code Blocks - Gradient Header Accent

```css
pre {
  background: linear-gradient(145deg, var(--slate-800), var(--slate-900));
  border-radius: var(--radius-lg);
  position: relative;
}

pre::before {
  content: '';
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: 3px;
  background: linear-gradient(90deg, var(--teal-400), var(--teal-600), var(--amber-500));
}
```

### Info Boxes - Tip Indicator

```css
.info-box {
  background: linear-gradient(135deg, var(--teal-50), var(--cream-100));
  border-left: 4px solid var(--teal-500);
  border-radius: 0 var(--radius-lg) var(--radius-lg) 0;
}

.info-box::before {
  content: '💡';
  position: absolute;
  top: -12px;
  left: var(--space-4);
}
```

### CTA Box - Decorative Background

```css
.cta-box {
  background: linear-gradient(135deg, var(--teal-600), var(--teal-700));
  border-radius: var(--radius-xl);
  position: relative;
  overflow: hidden;
}

/* Decorative radial gradients */
.cta-box::before {
  content: '';
  position: absolute;
  inset: 0;
  background-image:
    radial-gradient(circle at 20% 80%, rgba(255,255,255,0.1), transparent 50%),
    radial-gradient(circle at 80% 20%, rgba(255,255,255,0.08), transparent 50%);
}
```

---

## Micro-Interactions

### Link Hover

```css
a {
  text-decoration-color: rgba(13, 148, 136, 0.3);
  text-underline-offset: 3px;
  transition: all 150ms ease;
}

a:hover {
  text-decoration-color: var(--teal-600);
}
```

### Button Hover

```css
.cta-btn:hover {
  transform: translateY(-2px);
  box-shadow: 0 8px 20px rgba(13, 148, 136, 0.3);
}
```

### Table Row Hover

```css
tr:hover td {
  background: var(--teal-50);
}
```

### FAQ Toggle

```css
.faq-question::after {
  content: '+';
  transition: transform 200ms ease;
}

.faq-item.open .faq-question::after {
  transform: rotate(45deg);
}
```

---

## Page Load Animation

```css
@keyframes fadeInUp {
  from {
    opacity: 0;
    transform: translateY(20px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

article { animation: fadeInUp 0.6s ease-out; }
h1 { animation: fadeInUp 0.6s ease-out 0.1s both; }
.meta { animation: fadeInUp 0.6s ease-out 0.2s both; }
```

---

## Spacing System

```css
--space-1: 0.25rem;   /* 4px */
--space-2: 0.5rem;    /* 8px */
--space-3: 0.75rem;   /* 12px */
--space-4: 1rem;      /* 16px */
--space-5: 1.25rem;   /* 20px */
--space-6: 1.5rem;    /* 24px */
--space-8: 2rem;      /* 32px */
--space-10: 2.5rem;   /* 40px */
--space-12: 3rem;     /* 48px */
--space-16: 4rem;     /* 64px */
--space-20: 5rem;     /* 80px */
```

### Vertical Rhythm

- **Between paragraphs:** `--space-5` (20px)
- **Between sections (h2):** `--space-16` (64px) top, `--space-5` (20px) bottom
- **Between subsections (h3):** `--space-10` (40px) top, `--space-4` (16px) bottom
- **List item spacing:** `--space-3` (12px)

---

## Shadows

```css
/* Subtle, warm-tinted shadows */
--shadow-sm: 0 1px 2px rgba(15, 23, 42, 0.04);
--shadow-md: 0 4px 6px -1px rgba(15, 23, 42, 0.06);
--shadow-lg: 0 10px 15px -3px rgba(15, 23, 42, 0.08);
--shadow-xl: 0 20px 25px -5px rgba(15, 23, 42, 0.08);

/* Teal-tinted for CTAs */
--shadow-teal: 0 4px 14px -3px rgba(13, 148, 136, 0.25);
--shadow-teal-lg: 0 8px 20px -4px rgba(13, 148, 136, 0.3);
```

---

## Usage Instructions

### Option 1: External Stylesheet (Recommended)

Link to the shared stylesheet in each blog post:

```html
<link rel="stylesheet" href="/blog/blog-styles.css">
```

### Option 2: Inline Styles

Copy the CSS variables and component styles into each blog post's `<style>` tag.

---

## File Structure

```
public/blog/
├── blog-styles.css              # Shared styles (this file)
├── index.html                   # Blog index page
├── how-to-find-shapefile-projection/
│   └── index.html
├── how-to-find-geojson-projection/
│   └── index.html
├── how-to-find-csv-coordinates-projection/
│   └── index.html
├── how-to-find-excel-coordinates-projection/
│   └── index.html
├── how-to-find-geotiff-projection/
│   └── index.html
├── convert-wkt-to-epsg-code/
│   └── index.html
├── gis-data-showing-at-0-0-null-island/
│   └── index.html
└── nad83-vs-wgs84-datum-offset/
    └── index.html
```

---

## HTML Template

```html
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Article Title - Projection Finder Blog</title>

  <!-- Styles -->
  <link rel="stylesheet" href="/blog/blog-styles.css">

  <!-- Favicon -->
  <link rel="icon" type="image/svg+xml" href="/favicon.svg">
</head>
<body>
  <header>
    <div class="header-inner">
      <a href="/" class="logo">
        <div class="logo-icon"><!-- Globe SVG --></div>
        <span class="logo-text">Projection Finder</span>
      </a>
      <a href="/" class="cta-btn"><span>Try the Tool Free</span></a>
    </div>
  </header>

  <article>
    <div class="container">
      <nav class="breadcrumb">
        <a href="/">Home</a> <span>/</span> <a href="/blog/">Blog</a> <span>/</span> Article Title
      </nav>

      <h1>Article Title</h1>

      <div class="meta">
        <span>Published: January 2025</span>
        <span>Read time: X minutes</span>
      </div>

      <!-- Content -->
    </div>
  </article>

  <footer>
    <div class="footer-inner">
      <a href="https://axisspatial.com">
        <img src="/axis-spatial-logo-banner.png" alt="Axis Spatial" class="footer-logo">
      </a>
      <p>A free tool by <a href="https://axisspatial.com">Axis Spatial</a></p>
      <p>© 2025 Projection Finder</p>
    </div>
  </footer>
</body>
</html>
```

---

## Accessibility Notes

- All interactive elements have visible focus states
- Color contrast meets WCAG AA standards
- Animations respect `prefers-reduced-motion`
- External links are visually indicated with icon
- Print styles hide navigation for clean printing

---

## Browser Support

- Chrome 90+
- Firefox 88+
- Safari 14+
- Edge 90+

Uses CSS features:
- CSS Custom Properties
- `backdrop-filter` (with fallback)
- CSS Grid & Flexbox
- Modern pseudo-selectors
