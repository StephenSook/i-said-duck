import { exports } from 'cloudflare:workers'
import { expect, it } from 'vitest'

const get = (path: string, init?: RequestInit) => exports.default.fetch(new Request(`https://duck.test${path}`, init))

it('health gives the build id and nothing else', async () => {
  const reply = await get('/api/health')
  expect(reply.status).toBe(200)
  expect(await reply.json()).toEqual({ build: 'local' })
  expect(reply.headers.get('x-robots-tag')).toBe('noindex, nofollow')
})
it('an unknown address is a plain 404, not the web page', async () => {
  expect((await get('/api/scenes')).status).toBe(404)
  expect((await get('/api/health', { method: 'POST' })).status).toBe(405)
})
