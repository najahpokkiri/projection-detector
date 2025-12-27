---
description: Run Playwright E2E tests
allowed-tools: Bash(npx playwright *)
---

# E2E Testing

Run end-to-end tests:

```bash
# All browsers
npx playwright test

# Specific browser
npx playwright test --project=chromium

# With UI
npx playwright test --ui

# Generate report
npx playwright show-report
```

Tests cover:
- File drop/upload flows
- CRS detection display
- Map preview rendering
- Offline functionality
- Export features
