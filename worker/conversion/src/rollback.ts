import { Container } from '@cloudflare/containers'
import { WorkflowEntrypoint, type WorkflowEvent, type WorkflowStep } from 'cloudflare:workers'

export class ProjectionFinderConversionContainer extends Container {
  defaultPort = 8080
  sleepAfter = '10m'
  enableInternet = false
}

export class ProjectionFinderConversionWorkflow extends WorkflowEntrypoint<unknown, unknown> {
  async run(_event: WorkflowEvent<unknown>, _step: WorkflowStep): Promise<never> {
    throw new Error('PF201_RUNTIME_DISABLED')
  }
}

export default {
  fetch: () => new Response(null, { status: 404, headers: { 'cache-control': 'no-store' } }),
}
