---
description: Run full validation pipeline (format, lint, type-check, test)
allowed-tools: Bash(npm run *)
---

# Full Validation

Run complete validation before committing:

```bash
npm run validate
```

This runs:
1. Format check (Prettier)
2. Lint (ESLint)
3. Type check (TypeScript)
4. Unit tests (Vitest)

All must pass for commit readiness.
