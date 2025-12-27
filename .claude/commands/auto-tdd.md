---
description: Run autonomous TDD loop - tests, fix, repeat until green
allowed-tools: Bash(npm run *), Bash(npx vitest:*), Read, Edit, Write, Glob, Grep
---

# Autonomous TDD Loop

Run continuous test-driven development:

1. Run `npm run test:run` to see current test status
2. For each failing test:
   - Read the test file to understand the requirement
   - Read the implementation file
   - Fix the implementation to pass the test
   - Run tests again
3. Continue until all tests pass
4. Run `npm run validate` to ensure code quality
5. Format code with `npm run format`

**Do not stop until all tests pass and validation succeeds.**
