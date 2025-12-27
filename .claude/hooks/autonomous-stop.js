#!/usr/bin/env node
/**
 * Autonomous Stop Hook
 * Controls when Claude should stop or continue working
 *
 * Exit codes:
 * - 0: Allow stop (work complete)
 * - 2: Block stop (more work to do)
 */

const { execSync } = require('child_process');
const fs = require('fs');

try {
  // Read hook input
  let input = '';
  try {
    input = fs.readFileSync(0, 'utf-8');
  } catch (e) {
    // No stdin, continue with checks
  }

  const checks = [];
  let shouldBlock = false;

  // Check 1: Are tests passing?
  try {
    execSync('npm run test:run 2>/dev/null', {
      stdio: 'pipe',
      timeout: 60000
    });
    checks.push('Tests: PASSING');
  } catch (e) {
    checks.push('Tests: FAILING - continue fixing');
    shouldBlock = true;
  }

  // Check 2: TypeScript errors?
  try {
    execSync('npm run type-check 2>/dev/null', {
      stdio: 'pipe',
      timeout: 30000
    });
    checks.push('TypeScript: OK');
  } catch (e) {
    checks.push('TypeScript: ERRORS - continue fixing');
    shouldBlock = true;
  }

  // Check 3: Uncommitted changes?
  try {
    const status = execSync('git status --porcelain', { encoding: 'utf-8' });
    if (status.trim()) {
      checks.push('Git: uncommitted changes exist');
      // Don't block for uncommitted changes - user may want to review
    } else {
      checks.push('Git: clean');
    }
  } catch (e) {
    // Not a git repo or git not available
  }

  // Output status
  console.log('=== Autonomous Stop Check ===');
  checks.forEach(c => console.log(`  ${c}`));

  if (shouldBlock) {
    console.log('Status: BLOCKED - continuing work');
    // Return JSON for hook system
    console.error(JSON.stringify({
      decision: 'block',
      reason: checks.filter(c => c.includes('FAILING') || c.includes('ERRORS')).join(', ')
    }));
  } else {
    console.log('Status: ALLOWED - work complete');
  }

  process.exit(0);

} catch (error) {
  console.error('Stop hook error:', error.message);
  process.exit(0); // Allow stop on error
}
