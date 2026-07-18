# PF-304 Staging And Canary

Status: implementation in progress; no public production conversion flag has changed.

## Isolated topology

PF-304 uses a separate staging topology rather than a production flag change:

| Surface | Exact staging resource | Production resource intentionally not shared |
| --- | --- | --- |
| Public gateway | `projectionfinder-api-staging` at `https://api.staging.projectionfinder.com` | `projectionfinder-api` |
| Private service | `projectionfinder-conversion-staging` with `workers_dev: false` | `projectionfinder-conversion` |
| D1 | `projectionfinder-conversion-staging-jobs` | `projectionfinder-conversion-jobs` |
| R2 | `projectionfinder-conversion-staging-private` | `projectionfinder-conversion-private` |
| Workflow | `projectionfinder-conversion-staging-v1` | `projectionfinder-conversion-v1` |
| Admission | namespaces `30401` and `30402` | namespaces `30201` and `30202` |

The gateway exposes only `/v1/conversions` and `/v1/downloads/`. It has no feedback, project, AI, analytics, KV, production D1, or production R2 binding. The private conversion Worker retains no public route, custom domain, or Workers.dev endpoint.

## Configuration and provisioning

- [worker/conversion/wrangler.staging.jsonc](/root/projection-detector/worker/conversion/wrangler.staging.jsonc) configures the private Worker, one lite Container, staging D1/R2, self-service binding, and staging-only feature flags.
- [worker/api/wrangler.staging.jsonc](/root/projection-detector/worker/api/wrangler.staging.jsonc) configures the conversion-only custom-domain gateway.
- [pf304-provision.mjs](/root/projection-detector/infra/projectionfinder/pf304-provision.mjs) defaults to a non-mutating plan. `--apply` requires `PF304_STAGING_ACK=PF304_ISOLATED_STAGING_V1`, creates only the exact staging D1/R2 names, applies all four conversion migrations remotely, configures retention/CORS, and puts the process-scoped R2 secrets into the staging Worker without printing them.
- [pf304-rollback.sh](/root/projection-detector/infra/projectionfinder/pf304-rollback.sh) requires `PF304_ROLLBACK_ACK=PF304_DESTROY_ISOLATED_STAGING_V1` before removing the staging Worker ingress. It never accepts a production Worker name.

The staging Container image enables `PF203_TEST_MODE` only to exercise the existing, real timeout and resource-limit fixtures. The production Dockerfile does not enable it.

## Local evidence

- Conversion staging config test: 3/3 passed.
- Conversion staging Wrangler dry run: passed; only the staging D1, R2, workflow, private service, and one Container are bound.
- API Worker suite: 30/30 passed, including six staging-gateway tests.
- API staging Wrangler dry run: passed; only the staging service binding, the two staging rate-limit bindings, and conversion flags are bound.

## Live evidence still required

1. Provision the isolated D1/R2 resources and deploy the private conversion Worker, then the public gateway.
2. Confirm the custom domain resolves to the staging gateway and production route/configuration remains unchanged.
3. Execute PF-303 against the exact approved staging origin with the PF-304 privileged adapter; preserve a redacted timestamped report with correlation/receipt evidence.
4. Verify D1/R2 cleanup readback, cost dimensions and USD 500/month forecast, then rehearse the guarded rollback and confirm zero staging orphan data plus unchanged production behavior.
