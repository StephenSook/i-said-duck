export interface Env {
  ASSETS: Fetcher
  BUILD_ID: string
}

const HEADERS = {
  'cache-control': 'no-store',
  'referrer-policy': 'no-referrer',
  'x-content-type-options': 'nosniff',
  'x-robots-tag': 'noindex, nofollow',
}
export const json = (body: unknown, status = 200) => Response.json(body, { status, headers: HEADERS })

export default {
  async fetch(request, env): Promise<Response> {
    const { pathname } = new URL(request.url)
    if (pathname === '/api/health') {
      return request.method === 'GET' ? json({ build: env.BUILD_ID }) : json({ field: 'method', why: 'Only GET works here.' }, 405)
    }
    return json({ field: 'address', why: 'There is nothing at this address.' }, 404)
  },
} satisfies ExportedHandler<Env>
