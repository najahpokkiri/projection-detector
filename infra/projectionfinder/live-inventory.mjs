#!/usr/bin/env node
/* Redacted PF-201 inventory. Run only through with-cloudflare. */
const account = process.env.CLOUDFLARE_ACCOUNT_ID
const token = process.env.CLOUDFLARE_API_TOKEN
if (!account || !token) throw new Error('PF201_CLOUDFLARE_WRAPPER_REQUIRED')

const api = async (path) => {
  const response = await fetch(`https://api.cloudflare.com/client/v4${path}`, {
    headers: { authorization: `Bearer ${token}` },
  })
  const body = await response.json()
  if (!response.ok || body.success === false) throw new Error(`PF201_INVENTORY_API_${response.status}`)
  return body.result
}

const worker = 'projectionfinder-conversion'
const environment = 'production'
const base = `/accounts/${account}/workers/services/${worker}/environments/${environment}`
const [scripts, routes, domains, subdomain, metadata] = await Promise.all([
  api(`/accounts/${account}/workers/scripts`),
  api(`${base}/routes?show_zonename=true`),
  api(`/accounts/${account}/workers/domains/records?page=0&per_page=100&service=${worker}&environment=${environment}`),
  api(`${base}/subdomain`),
  api(base),
])

console.log(JSON.stringify({
  worker_names: scripts.map(({ id }) => id).sort(),
  conversion: {
    name: worker,
    environment,
    script_tag: metadata.script?.tag ?? metadata.script_tag ?? null,
    workers_dev: Boolean(subdomain.enabled),
    preview_urls: Boolean(subdomain.previews_enabled),
    routes: routes.map(({ pattern, zone_name }) => ({ pattern, zone_name: zone_name ?? null })),
    custom_domains: domains.map(({ hostname }) => hostname).sort(),
  },
}, null, 2))
