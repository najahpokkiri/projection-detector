/**
 * projectionfinder-web — Static Assets with content negotiation and security headers.
 *
 * The Worker intercepts requests before the assets binding. It serves index.md
 * when the client requests text/markdown at the root, and adds security headers
 * to every response. All other requests fall through to the assets handler which
 * serves files from dist/ with SPA fallback.
 */

const SECURITY_HEADERS: Record<string, string> = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'X-XSS-Protection': '1; mode=block',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
}

export default {
  async fetch(request: Request, env: { ASSETS: Fetcher; API_ORIGIN: string }): Promise<Response> {
    const url = new URL(request.url)

    try {
      // Content negotiation: serve index.md for Accept: text/markdown at root
      if (url.pathname === '/' && request.method === 'GET') {
        const accept = request.headers.get('Accept') ?? ''
        if (accept.includes('text/markdown')) {
          const mdRequest = new Request(new URL('/index.md', url.origin), {
            method: 'GET',
            headers: request.headers,
          })
          const mdResponse = await env.ASSETS.fetch(mdRequest)
          if (mdResponse.ok) {
            return withSecurityHeaders(new Response(mdResponse.body, {
              status: 200,
              headers: {
                'Content-Type': 'text/markdown; charset=utf-8',
                'Cache-Control': 'public, max-age=3600',
              },
            }))
          }
        }
      }

      // Let the assets handler serve the request
      const response = await env.ASSETS.fetch(request)
      return withSecurityHeaders(response)
    } catch {
      // Fallback: serve the request directly from assets
      return env.ASSETS.fetch(request)
    }
  },
} satisfies ExportedHandler<{ ASSETS: Fetcher; API_ORIGIN: string }>

function withSecurityHeaders(response: Response): Response {
  const headers = new Headers(response.headers)
  for (const [key, value] of Object.entries(SECURITY_HEADERS)) {
    if (!headers.has(key)) headers.set(key, value)
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  })
}
