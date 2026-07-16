# PF-201 platform provisioning acceptance

Date: 2026-07-16 UTC  
Authority: `docs/PROJECTIONFINDER_MASTER_IMPLEMENTATION_PLAN_2026-07-15.md` PF-201 and accepted `docs/adr/ADR-007-hybrid-conversion-runtime.md`  
Result: accepted

## Implementation route

The bounded implementation lane ran as a fresh no-history `codex exec` session `019f68a4-3647-7962-8fec-9f043c4820f7`. Rollout metadata verified `gpt-5.6-terra` with `high` reasoning. Root reviewed and corrected the generated provisioning/output handling, container file permissions, and Workflow smoke instance identifier before live acceptance. A fresh independent review session `019f68ba-7b86-7a23-adb0-c42f965e406d` exposed `gpt-5.6-sol` with `high` reasoning in the runtime header; its concrete readiness, drift-convergence, rollback, and control-server findings were resolved and re-verified.

## Redacted before/after inventory

The pre-provision inventory contained six Workers (`ai-brand-visibility-template`, `cloudflare-agents-starter-direct`, `cloudflare-remote-mcp-first-tool`, `gis-agent-arena`, `glm52-ai-binding-proxy`, `projectionfinder-api`), two D1 databases (`gis-agent-arena`, `projectionfinder-feedback`), six R2 buckets (`axis-phase2-evidence-dev`, `axis-phase3-evidence-dev`, `axis-spatial-artifacts`, `gis-agent-arena-artifacts`, `gis-agent-arena-public`, `projectionfinder-projects`), one Workflow (`benchmark-run`), and no Container application.

The post-provision inventory contains every incumbent with the same name plus only these PF-201 additions:

| Resource | Exact live identity | Private/limit evidence |
|---|---|---|
| Worker/internal service | `projectionfinder-conversion`; Worker version `5e01eb80-1309-466c-9bf9-93719e66b3fa`; script tag `558ef414d3f3480f8946bce39bf51b59` at the acceptance inventory | `workers_dev=false`; preview URLs false; zero routes; zero custom domains; `PUBLIC_INGRESS_ENABLED=0`; `SERVER_SUBMISSIONS_ENABLED=0` |
| D1 | `projectionfinder-conversion-jobs`; `8155f35c-b9f3-4171-a014-4f3a54eca829` | Dedicated product database; no PF-202 schema yet |
| R2 | `projectionfinder-conversion-private` | `r2.dev` disabled; zero custom domains; no CORS configuration |
| Workflow | `projectionfinder-conversion-v1`; class `ProjectionFinderConversionWorkflow`; accepted instance version `0c492c3e-cb72-4e17-a0f8-9b93dae6c7ff` | Triggered through the management API only |
| Container application | `projectionfinder-conversion-projectionfinderconversioncontainer`; `a03f9650-f0dd-4f1e-a205-4fde398eab11` | `lite`: 1/16 vCPU, 256 MiB; `max_instances=1`; private networking with no IPv4/IPv6 assignment; internet disabled in the Container class |
| Durable Object namespace | `1b041b1a6acd43659666a9ae5d41ddff` | Owns only `ProjectionFinderConversionContainer` |

The active Container registry configuration resolved to `registry.cloudflare.com/273beb17528520d93846cfb8a765b5fa/projectionfinder-conversion-projectionfinderconversioncontainer@sha256:192428789114741732f06a3b9e3add99f9a3e1f65f09b77b861aabc8291fa04a`. Its source image is pinned to the approved base `ghcr.io/osgeo/gdal:ubuntu-small-3.13.1@sha256:836d1646ff9ab30d7db947c7b9690de55f34c2fd7cc5af6086a0854ccb378f59`.

No PF-201 Queue or DLQ exists. The unrelated pre-existing `brand-visibility-jobs` Queue was observed and not changed. The public `projectionfinder-api` deployment remained at PF-200 version `0a1d492f-e3bc-4a62-9b64-e16fc8f57afe`; PF-201 did not deploy or edit it. The before/after set comparison therefore shows only the approved product-scoped additions and no shared-resource drift.

## Exact bindings

Worker version inspection returned:

