# PF-201 product-scoped conversion platform

This directory owns only PF-201 provisioning for the private conversion runtime.

## Resources

- Worker/service: `projectionfinder-conversion` with `workers_dev: false`, no route or custom domain.
- D1: `projectionfinder-conversion-jobs` (the provisioning script records its generated ID in the Worker manifest).
- R2: `projectionfinder-conversion-private`, private with no CORS rule while PF-300 is inert; its lifecycle defense-in-depth ceiling is documented in [pf-201-lifecycle.md](pf-201-lifecycle.md).
- Workflow: `projectionfinder-conversion-v1`.
- One `lite`, `max_instances: 1` Container, built from the approved digest-pinned GDAL base.

## Commands

All commands keep Cloudflare credentials process-scoped through the required wrapper:

```sh
/usr/local/bin/with-cloudflare node infra/projectionfinder/provision.mjs
/usr/local/bin/with-cloudflare node infra/projectionfinder/smoke.mjs
infra/projectionfinder/rollback.sh
```

The smoke calls the Workflow management API directly. It creates no public Worker URL or temporary gateway; the Workflow verifies its self service binding, D1 and R2 bindings, then the allowlisted `gdal-version` Container control action. It accepts and emits identifiers/version metadata only, never raw files.

Rollback deploys `worker/conversion/wrangler.rollback.jsonc`: no data, service, or Container bindings; public ingress `0`; server submissions `0`; and the retained Workflow registration fails closed with `PF201_RUNTIME_DISABLED`. Do not delete a D1, R2 bucket, or Container image while an incident or accepted evidence window still requires the sanitized metadata; raw objects must still be deleted on the fixed policy schedule.

PF-300 browser upload canaries temporarily apply
[`pf300-r2-cors.json`](pf300-r2-cors.json) with `wrangler r2 bucket cors
set projectionfinder-conversion-private --file ... --force`. The policy permits
only the two product origins, `PUT`, and the four headers bound into the SigV4
upload. Acceptance must read the policy back, prove a disallowed origin/header
preflight fails, and delete the policy when all PF-300 endpoint flags return to
`0`.
