interface Env {}

export default {
  async fetch(request: Request, _env: Env): Promise<Response> {
    const accept = request.headers.get('accept') || ''

    if (accept.includes('text/markdown')) {
      const url = new URL(request.url)

      if (url.pathname === '/' || url.pathname === '/index.html') {
        const mdResponse = await fetch(new URL('/index.md', request.url))
        const markdown = await mdResponse.text()
        return new Response(markdown, {
          status: 200,
          headers: {
            'content-type': 'text/markdown; charset=utf-8',
            vary: 'Accept',
            'cache-control': 'public, max-age=3600',
          },
        })
      }

      const response = await fetch(request)
      const body = await response.text()
      const isMarkdown = body.trimStart().startsWith('---') || body.trimStart().startsWith('#')

      if (isMarkdown) {
        return new Response(body, {
          status: response.status,
          statusText: response.statusText,
          headers: {
            'content-type': 'text/markdown; charset=utf-8',
            vary: 'Accept',
            'cache-control': 'public, max-age=3600',
          },
        })
      }

      return new Response(body, {
        status: response.status,
        statusText: response.statusText,
        headers: response.headers,
      })
    }

    return fetch(request)
  },
}
