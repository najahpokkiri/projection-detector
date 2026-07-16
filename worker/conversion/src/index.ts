import { Container } from '@cloudflare/containers'
import { WorkflowEntrypoint, type WorkflowEvent, type WorkflowStep } from 'cloudflare:workers'

export { inspectPrivateArtifact, inspectionCapabilities } from './inspection/service'
export type { InspectionInput, InspectionOutcome, InspectionRequest, InspectionResult } from './inspection/protocol'

type Pf201Smoke = {
  kind: 'pf201-smoke'
  correlation_id: string
}

type InternalHealth = {
  protocol: string
  public_ingress_enabled: '0'
  server_submissions_enabled: '0'
  bindings: readonly ['CONVERSION_JOBS', 'CONVERSION_PRIVATE', 'CONVERSION_CONTAINER']
}

interface Env {
  CONVERSION_JOBS: D1Database
  CONVERSION_PRIVATE: R2Bucket
  CONVERSION_CONTAINER: DurableObjectNamespace<ProjectionFinderConversionContainer>
  CONVERSION_SERVICE: Fetcher
  CONVERSION_WORKFLOW: Workflow<Pf201Smoke>
  PUBLIC_INGRESS_ENABLED: '0'
  SERVER_SUBMISSIONS_ENABLED: '0'
  SMOKE_PROTOCOL_VERSION: string
  INSPECTION_GEOJSON_ENABLED: '0' | '1'
  INSPECTION_SHAPEFILE_ZIP_ENABLED: '0' | '1'
  INSPECTION_GEOTIFF_ENABLED: '0' | '1'
}

const smokeCorrelation = /^pf201-[a-z0-9-]{8,80}$/
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), {
  status,
  headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
})

function parseSmoke(value: unknown): Pf201Smoke | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const input = value as Partial<Pf201Smoke>
  return input.kind === 'pf201-smoke' && typeof input.correlation_id === 'string' && smokeCorrelation.test(input.correlation_id)
    ? { kind: input.kind, correlation_id: input.correlation_id }
    : null
}

function health(env: Env): InternalHealth {
  return {
    protocol: env.SMOKE_PROTOCOL_VERSION,
    public_ingress_enabled: env.PUBLIC_INGRESS_ENABLED,
    server_submissions_enabled: env.SERVER_SUBMISSIONS_ENABLED,
    bindings: ['CONVERSION_JOBS', 'CONVERSION_PRIVATE', 'CONVERSION_CONTAINER'],
  }
}

export class ProjectionFinderConversionContainer extends Container {
  defaultPort = 8080
  sleepAfter = '1m'
  enableInternet = false
}

export class ProjectionFinderConversionWorkflow extends WorkflowEntrypoint<Env, Pf201Smoke> {
  async run(event: WorkflowEvent<Pf201Smoke>, step: WorkflowStep): Promise<{ correlation_id: string; status: 'ok' }> {
    const input = parseSmoke(event.payload)
    if (!input) throw new Error('PF201_INVALID_SMOKE_PAYLOAD')

    await step.do('verify-private-service-binding', async () => {
      const response = await this.env.CONVERSION_SERVICE.fetch('https://conversion.internal/internal/health', {
        headers: { 'x-projectionfinder-internal-protocol': this.env.SMOKE_PROTOCOL_VERSION },
      })
      if (!response.ok) throw new Error(`PF201_INTERNAL_SERVICE_${response.status}`)
      const body = await response.json() as Partial<InternalHealth>
      if (body.public_ingress_enabled !== '0' || body.server_submissions_enabled !== '0') throw new Error('PF201_FLAGS_NOT_DISABLED')
      return { service: 'ok' }
    })

    await step.do('verify-private-storage-bindings', async () => {
      await this.env.CONVERSION_JOBS.prepare('SELECT 1 AS pf201_private_binding_check').first()
      await this.env.CONVERSION_PRIVATE.head(`_pf201-control/${input.correlation_id}`)
      return { d1: 'ok', r2: 'ok' }
    })

    await step.do('invoke-allowlisted-container-control', { retries: { limit: 1, delay: '1 second', backoff: 'constant' } }, async () => {
      const container = this.env.CONVERSION_CONTAINER.getByName('projectionfinder-conversion-control')
      await container.startAndWaitForPorts()
      const response = await container.fetch(new Request('http://projectionfinder-conversion/control', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'gdal-version', correlation_id: input.correlation_id }),
      }))
      if (!response.ok) throw new Error(`PF201_CONTAINER_${response.status}`)
      const body = await response.json() as { correlation_id?: string; gdal_version?: string }
      if (body.correlation_id !== input.correlation_id || typeof body.gdal_version !== 'string') throw new Error('PF201_CONTAINER_PROTOCOL')
      return { container: 'ok' }
    })

    return { correlation_id: input.correlation_id, status: 'ok' }
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method === 'GET' && new URL(request.url).pathname === '/internal/health' && request.headers.get('x-projectionfinder-internal-protocol') === env.SMOKE_PROTOCOL_VERSION) {
      return json(200, health(env))
    }
    return new Response(null, { status: 404, headers: { 'cache-control': 'no-store' } })
  },
}