- `CONVERSION_CONTAINER` -> Durable Object namespace `1b041b1a6acd43659666a9ae5d41ddff`
- `CONVERSION_JOBS` -> D1 `8155f35c-b9f3-4171-a014-4f3a54eca829`
- `CONVERSION_PRIVATE` -> R2 `projectionfinder-conversion-private`
- `CONVERSION_SERVICE` -> service `projectionfinder-conversion`, environment `production`
- `CONVERSION_WORKFLOW` -> Workflow `projectionfinder-conversion-v1`, class `ProjectionFinderConversionWorkflow`
- disabled flags `PUBLIC_INGRESS_ENABLED=0` and `SERVER_SUBMISSIONS_ENABLED=0`

## Retention and privacy

The R2 bucket has an all-prefix one-day abort rule `pf201-abort-incomplete-multipart-uploads` and an all-prefix three-day expiry rule `pf201-expire-private-objects-72h`, in addition to Cloudflare's default seven-day multipart abort rule. Provisioning now reconciles exact action/prefix/duration semantics and fails closed on CORS or custom-domain drift; it actively disables an enabled R2 dev URL. These are defense-in-depth ceilings. Application cleanup remains authoritative: validated successful inputs within two hours, failed/abandoned inputs within 24 hours, and outputs/receipts/capabilities within 72 hours. Raw bytes may not be retained for analytics, audit, support, or testing.

The deployed Container uses a non-root UID, a private network with no IP assignment, and `enableInternet=false`. Cloudflare's managed Container manifest does not expose the local Docker proof's read-only-root, capability-drop, PID, or tmpfs knobs. PF-201 therefore exposes no raw-byte or conversion action—only the three-second `gdal-version` control—and PF-203 must capture managed-runtime equivalents or a stricter sandbox before raw bytes are admitted.

## Verification

- `npm --prefix worker/conversion run typecheck`: passed.
- `npm --prefix worker/conversion test`: 5/5 passed.
- `npm --prefix worker/conversion run dry-run`: passed, including the digest-pinned Container build and exact binding report.
- rollback config dry run: passed and reported only the three disabled plain-text flags, with no runtime binding.
- repository `npm run validate`: passed; 434 frontend/unit tests, 12 public Worker tests, the PF-005 corpus test, formatting, lint, type checks, contracts, and fixture verification were green. Existing React `act(...)` warnings remained non-failing and outside PF-201.
- live Workflow smoke `pf201-smoke-aa8c195f-acd2-4b19-a7ab-2978edd017cd`: completed in one second. It validated the correlated Workflow output and then re-read live public-ingress state. `verify-private-service-binding`, `verify-private-storage-bindings`, and `invoke-allowlisted-container-control` all succeeded. The Container accepted only the bounded `gdal-version` control action. No public gateway or public traffic was created.
- live privacy inventory: Workers dev false, preview URLs false, zero Worker routes, zero Worker custom domains, R2 dev URL disabled, zero R2 custom domains, and absent R2 CORS configuration.

Pre-acceptance failures are retained as operational evidence, not counted as acceptance. They exposed an unreadable `0600` control script under UID 65532, a Container rollout race, and a Workflow-registration race during the rollback/re-enable drill. The image now copies the script with mode `0555`; provisioning reconciles privacy/retention, waits for both Container readiness and Workflow registration change, and returns `provisioned-ready-private`. An immediate smoke after the final provision passed.

## Rollback

The non-destructive kill switch is:

```sh
infra/projectionfinder/rollback.sh
```

It deploys `worker/conversion/wrangler.rollback.jsonc`, keeps public/server flags at zero, removes D1/R2/service/Container bindings, and replaces the Workflow entrypoint with a fail-closed `PF201_RUNTIME_DISABLED` implementation while preserving required inert class exports. Live rollback version `942b823b-7178-448a-92ad-8545dfcc9c21` had only the disabled flags plus the fail-closed Workflow registration; drill instance `pf201-rollback-drill-20260716` errored in one second with the expected disabled error. Re-provision then restored every exact binding and the final private smoke passed. D1, R2, image, Workflow history, and sanitized instance metadata are deliberately preserved for forward recovery; the fixed raw-object cleanup schedule still applies. Re-enable by rerunning:

```sh
/usr/local/bin/with-cloudflare node infra/projectionfinder/provision.mjs
/usr/local/bin/with-cloudflare node infra/projectionfinder/smoke.mjs
```

Cloudflare calls use the provider environment label `production`, because this is the exact private service named in the accepted topology; product production exposure remains disabled (`public input bytes=0`, `public concurrent jobs=0`, `public rollout=0`). “Private management smoke” means an internal management-plane canary against that disabled environment, not public or user traffic.

All Cloudflare commands in implementation and verification ran through `/usr/local/bin/with-cloudflare`. No credentials or raw input bytes were written to the repository or evidence.
