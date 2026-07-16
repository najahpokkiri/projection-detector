interface Env {
  PF101_ORCHESTRATOR: Fetcher
  PF101_EXTERNAL_TOKEN: string
  PF101_INTERNAL_TOKEN: string
}

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } })

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method !== 'POST' || request.headers.get('x-pf101-external-token') !== env.PF101_EXTERNAL_TOKEN) return json(401, { error: 'PF101_CALLER_UNAUTHORIZED' })
    const input = await request.text()
    if (input.length > 4096) return json(413, { error: 'PF101_REQUEST_TOO_LARGE' })
    return env.PF101_ORCHESTRATOR.fetch(new Request('https://pf101.internal/execute', {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-pf101-internal-token': env.PF101_INTERNAL_TOKEN }, body: input,
    }))
  },
}
