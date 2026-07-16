#!/usr/bin/env bash
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
worker="projectionfinder-conversion"
wrangler="$root/worker/conversion/node_modules/.bin/wrangler"
[[ "$worker" == "projectionfinder-conversion" ]] || { echo "PF201_EXACT_NAME_GUARD" >&2; exit 1; }

# This preserves product data for incident handling while removing every runtime binding and keeping ingress disabled.
/usr/local/bin/with-cloudflare "$wrangler" deploy --config "$root/worker/conversion/wrangler.rollback.jsonc" --containers-rollout none
echo "PF201_ROLLBACK_APPLIED worker=$worker bindings=disabled flags=0"
