# PF-205 receipt finalization acceptance

Date: 2026-07-16 UTC  
Source: `7cdeeaf4404c8fa2f9aaf8dc665762fcc4fc4664`  
Result: accepted for the private, flag-disabled boundary

## Result

PF-205 finalizes a successful conversion only after the output, immutable
manifest, and immutable receipt are persisted and verified. The D1 migration
and success guard require all three evidence artifacts and their cleanup
obligations; manifest and receipt rows are immutable. Expiry and orphan
reconciliation remain application cleanup obligations covered by local tests.

The source implementation at `7cdeeaf` was followed by the GEOS C API runtime
probe, lifecycle rollout/recovery, cold-start bound, and restoration of the
previously proven single-start Container path (`f8d45d8` through `cfad6ed`).

## Implementation

- PF-205 migration `0002_pf205_finalization.sql` was applied live. Trigger and
  migration readback verified the success-evidence, cleanup, and immutable
  manifest/receipt rules.
- Final live configuration is inert: public ingress, server submissions, all
  inspection flags, all PF-204 operation flags, and `PF205_FINALIZATION_ENABLED`
  are `0`; `PF205_IMAGE_DIGEST` is the zero digest.
- Private resources are account `273beb17528520d93846cfb8a765b5fa`: Worker
  `projectionfinder-conversion`; Workflow
  `projectionfinder-conversion-v1` (`638d325a-bc06-4956-a7de-7902d641c519`);
  D1 `projectionfinder-conversion-jobs`
  (`8155f35c-b9f3-4171-a014-4f3a54eca829`); R2
  `projectionfinder-conversion-private`; and Container app
  `a03f9650-f0dd-4f1e-a205-4fde398eab11`, app v9, image
  `sha256:c1ecc69ddc5d4452d91446e39310781ec0eb6b38d53c4fd34ade0f9905ae7633`.
- Final Worker version readback: `4d8ec0d0-9f41-4fbc-9bd7-215cd879ec82`.

## Objective evidence matrix

| Objective | Evidence | Disposition |
|---|---|---|
| Canonical finalization | D1 migration applied and read back; success transition is guarded by output, manifest, receipt, and cleanup rows | Pass |
| Immutable evidence | Manifest/receipt update guard and post-success delete guard verified; conflict canary left unequal preseed untouched | Pass |
| Runtime metadata | Receipt captures GDAL, PROJ, GEOS C API versions, operation/fidelity data, CRS, counts/types, and resource usage | Pass |
| Retention/reconciliation | Expiry/orphan behavior covered by local tests; successful evidence remains under retention/cleanup obligations | Pass |
| Private boundary | Final Worker/config readback has zero public/server/inspection/operation flags; private PF-201 smoke passed | Pass |

## Live canaries

### Known-good success

Job `0a1e52bf-161a-4aee-8d68-12e8230e47ee`, Workflow
`pf205-success-20260716-002`, completed `SUCCEEDED` at revision 8.

| Artifact | Bytes | SHA-256 |
|---|---:|---|
| Input | 176 | `92c32f615f0d3ff4d9326a638f2f2847394fa2adf734d061e904de00342e65c8` |
| Output GPKG | 106496 | `41a9c9252cdcae857ff265a0b6e961fb251b043c47cd2aaf3c0a55c065f6a088` |
| Manifest | 789 | `fb9c4ccc402af4f351fe33658d4c6f2bd97b5736f75ea851f461d3a0ac64e29b` |
| Receipt | 2041 | `12adbd5d609b670595c380e9c22fb0d86622ff93c8f11bfd42357351a9e3d57c` |

The receipt records EPSG:4326 -> 3857, F2 pass/reference delta 0,
property/count/type preservation, GDAL 3.13.1, PROJ 9.8.1,
GEOS 3.14.1-CAPI-1.20.5, duration 2420 ms, peak disk 213903 bytes, and peak
memory 93569024 bytes. Exact replay `pf205-replay-20260716-002` was denied with
`PF204_CANONICAL_INPUT_DENIED` and produced no side effects.

### Immutable-conflict safety

Job `a192b087-4410-41ff-9c0b-e533b7862f62`, Workflow
`pf205-proven-start-conflict-20260716-001`, produced a valid 106496-byte GPKG
with SHA-256
`bf894abf7389eacfa2dd46d1a9b656dce3fcaeb3538918b0021504f596db2856`, reached
`VALIDATING` at revision 7, and repeatedly raised
`PF205_FINALIZATION_CONFLICT` against a preseeded unequal 17-byte manifest. It
never reached `SUCCEEDED`; the owned output was removed, D1 retained only the
input artifact/cleanup state, and the unequal manifest was untouched until
explicit canary cleanup.

One operational sequencing caveat is retained: deploying inert config while
the old Workflow was in final exponential retry caused Cloudflare to surface
`PF201_INVALID_SMOKE_PAYLOAD` and `RollbackMissing`. Resource readback still
proved ownership cleanup and no success. This does not represent a successful
PF-205 run or a product exposure.

## Caveats and final state

The Cloudflare MCP Container endpoint returned auth error `10001`; live reads
and deploys succeeded through `with-cloudflare`. No claim is made that the MCP
Container endpoint was functional.

The private smoke `pf201-smoke-567116fd-cb4f-495b-86ce-be9f41d7ade1` passed and
confirmed no public traffic or gateway. Preseeded unequal manifests are
canary-only and were explicitly cleaned where present. Successful evidence is
retained according to the intended cleanup/retention obligations, not
forcibly deleted. The local `pf205-local-canary` Container was stopped, and
`docker logout registry.cloudflare.com` removed the temporary Cloudflare
registry entry; readback confirmed no `registry.cloudflare.com` auth remains
in `/root/.docker/config.json`.

## Verification

- Full `npm run validate`: passed — contracts 8 schemas / 11 goldens / 13
  capability cells; fixture corpus 26; frontend 33 files / 434 tests; API 12;
  conversion 68.
- Existing React `act(...)` warnings are pre-existing non-failures.
- PF-205 local tests cover finalization, immutability/conflict handling,
  cleanup, expiry, orphan reconciliation, and runtime evidence.
- `git diff --check`: pass.
