import { randomBytes } from 'node:crypto'
import type { Fault } from '@duck/contracts'
import type { Room } from './room.ts'

export { Room } from './room.ts'

export interface Env {
  ASSETS: Fetcher
  BUILD_ID: string
  ROOMS: DurableObjectNamespace<Room>
}

const HEADERS = {
  'cache-control': 'no-store',
  'referrer-policy': 'no-referrer',
  'x-content-type-options': 'nosniff',
  'x-robots-tag': 'noindex, nofollow',
}
export const json = (body: unknown, status = 200) => Response.json(body, { status, headers: HEADERS })
const refuse = (status: number, field: string, why: string, fix: string) => json({ field, why, fix } satisfies Fault, status)

/** Phone apps send no Origin. A web page always does, and only our own may talk to a room. */
const ours = (request: Request) => {
  const origin = request.headers.get('origin')
  return !origin || origin === new URL(request.url).origin
}

export default {
  async fetch(request, env): Promise<Response> {
    const { pathname } = new URL(request.url)
    const is = (method: string) => request.method === method
    if (pathname === '/api/health') return is('GET') ? json({ build: env.BUILD_ID }) : refuse(405, 'method', 'Only GET works here.', 'Use GET.')
    if (!ours(request)) return refuse(403, 'origin', 'Another site cannot use this room.', 'Open the room on our own page.')

    if (pathname === '/api/rooms') {
      if (!is('POST')) return refuse(405, 'method', 'Only POST works here.', 'Use POST.')
      const id = randomBytes(16).toString('base64url')
      return json(await env.ROOMS.getByName(id).create(id), 201)
    }
    const room = pathname.match(/^\/api\/rooms\/([\w-]{22})\/socket$/)?.[1]
    if (room) {
      if (request.headers.get('upgrade') !== 'websocket') return refuse(426, 'upgrade', 'This address is for the live room.', 'Open the room page.')
      return env.ROOMS.getByName(room).fetch(request)
    }
    return refuse(404, 'address', 'There is nothing at this address.', 'Check the link.')
  },
} satisfies ExportedHandler<Env>
