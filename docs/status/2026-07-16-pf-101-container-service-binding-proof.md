# PF-101 private Container service-binding proof

Generated 2026-07-16T00:48:49Z. This is an isolated POC; it does not expose a ProjectionFinder conversion capability or modify production application code.

## Conclusion

**Adopt, bounded.** A Worker Service binding can authenticate a call into a private orchestrator Worker, which can invoke the PF-100-digest-derived GDAL Container through its Durable Object binding. The live proof passed. The result is limited to PF-101/103 architecture work: no production route, customer traffic, storage, queue, workflow, or application integration is authorized by this evidence.

## Architecture and ingress boundary

```text
authenticated test caller (workers.dev, disposable)
  -> Service binding: PF101_ORCHESTRATOR
private orchestrator (workers_dev=false; no routes)
  -> Durable Object Container binding: GDAL_POC
GdalPocContainer (no public ingress or URL)
```

- The caller and target are respectively `projectionfinder-poc-pf101-gateway` and `projectionfinder-poc-pf101-orchestrator`.
- The target config has `workers_dev: false` and no `routes`; a direct GET to its guessed workers.dev hostname returned **404** after deployment.
- The Container uses the exact immutable PF-100 GDAL base digest `ghcr.io/osgeo/gdal:ubuntu-small-3.13.1@sha256:836d1646ff9ab30d7db947c7b9690de55f34c2fd7cc5af6086a0854ccb378f59`. PF-100's final image is intentionally a fixed CLI, so this POC supplies only a narrow HTTP adapter around that same native GDAL base.
- Both boundaries require task-owned secrets. An incorrect external token returned `401 PF101_CALLER_UNAUTHORIZED`; an absent/wrong internal token is denied by the private Worker before Container access. Secret values were generated in-process and were neither recorded nor logged.

