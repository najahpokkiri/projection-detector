#!/usr/bin/env node
/**
 * Auto-test hook for Projection Detector
 * Runs relevant tests after file edits
 */
const { execSync } = require('child_process');
const fs = require('fs');

try {
  const input = JSON.parse(fs.readFileSync(0, 'utf-8'));
  const filePath = input.tool_input?.file_path || '';

  // Only test source files
  const shouldTest = /^src\/.*\.[jt]sx?$/.test(filePath) ||
                     /\.(test|spec)\.[jt]sx?$/.test(filePath);

  if (!shouldTest) process.exit(0);

  // Extract component/module name for targeted testing
  const match = filePath.match(/src\/(.+?)(\.test)?\.tsx?$/);
  if (!match) process.exit(0);

  const testPattern = match[1].replace(/\//g, '/');

  console.log(`\n[auto-test] Running tests for: ${filePath}`);

  try {
    execSync(`npm run test:unit -- --run --reporter=dot`, {
      stdio: 'inherit',
      timeout: 30000
    });
    console.log('[auto-test] Tests passed');
  } catch (e) {
    console.log('[auto-test] Some tests failed - check output above');
  }

} catch (error) {
  // Silent exit - don't block workflow
  process.exit(0);
}
