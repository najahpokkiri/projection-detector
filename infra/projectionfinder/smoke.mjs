#!/usr/bin/env node
/* Private management-plane PF-201 smoke: no Worker URL, public traffic, or gateway is created. */
import { randomUUID } from 'node:crypto'

const account = process.env.CLOUDFLARE_ACCOUNT_ID
const token = process.env.CLOUDFLARE_API_TOKEN
if (!account || !token) throw new Error('PF201_CLOUDFLARE_WRAPPER_REQUIRED')

const workflow = 'projectionfinder-conversion-v1'
const correlation_id = `pf201-${randomUUID()}`
const instanceId = `pf201-smoke-${randomUUID()}`
const base = `https://api.cloudflare.com/client/v4/accounts/${account}/workflows/${workflow}/instances`
const request = async (url, init = {}) => {
  const response = await fetch(url, { ...init, headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', ...(init.headers ?? {}) } })
  const body = await response.json()
  if (!response.ok || body.success === false) throw new Error(`PF201_WORKFLOW_API_${response.status}`)
  return body.result
}

await request(base, { method: 'POST', body: JSON.stringify({ instance_id: instanceId, params: { kind: 'pf201-smoke', correlation_id } }) })
let terminal
let terminalResult
for (let attempt = 0; attempt < 24; attempt += 1) {
  const result = await request(`${base}/${instanceId}`)
  const status = result.status ?? result.state
  if (['complete', 'completed', 'errored', 'terminated'].includes(status)) { terminal = status; terminalResult = result; break }
  await new Promise((resolve) => setTimeout(resolve, 2_500))
}
if (!['complete', 'completed'].includes(terminal)) throw new Error(`PF201_SMOKE_NOT_COMPLETE_${terminal ?? 'timeout'}`)
const output = typeof terminalResult.output === 'string' ? JSON.parse(terminalResult.output) : terminalResult.output
if (output?.correlation_id !== correlation_id || output?.status !== 'ok') throw new Error('PF201_SMOKE_OUTPUT_MISMATCH')

const workerBase = `https://api.cloudflare.com/client/v4/accounts/${account}/workers/services/projectionfinder-conversion/environments/production`
const [subdomain, routes, domains] = await Promise.all([
  request(`${workerBase}/subdomain`),
  request(`${workerBase}/routes?show_zonename=true`),
  request(`https://api.cloudflare.com/client/v4/accounts/${account}/workers/domains/records?page=0&per_page=100&service=projectionfinder-conversion&environment=production`),
])
if (subdomain.enabled || subdomain.previews_enabled || routes.length || domains.length) throw new Error('PF201_SMOKE_PUBLIC_INGRESS_DETECTED')

console.log(JSON.stringify({ pf201: 'private-management-smoke-ok', workflow, instance_id: instanceId, correlation_id, cloudflare_environment: 'production-disabled', public_traffic: false, public_gateway_created: false }))
