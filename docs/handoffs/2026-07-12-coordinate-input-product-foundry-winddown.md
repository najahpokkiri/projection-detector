# ProjectionFinder coordinate input Product Foundry wind-down

Date: 2026-07-12

Status: coordinate-only Product Foundry slice implemented, committed by the concurrent repository workflow, pushed, and locally acceptance-tested. No deployment or GBrain implementation-truth claim was made by this wind-down.

## Authoritative boundary

- Repository: `/root/projection-detector`
- Branch: `main`
- Current HEAD at handoff: `0724382` (`main` aligned with `origin/main`)
- Worktree: clean at final inspection
- The coordinate files first appear in commit `61f96492b223eee0f589784e46e7198fb76a4678`, a broader concurrent commit. Do not describe that whole commit as coordinate-slice-only.
- Product authority: GBrain `docs/product-foundry/products/projectionfinder-pro`
- Durable implementation note: `docs/product-foundry/2026-07-12-projection-coordinate-ui-implementation.md`

## Completed slice

ProjectionFinder now accepts pasted coordinate pairs without forcing a file upload. The input supports comma, whitespace, tab, an optional header, JSON pairs/arrays, keyboard submission, examples, and actionable validation. It caps input at 5,000 coordinate pairs.

The coordinates follow the existing product path:

```text
paste coordinates
  -> parseCoordinateInput
  -> candidate generation
  -> transform plausibility scoring
  -> existing ParseResult
  -> current map, evidence, export, feedback, and GeoLibre surfaces
```

The deterministic candidate/plausibility pipeline remains CRS truth. The model is not allowed to invent the CRS.

## Slice-owned files

- `src/components/features/CoordinateInput.tsx`
- `src/components/features/CoordinateInput.test.tsx`
- `src/services/coordinateInput.ts`
- `src/services/coordinateInput.test.ts`
- coordinate-mode integration in `src/App.tsx`
- coordinate parsing integration in `src/hooks/useFileParser.ts`
- the shared input/result type additions in `src/types/index.ts`
- the stale selected-card assertion adjustment in `src/components/features/CRSDisplay.test.tsx`
- `docs/product-foundry/2026-07-12-projection-coordinate-ui-implementation.md`

The repository contained extensive concurrent Product Foundry, API, GeoLibre, format-support, agent-readiness, SEO, and UI work during implementation. The final tree is clean and pushed, but future work must use path-level history and diffs rather than assigning every nearby change to this slice.

## Acceptance evidence

- The original slice acceptance passed 371/371 tests. Final pre-push revalidation after concurrent repository additions passed formatting, ESLint, TypeScript, and 418/418 tests across 33 files.
- `npm run build` passed the production Vite build.
- Eleven focused coordinate/App tests passed within the full suite.
- The final handoff inspection found `main` aligned with `origin/main` and no dirty files.

The warnings observed during build were non-blocking bundle-size and stale browser-data warnings; they are not coordinate correctness failures.

## Arena continuation

Use this slice as GIS Agent Arena's first real task/evidence source. Do not copy its outcome into Arena as an accepted row.

The next bounded task should:

1. freeze one real coordinate fixture and source commit;
2. define an Arena task manifest with input hash, expected ambiguity semantics, allowed tools, runtime profile, and verifier digest;
3. preserve ProjectionFinder's `FOUND | GUESSED | UNKNOWN` evidence without flattening it into Arena terminal states;
4. run verification independently from any agent sandbox;
5. seal artifact and evidence digests before the task enters a leaderboard snapshot;
6. expose an optional GeoLibre project only as an inspectable evidence surface, not run or verdict truth.

Use `/root/gis-agent-arena/docs/product-foundry/2026-07-12-arena-realization-plan.md` and its read-first index for the full migration and publication gates.

## Remaining risks

- Candidate ties and ambiguous coordinate samples need explicit Arena `inconclusive` mapping rather than rejection.
- The 5,000-pair browser limit is a product guard, not a substitute for server-side upload/runtime quotas.
- The slice reuses the current shared result pipeline; regression tests must remain in place when the parser, candidate generator, or result shape changes.
- A committed source path proves code provenance, not deployed behavior. Recheck current live deployment SHA and browser behavior before claiming production completion.
- Do not store raw customer coordinates in GBrain, public evidence, model narration, or public benchmark fixtures.

## Suggested next-session tools

- `context-restore` to recover current repository decisions before changing the now-clean tree.
- `tdd` for the Arena task-manifest and verifier adapter.
- `review` before landing the cross-repository integration.
- `qa` only after the exact committed deployment is available for browser acceptance.

User constraint preserved: frontend implementation used the Luna lane; frontend/design skills and plugins were not used. The later handoff worker was independently verified from rollout metadata as `gpt-5.6-luna` with `xhigh` effort, but it did not produce this file; root wrote this handoff after that worker exited.

## Opening instruction

Read this handoff and `docs/product-foundry/2026-07-12-projection-coordinate-ui-implementation.md`, verify the current branch/HEAD and deployed SHA, then build only the versioned ProjectionFinder-to-Arena task/evidence adapter. Do not redesign the frontend, invent a second CRS pipeline, or publish a leaderboard result before independent deterministic verification and a sealed evidence packet.
