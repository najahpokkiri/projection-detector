#!/usr/bin/env bash
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
wrapper="/usr/local/bin/with-cloudflare"
conversion_wrangler="$root/worker/conversion/node_modules/.bin/wrangler"
api_wrangler="$root/worker/api/node_modules/.bin/wrangler"

# These are deliberately literals. No caller-supplied resource name is accepted.
readonly api_worker='projectionfinder-api-staging'
readonly conversion_worker='projectionfinder-conversion-staging'
readonly d1_database='projectionfinder-conversion-staging-jobs'
readonly r2_bucket='projectionfinder-conversion-staging-private'
readonly acknowledgement='PF304_DESTROY_ISOLATED_STAGING_V1'

die() {
  printf '%s\n' "$1" >&2
  exit 1
}

# Keep this guard next to the destructive commands so a future edit cannot turn
# a staging-only rollback into a production fallback.
[[ "$api_worker" == 'projectionfinder-api-staging' ]] || die 'PF304_EXACT_STAGING_NAME_GUARD api_worker'
[[ "$conversion_worker" == 'projectionfinder-conversion-staging' ]] || die 'PF304_EXACT_STAGING_NAME_GUARD conversion_worker'
[[ "$d1_database" == 'projectionfinder-conversion-staging-jobs' ]] || die 'PF304_EXACT_STAGING_NAME_GUARD d1_database'
[[ "$r2_bucket" == 'projectionfinder-conversion-staging-private' ]] || die 'PF304_EXACT_STAGING_NAME_GUARD r2_bucket'

if [[ "$#" -eq 0 ]]; then
  apply=0
elif [[ "$#" -eq 1 && "$1" == '--apply' ]]; then
  apply=1
else
  die "usage: ${BASH_SOURCE[0]} [--apply]"
fi

if [[ "$apply" -eq 0 ]]; then
  printf '%s\n' "PF304_ROLLBACK_PLAN acknowledgement=PF304_ROLLBACK_ACK=$acknowledgement ingress_workers=$api_worker,$conversion_worker r2_bucket=$r2_bucket d1_database=$d1_database"
  exit 0
fi

[[ "${PF304_ROLLBACK_ACK:-}" == "$acknowledgement" ]] || die "PF304 rollback requires PF304_ROLLBACK_ACK=$acknowledgement"
[[ -x "$wrapper" ]] || die "PF304_ROLLBACK_WRAPPER_MISSING $wrapper"
[[ -x "$conversion_wrangler" ]] || die "PF304_ROLLBACK_WRANGLER_MISSING $conversion_wrangler"
[[ -x "$api_wrangler" ]] || die "PF304_ROLLBACK_WRANGLER_MISSING $api_wrangler"

run_destroy() {
  local resource="$1"
  shift
  local output
  local status

  if output=$("$wrapper" "$@" 2>&1); then
    printf '%s\n' "$output"
    printf 'PF304_ROLLBACK_REMOVED resource=%s\n' "$resource"
    return 0
  else
    status=$?
    # Wrangler reports already-removed resources with one of these stable
    # not-found forms. Treat those as success to support partial provisioning.
    if grep -Eqi '(^|[^[:alpha:]])(404|not[[:space:]-]*found|does[[:space:]]+not[[:space:]]+exist|no[[:space:]]+such)([^[:alpha:]]|$)' <<<"$output"; then
      printf 'PF304_ROLLBACK_ALREADY_ABSENT resource=%s\n' "$resource"
      return 0
    fi

    printf 'PF304_ROLLBACK_FAILED resource=%s status=%s\n%s\n' "$resource" "$status" "$output" >&2
    return "$status"
  fi
}

# Ingress Workers are always removed before any backing data resource.
run_destroy 'worker:gateway' "$api_wrangler" delete "$api_worker" --force
run_destroy 'worker:conversion' "$conversion_wrangler" delete "$conversion_worker" --force
run_destroy 'r2:bucket' "$conversion_wrangler" r2 bucket delete "$r2_bucket"
run_destroy 'd1:database' "$conversion_wrangler" d1 delete "$d1_database" --skip-confirmation

printf '%s\n' 'PF304_ROLLBACK_COMPLETE staging_only=true'
