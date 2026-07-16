# PF-101: private Worker-to-Container service-binding POC

`projectionfinder-poc-pf101-gateway` is a disposable authenticated test caller. It reaches `projectionfinder-poc-pf101-orchestrator` only through a Worker Service binding; that target has `workers_dev: false`, no routes, and holds the sole Container Durable Object binding. `GdalPocContainer` has no public ingress mechanism or URL.

The Container derives from the exact PF-100 immutable GDAL base digest. PF-100's final image is a fixed CLI, so this POC adds a small fixed-action HTTP adapter solely to exercise Container orchestration. It never accepts caller-supplied argv or command strings, and it explicitly disables Container Internet access.

## Local proof

```sh
cd poc/container-service-binding
npm ci
npm test
npm run dry-run
```

The test harness proves authenticated service calls, exact trace propagation, three-way concurrency, a 250 ms default bounded timeout, explicit cancellation, sanitized failures, and pre-container action/argv rejection. It is an emulator proof, not Cloudflare runtime evidence.

## Optional live POC

Run after the local proof and only through the account wrapper:

```sh
node poc/container-service-binding/live-proof.mjs
```

The script itself wraps every Wrangler command with `/usr/local/bin/with-cloudflare`, creates only `projectionfinder-poc-pf101-*` Workers and a task-owned container image, and redacts secrets. The disposable gateway must be deleted after evidence capture; only the private orchestrator, Container, and image are retained for PF-103. To remove the retained resources after PF-103, run these commands (in this order):

```sh
/usr/local/bin/with-cloudflare npx wrangler delete projectionfinder-poc-pf101-orchestrator
/usr/local/bin/with-cloudflare npx wrangler containers delete a030c03e-9e85-48ba-b7ce-18ae631b5019
/usr/local/bin/with-cloudflare npx wrangler containers images delete projectionfinder-poc-pf101-orchestrator-gdalpoccontainer:ca57c452 --skip-confirmation
```
