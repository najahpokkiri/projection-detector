#!/usr/bin/env node
/**
 * File protection hook
 * Prevents modification of critical configuration files
 */
const fs = require('fs');

const PROTECTED_PATTERNS = [
  /^\.env/,
  /^package-lock\.json$/,
  /^node_modules\//,
  /^\.git\//,
  /^dist\//
];

try {
  const input = JSON.parse(fs.readFileSync(0, 'utf-8'));
  const filePath = input.tool_input?.file_path || '';

  // Normalize path (remove leading ./ or absolute path prefix)
  const normalizedPath = filePath.replace(/^.*projection-detector\//, '');

  for (const pattern of PROTECTED_PATTERNS) {
    if (pattern.test(normalizedPath)) {
      console.error(`[protect] Blocked: Cannot modify protected file: ${normalizedPath}`);
      process.exit(2); // Exit code 2 = reject action
    }
  }

  process.exit(0);
} catch (error) {
  process.exit(0);
}
