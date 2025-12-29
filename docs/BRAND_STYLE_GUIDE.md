# Projection Finder - Brand & Style Guide

> Last updated: December 29, 2025

## Brand Identity

**Projection Finder** is a professional GIS tool for detecting coordinate reference systems. The brand targets GIS professionals who value precision, clarity, and trustworthiness.

### Brand Values
- **Precision** - Accuracy in everything we do
- **Clarity** - No ambiguity, clear communication
- **Trust** - Reliable, professional, privacy-focused
- **Simplicity** - Easy to use, no complexity

---

## Logo

### Primary Logo
- **Icon**: Crosshairs in a circle (surveyor's instrument aesthetic)
- **Layout**: Icon + "Projection Finder" text horizontally
- **Icon style**: 2px stroke, no fill, circular border

```svg
<svg width="24" height="24" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
  <circle cx="12" cy="12" r="8" />
  <line x1="12" y1="2" x2="12" y2="6" />
  <line x1="12" y1="18" x2="12" y2="22" />
  <line x1="2" y1="12" x2="6" y2="12" />
  <line x1="18" y1="12" x2="22" y2="12" />
</svg>
```

### Logo Usage
- Icon always appears in a circular border (2px stroke)
- Icon color matches surrounding text color (usually slate-900)
- Minimum clear space: 8px around the logo
- Never use the old globe icon

---

## Color Palette

### Primary Colors
| Name | Hex | Usage |
|------|-----|-------|
| Blue 600 | `#2563eb` | Primary accent, links, buttons |
| Blue 500 | `#3b82f6` | Hover states, borders |
| Blue 700 | `#1d4ed8` | Active states |

### Neutral Colors
| Name | Hex | Usage |
|------|-----|-------|
| Slate 900 | `#0f172a` | Headlines, CTA buttons, logo |
| Slate 800 | `#1e293b` | Body text, secondary headings |
| Slate 700 | `#334155` | Paragraph text |
| Slate 600 | `#475569` | Secondary text |
| Slate 500 | `#64748b` | Muted text, captions |
| Slate 200 | `#e2e8f0` | Borders, dividers |
| Slate 100 | `#f1f5f9` | Backgrounds, tags |
| Slate 50 | `#f8fafc` | Light backgrounds |

### Status Colors
| Name | Hex | Usage |
|------|-----|-------|
| Amber 500 | `#f59e0b` | Warnings, GUESSED status |
| Green 500 | `#22c55e` | Success, FOUND status |

### Deprecated Colors
- **Teal** (`#0d9488`) - No longer used, replaced with Blue

---

## Typography

### Font Stack
| Purpose | Font | Fallback |
|---------|------|----------|
| Display/Headlines | Fraunces | Georgia, serif |
| Body Text | Source Sans 3 | system-ui, sans-serif |
| Code/Mono | JetBrains Mono | monospace |

### Font Sizes
- Hero: `text-3xl` (1.875rem)
- Section Heading: `text-xl` (1.25rem)
- Body: `text-base` (1rem)
- Small/Caption: `text-sm` (0.875rem)
- Mono Labels: `text-xs` (0.75rem)

### Font Weights
- Headlines: 600-700 (semibold to bold)
- Body: 400 (regular)
- Emphasis: 500 (medium)
- Buttons: 500-600

---

## Visual Elements

### Precision Grid Pattern
The signature visual element - a subtle graph paper grid pattern.

```css
background-color: #ffffff;
background-image:
  linear-gradient(rgba(0, 0, 0, 0.03) 1px, transparent 1px),
  linear-gradient(90deg, rgba(0, 0, 0, 0.03) 1px, transparent 1px);
background-size: 24px 24px;
background-attachment: fixed;
```

**Usage:**
- Applied globally to `body`
- Extends seamlessly through header, content, and footer
- No border lines between sections for seamless appearance

### Border Radius
| Size | Value | Usage |
|------|-------|-------|
| Small | 4px | Tags, inline badges |
| Medium | 6px | Buttons, inputs |
| Large | 8px | Cards, panels |
| XL | 16px | Feature cards, CTA boxes |

### Shadows
- Use sparingly
- Prefer borders over shadows
- If shadow needed: `0 4px 12px rgba(0,0,0,0.08)`

---

## Components

### Buttons

**Primary Button (CTA)**
```css
background: var(--slate-900);
color: white;
padding: 10px 20px;
border-radius: 6px;
font-weight: 500;
```

**Secondary Button**
```css
background: transparent;
border: 1px solid var(--slate-300);
color: var(--slate-700);
padding: 10px 20px;
border-radius: 6px;
```

### CTA Boxes
- White/light background
- 2px solid blue border
- Subtle grid pattern inside
- Dark text for headings
- Blue button for action

### Tags/Badges
- Light background (slate-100)
- Small text, uppercase, monospace
- 4px border radius
- Used for file type labels

### Cards
- White background
- 1px slate-200 border
- 16px border radius
- On hover: blue border, subtle shadow

---

## Iconography

### Style
- Line icons only (no filled icons)
- 2px stroke width
- Current color inheritance
- Sizes: 16px (inline), 20px (standard), 24px (large)

### Core Icons
- **Crosshairs** - Brand identity, logo
- **Upload** - File drop zones
- **Check** - Success states
- **Warning triangle** - Warnings
- **Copy** - Copy to clipboard actions

---

## Layout

### Max Widths
| Context | Width |
|---------|-------|
| Content (blog) | 720px |
| Wide content | 900px |
| Full container | 1200px |

### Spacing Scale
Base: 4px
- `space-1`: 4px
- `space-2`: 8px
- `space-3`: 12px
- `space-4`: 16px
- `space-6`: 24px
- `space-8`: 32px
- `space-12`: 48px

---

## Header

### Structure
```
[Logo Icon] [Logo Text]                    [CTA Button]
```

### Styling
- Sticky position
- Semi-transparent background with grid pattern
- Backdrop blur (8px)
- No bottom border (seamless grid)

---

## Footer

### Structure
```
[Axis Spatial Logo]
A free tool by Axis Spatial
© 2025 Projection Finder
```

### Styling
- Same grid pattern as body
- No top border (seamless)
- Centered content
- Muted text colors

---

## Do's and Don'ts

### Do
- Use the crosshairs icon consistently
- Apply the grid pattern globally
- Use solid colors (no gradients)
- Keep designs clean and minimal
- Use blue for interactive elements

### Don't
- Use the old globe icon
- Use teal color anywhere
- Use heavy shadows or gradients
- Add decorative elements without purpose
- Use rounded corners larger than 16px

---

## File References

- Main app styles: `src/index.css`
- Blog styles: `public/blog/blog-styles.css`
- App component: `src/App.tsx`
- Color definitions: CSS custom properties in both files

---

## Version History

| Date | Change |
|------|--------|
| 2025-12-29 | Initial style guide created |
| 2025-12-29 | Replaced teal with blue palette |
| 2025-12-29 | Changed globe icon to crosshairs |
| 2025-12-29 | Added precision grid pattern |
| 2025-12-29 | Toned down CTA boxes to outlined style |
