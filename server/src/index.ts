import { randomBytes } from 'node:crypto'
import { mayOpen, type Limit } from './limit.ts'
import { passOf, solo } from './match.ts'
import { json, refuse } from './reply.ts'
import type { Room } from './room.ts'
import { sessions } from './sessions.ts'

export { Room } from './room.ts'

export interface Env {
  ASSETS: Fetcher
  BUILD_ID: string
  DB: D1Database
  ROOM_LIMIT?: Limit
  ROOMS: DurableObjectNamespace<Room>
}

/** Phone apps send no Origin. A web page always does, and only our own may talk to a room. */
const ours = (request: Request) => {
  const origin = request.headers.get('origin')
  return !origin || origin === new URL(request.url).origin
}

export default {
  async fetch(request, env): Promise<Response> {
    const url = new URL(request.url)
    const { pathname, searchParams } = url
    const is = (method: string) => request.method === method
    if (pathname.startsWith('/solo/')) return solo(request, env, url)
    if (pathname === '/api/health') return is('GET') ? json({ build: env.BUILD_ID }) : refuse(405, 'method', 'Only GET works here.', 'Use GET.')
    if (!ours(request)) return refuse(403, 'origin', 'Another site cannot use this room.', 'Open the room on our own page.')

    if (pathname === '/api/rooms') {
      if (!is('POST')) return refuse(405, 'method', 'Only POST works here.', 'Use POST.')
      // Only opening is limited. Joining, playing and saving never are.
      if (!(await mayOpen(env.ROOM_LIMIT, request))) {
        const reply = refuse(429, 'rooms', 'Too many rooms were just opened from this internet connection.', 'Wait one minute, then try again.')
        reply.headers.set('retry-after', '60')
        return reply
      }
      // The page where a judge tries to peek needs a room that it knows by heart. It asks for a made-up one.
      const id = randomBytes(16).toString('base64url')
      return json(await env.ROOMS.getByName(id).create(id, passOf(request), searchParams.has('made-up')), 201)
    }
    const room = pathname.match(/^\/api\/rooms\/([\w-]{22})\/socket$/)?.[1]
    if (room) {
      if (request.headers.get('upgrade') !== 'websocket') return refuse(426, 'upgrade', 'This address is for the live room.', 'Open the room page.')
      return env.ROOMS.getByName(room).fetch(request)
    }
    if (pathname === '/api/sessions' || pathname.startsWith('/api/sessions/')) return sessions(request, env, pathname)
    return refuse(404, 'address', 'There is nothing at this address.', 'Check the link.')
  },
} satisfies ExportedHandler<Env>
