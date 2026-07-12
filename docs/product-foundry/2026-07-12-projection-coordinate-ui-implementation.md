Implemented the coordinates-only slice.

Changed files:

- [CoordinateInput.tsx](/root/projection-detector/src/components/features/CoordinateInput.tsx)
- [CoordinateInput.test.tsx](/root/projection-detector/src/components/features/CoordinateInput.test.tsx)
- [App.tsx](/root/projection-detector/src/App.tsx)
- [coordinateInput.ts](/root/projection-detector/src/services/coordinateInput.ts)
- [coordinateInput.test.ts](/root/projection-detector/src/services/coordinateInput.test.ts)
- [useFileParser.ts](/root/projection-detector/src/hooks/useFileParser.ts)
- [index.ts](/root/projection-detector/src/types/index.ts)

Verification:

- 11 focused coordinate/App tests passed.
- Root integration resolved the concurrent hook contract and reran the full gate.
- `npm run validate` passed: formatting, ESLint, TypeScript, and 371/371 tests.
- `npm run build` passed with a production Vite bundle.
- A stale candidate-card assertion was corrected to inspect the selected card boundary
  after the existing component introduced an evidence-details wrapper.

The slice accepts comma, whitespace, tab, optional-header, and JSON coordinate
pairs, caps input at 5,000 pairs, uses the shared candidate/plausibility pipeline,
and returns the existing `ParseResult` shape so maps, exports, feedback, and
GeoLibre sharing reuse the normal result path.
