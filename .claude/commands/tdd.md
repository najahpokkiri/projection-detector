---
description: Run TDD cycle - write test, implement, refactor
allowed-tools: Read, Edit, Write, Bash(npm run test:*)
---

# TDD Development Cycle

Execute test-driven development for: $ARGUMENTS

## Steps

1. **Write failing test** in appropriate location
2. **Run test** to verify it fails: `npm run test:unit -- --run`
3. **Implement** minimal code to pass
4. **Run test** to verify it passes
5. **Refactor** while keeping tests green
6. **Format**: `npm run format`

## Test Location Guidelines

- Component tests: alongside component (`Component.test.tsx`)
- Service/utility tests: `src/__tests__/services/`
- Integration tests: `src/__tests__/integration/`
- E2E tests: `e2e/`
