#!/bin/bash
# Run Claude Code autonomously for TDD
# Usage: ./scripts/run-autonomous.sh "Your task description"

set -e

TASK="${1:-Run TDD workflow: run tests, fix failures, repeat until all pass}"
MAX_TURNS="${2:-50}"

echo "==================================="
echo "Autonomous Claude Code Session"
echo "==================================="
echo "Task: $TASK"
echo "Max turns: $MAX_TURNS"
echo ""

# Run with full permissions for TDD
claude -p "$TASK" \
  --allowedTools "Bash,Read,Edit,Write,Glob,Grep,Task,TodoWrite" \
  --max-turns "$MAX_TURNS" \
  --dangerously-skip-permissions

echo ""
echo "Session complete."
