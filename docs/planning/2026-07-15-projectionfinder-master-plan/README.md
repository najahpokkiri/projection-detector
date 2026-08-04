# ProjectionFinder master-planning package

This directory preserves the product, Cloudflare, conversion, compression, and multi-agent requirements gathered before the authoritative implementation plan is written.

## Recommended workflow

1. Start a fresh `gpt-5.6-sol` session with `model_reasoning_effort=high`.
2. Give it [`SOL_HIGH_PLANNING_PROMPT.md`](./SOL_HIGH_PLANNING_PROMPT.md).
3. Sol/High reads the three source briefs, inspects the repository and live Cloudflare state, and writes:
   - `docs/PROJECTIONFINDER_MASTER_IMPLEMENTATION_PLAN_2026-07-15.md`
   - `docs/PROJECTIONFINDER_FULL_ORCHESTRATION_GOAL_2026-07-15.md`
4. Review the generated plan once.
5. Start a fresh `gpt-5.6-sol` session with `model_reasoning_effort=medium` using the generated full-orchestration goal.
6. Sol/Medium coordinates `gpt-5.6-terra` at high reasoning for platform/backend work and `gpt-5.6-luna` at high reasoning for frontend and visual QA.

## Source briefs

- [`01_PRODUCT_CLOUDFLARE_BRIEF.md`](./01_PRODUCT_CLOUDFLARE_BRIEF.md): product boundary, analytics, SEO, Cloudflare authority, and planning posture.
- [`02_CONVERSION_COMPRESSION_BRIEF.md`](./02_CONVERSION_COMPRESSION_BRIEF.md): detect/repair/reproject/convert/compress capability and architecture options.
- [`03_MULTI_AGENT_EXECUTION_BRIEF.md`](./03_MULTI_AGENT_EXECUTION_BRIEF.md): Sol, Terra, and Luna responsibilities, contracts, sequencing, and acceptance.

These files are planning inputs, not implementation authority. The generated master plan becomes the execution authority after it has reconciled the briefs with current repository and live-platform evidence.
