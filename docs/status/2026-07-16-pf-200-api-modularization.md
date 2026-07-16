# PF-200 API modularization evidence handoff

## Scope and outcome

PF-200 modularizes the public Worker API without changing route behavior or public request/response contracts.

- `src/index.ts` is now the small Worker entrypoint: error boundary plus request telemetry.
- `src/routes/router.ts` owns origin admission, preflight, health, rate-limit ordering, and route dispatch.
- `src/domains/` owns feedback, event, project, and AI behavior.
- `src/http.ts`, `src/security.ts`, and `src/telemetry.ts` own shared response/CORS, rate-limit/identity, and observability behavior respectively.

The route ordering and response construction were retained, including public `/p/:id` CORS handling, credentialed allowed-origin CORS, rate-limit-before-domain handling for POST routes, event duplicate telemetry suppression, and the Worker-level error/telemetry boundary.

## Contract evidence

`worker/api/src/index.test.ts` now has 12 passing tests. PF-200 inline snapshots cover:

- health status/body and credentialed CORS;
- feedback creation plus feedback aggregate status/body;
- events creation/legacy/deduplication/CORS plus event aggregate status/body;
- project create/read payloads, storage call, cache policy, and public-read CORS;
- AI narration response and selected model; and
- unknown-route 404 body/status.

## Verification run

All commands ran from `/root/projection-detector`.

| Command | Result |
|---|---|
| `npx prettier --check "worker/api/src/**/*.ts" "worker/api/.gitignore"` | pass |
| `npm run worker:type-check` | pass |
| `npm run worker:test` | pass: 1 file, 12 tests |
| `npm run contract:check` | pass: 8 schemas, 11 golden examples, 13 capability cells, OpenAPI 1.0.0 |
| `npm run validate` | pass: format, lint, TypeScript, Worker typecheck, contracts, fixtures, 434 application tests, 12 Worker tests |
| `git diff --check` | pass |

The complete validation run emitted pre-existing React `act(...)` warnings from frontend test suites but completed successfully with no test failures.

## Wrangler state and ignore evidence

`git ls-files worker/api/.wrangler/state` confirmed that the local Wrangler/Miniflare state files are tracked in the Wave 1 baseline. `worker/api/.gitignore` now explicitly ignores `.wrangler/`, verified with:

```text
git check-ignore -v --no-index worker/api/.wrangler/state/v3/cache/miniflare-CacheObject/metadata.sqlite
worker/api/.gitignore:2:.wrangler/ worker/api/.wrangler/state/v3/cache/miniflare-CacheObject/metadata.sqlite
```

The implementation worker sandbox mounted `.git` read-only. The intended non-destructive command failed there before changing the index:

```text
git rm -r --cached worker/api/.wrangler/state
fatal: Unable to create '/root/projection-detector/.git/index.lock': Read-only file system
```

Root subsequently ran `git rm -r --cached worker/api/.wrangler/state` in the writable integration worktree. All nine tracked SQLite/cache files are staged for removal, the local files remain present, and `git check-ignore -v --no-index` resolves them to `worker/api/.gitignore:2:.wrangler/`.

## Read-only live-canary attempt and root action

No deployment, provisioning, configuration, or Cloudflare resource mutation was attempted. The read-only command:

```text
with-cloudflare npx wrangler deployments list --config worker/api/wrangler.jsonc
```

could not fetch Cloudflare in this sandbox and Wrangler could not write `/root/.wrangler/logs/...` because that path is read-only. Therefore it supplied no canary result.

## Root integration and live version canary

The fresh implementation rollout reported `gpt-5.6-terra`, high reasoning effort, session `019f6894-8ceb-70b1-96d8-24938aed1cbe`. A separate read-only review rollout reported `gpt-5.6-sol`, high reasoning effort, session `019f689b-f43f-7133-b0b7-47eddf008e11`; its declaration/token comparison found every relocated handler, router, CORS/rate-limit rule, query, storage call, and telemetry path equivalent to the baseline.

Root uploaded version `0a1d492f-e3bc-4a62-9b64-e16fc8f57afe` with preview alias `pf200-api-modularization` through `/usr/local/bin/with-cloudflare`. The preview passed:

- health and feedback/event aggregate response shapes;
- one schema-v3 synthetic event with correlation `pf200-canary-20260716-0149` (`201`, not duplicate);
- feedback, project, and AI negative contracts (`400` with the incumbent safe codes);
- the exact unknown-route `404` body; and
- credentialed production-origin preflight (`204` with the incumbent CORS headers).

Root then promoted the same version to 100% production traffic. Production health, aggregate shapes, preflight, and unknown route passed; replaying the same synthetic correlation returned `200` with `duplicate: true`, proving the incumbent deduplication path without a second event write. The immediately previous version `835cfdc1-58a8-42b8-ac2b-d70b6d5a10a2` is retained as the tested rollback target.