Cloudflare documents Service bindings as Worker-to-Worker calls without a public URL, while Containers are invoked through their Container/Durable Object binding; this POC intentionally composes those two primitives rather than representing a Container as a Service binding. See [Service bindings](https://developers.cloudflare.com/workers/runtime-apis/bindings/service-bindings/) and [Containers configuration](https://developers.cloudflare.com/containers/get-started/).

## Objective live evidence

The final retained-resource run used `node poc/container-service-binding/live-proof.mjs --reuse`; every Wrangler operation in that runner is executed through `/usr/local/bin/with-cloudflare`.

| Proof | Measured result |
|---|---|
| Authenticated internal call | Invalid gateway token: `401 PF101_CALLER_UNAUTHORIZED`; valid gateway call completed through the Service binding. |
| Exact trace correlation | Requested and returned trace ID: `pf101-12345678-1234-4abc-8def-000000000002`; the Container response reported `gdal-version` and `GDAL 3.13.1 "Iowa City", released 2026/06/01`. The orchestrator rejects a response whose trace differs. |
| Concurrency behavior | Three 100 ms delay calls completed successfully in **494.2 ms** wall time on the retained single-instance Container. This establishes successful concurrent admission, but does **not** prove parallel CPU execution or a production capacity threshold. |
| Bounded timeout | A 100 ms action with `timeout_ms=20` returned `504 PF101_CONTAINER_TIMEOUT`. Default bound is 250 ms; POC input accepts 0–3000 ms only. |
| Cancellation | A 100 ms action with `cancel_after_ms=20` returned `499 PF101_REQUEST_CANCELLED`. |
| Sanitized failures | Only stable `PF101_*` codes cross the Worker boundary; no exception text, argv, internal URL, or secret is returned. |
| Action/argv allowlist | A submitted `argv: [";id"]` was rejected before the Container with `400 PF101_ARGUMENTS_NOT_ACCEPTED`; unknown actions are likewise rejected. The adapter invokes fixed `gdalinfo --version` argv only. |
| No public Container ingress | `GDAL_POC` is a Durable Object binding, not a route. The private orchestrator public-host probe returned 404, and no Container route/domain was configured. |

## Local and dry-run evidence

- `npm test`: **5/5** local service-boundary assertions passed. The deterministic harness measures three 60 ms actions at **64.9 ms** wall time with a maximum active count of 3; it also verifies exact trace event order, auth denial, timeout, cancellation, sanitization, and pre-Container argv/action rejection.
- `npm run typecheck`: passed.
- `npm run dry-run`: both configs passed Wrangler 4.110.0 dry-run; the target reported only the `GDAL_POC` Durable Object and the caller only the `PF101_ORCHESTRATOR` Service binding.
- Root `npm run validate`: passed — 26 fixture checks, 1 corpus test, 434 frontend tests, and 6 Worker tests. Existing React `act(...)` warnings appeared in unrelated tests but did not change status or behavior.

## Live resources and drift inventory

Before the live lane, Containers and managed Container images were both empty, and neither PF-101 Worker existed (Cloudflare API code `10007`). After the proof, the only new live resources are task-prefixed:

| Resource | Identifier / version | State |
|---|---|---|
| Container application | `projectionfinder-poc-pf101-orchestrator-gdalpoccontainer`; ID `a030c03e-9e85-48ba-b7ce-18ae631b5019`; version `1` | active, one instance |
| Managed image | `registry.cloudflare.com/273beb17528520d93846cfb8a765b5fa/projectionfinder-poc-pf101-orchestrator-gdalpoccontainer@sha256:0b050c7d4dc3021012198fdb9978f7efd18f3a7aac6fc49122483f699073450c`; tag `ca57c452` | retained |
| Private orchestrator | `projectionfinder-poc-pf101-orchestrator`; latest chronological Wrangler version entry `d72eeb0e-d34d-4a8b-84f9-151410a26203` | retained only for PF-103 |
| Disposable test gateway | `projectionfinder-poc-pf101-gateway`; latest chronological Wrangler version entry `806c13c2-c0f7-4f77-99aa-cf1af33aee02`; `https://projectionfinder-poc-pf101-gateway.najah.workers.dev` | deleted after proof; API lookup now returns `10007` and the former URL returns 404 |

No Pages project, DNS record, custom domain, route, R2 bucket, D1 database, Queue, Workflow, production `projectionfinder-api` deployment, or shared/account resource was created or altered. The only production-script command was a read-only deployment inventory; its newest observed deployment predates this POC (`2026-07-16T00:06:35.930952Z`).

## Retention, rollback, and cleanup

Only the private orchestrator, Container application, and managed image are retained because PF-103 explicitly depends on PF-101. They have no public route and are separately named from `projectionfinder-api`. The disposable public test gateway was deleted immediately after proof. After PF-103 records its dependent proof, remove the remaining resources in this order:

```sh
/usr/local/bin/with-cloudflare npx wrangler delete projectionfinder-poc-pf101-orchestrator
/usr/local/bin/with-cloudflare npx wrangler containers delete a030c03e-9e85-48ba-b7ce-18ae631b5019
/usr/local/bin/with-cloudflare npx wrangler containers images delete projectionfinder-poc-pf101-orchestrator-gdalpoccontainer:ca57c452 --skip-confirmation
```

Deleting the private Worker withdraws the internal target; deletion of the task-owned Container and image removes the remaining isolated compute artifact. Do not run these commands while PF-103 is using the POC.

## Remaining bounds

- This does not establish Worker runtime/cost SLOs, production concurrency, GDAL conversion fidelity, storage ownership, or end-to-end job lifecycle; PF-102, PF-103, and PF-105 remain required.
- `max_instances: 1` is a POC contention envelope, not a production sizing decision. The 494.2 ms live three-request result is evidence of behavior only.
- The POC adapter is intentionally limited to `gdal-version` and `delay`; it is not a conversion API and must not be connected to a public route.

## Post-PF-103 cleanup readback

PF-103 completed, so the retained dependency set was deleted on 2026-07-16.
Readback returned an empty Container list, an empty managed-image list, and
Cloudflare `404` / code `10007` for both the private orchestrator and disposable
gateway. The identifiers and commands above remain historical reproduction and
rollback evidence; they no longer describe live resources.
