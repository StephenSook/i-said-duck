// Plants each way a line can fail on a real server on this computer. The recorder must name the reason, the step and the time.
import { createHash } from 'node:crypto'
import { createServer, type Server } from 'node:http'
import type { AddressInfo, Socket } from 'node:net'
import type { ServerMsg } from '@duck/contracts'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { Attempt, codeOf, lookBeside, tellFailed, type Failed } from './join_watch.ts'

const text = (msg: ServerMsg) => { const body = Buffer.from(JSON.stringify(msg)); return Buffer.concat([Buffer.from([0x81, body.length]), body]) }
const goodbye = (code: number) => Buffer.from([0x88, 2, code >> 8, code & 255])
const welcome = text({ type: 'welcome', role: 1, token: 'secret-key' })
const plans: Record<string, (socket: Socket) => void> = {
  busy: (s) => { s.end('HTTP/1.1 429 Slow down\r\ncontent-length: 0\r\n\r\n') },
  reset: (s) => { s.destroy() },
  silent: () => {},
  mute: (s) => { shake(s) },
  half: (s) => { shake(s, welcome) },
  closed: (s) => { shake(s, goodbye(4010)); s.on('data', () => s.end()) },
  cut: (s) => { shake(s); setTimeout(() => s.destroy(), 50) },
  no: (s) => { shake(s, text({ type: 'refused', field: 'seatCode', why: 'Secret words.', fix: 'Secret words.' })) },
}
let key = ''
const shake = (s: Socket, ...then: Buffer[]) => {
  const accept = createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64')
  s.write(`HTTP/1.1 101 Switching Protocols\r\nupgrade: websocket\r\nconnection: Upgrade\r\nsec-websocket-accept: ${accept}\r\n\r\n`)
  for (const part of then) s.write(part)
}
let server: Server
let site = ''
const sockets = new Set<Socket>()
beforeAll(async () => {
  server = createServer((request, reply) => {
    // Never silent for long, so only a limit on the whole answer can end it.
    if (request.url === '/drip') { const drip = setInterval(() => reply.write('.'), 20); reply.on('close', () => clearInterval(drip)); return }
    reply.statusCode = request.url === '/broken' ? 503 : 200; reply.end('ok')
  })
  server.on('connection', (s) => sockets.add(s))
  server.on('upgrade', (request, socket) => { key = request.headers['sec-websocket-key']!; plans[new URL(request.url!, 'http://x').pathname.slice(1)]!(socket as Socket) })
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  site = `127.0.0.1:${(server.address() as AddressInfo).port}`
})
afterAll(() => { for (const s of sockets) s.destroy(); server.close() })

async function attempt(url: string) {
  const line = new Attempt(url)
  line.ws.onmessage = (e) => line.heard(JSON.parse(String(e.data)) as ServerMsg)
  const until = performance.now() + 700
  while (!(line.over && line.ws.readyState !== WebSocket.CLOSING) && performance.now() < until) await new Promise((done) => setTimeout(done, 10))
  const failure = line.failure()
  line.ws.close()
  return failure
}

it.each([
  ['busy', 'refused with HTTP 429', 'waiting for the line to open'],
  ['reset', 'network error UND_ERR_SOCKET', 'waiting for the line to open'],
  ['silent', 'timed out', 'waiting for the line to open'],
  ['mute', 'timed out', 'waiting for the key'],
  ['half', 'timed out', 'waiting for the first page'],
  ['closed', 'closed with code 4010', 'waiting for the key'],
  ['cut', 'cut off without a reason, code 1006', 'waiting for the key'],
  ['no', 'refused by the room, about seatCode', 'waiting for the key'],
])('names a line that is %s', async (plan, why, step) => {
  const failure = await attempt(`ws://${site}/${plan}`)
  expect(failure).toMatchObject({ why, step })
  if (why === 'timed out') expect(failure.ms).toBeGreaterThanOrEqual(690)
  else expect(failure.ms).toBeLessThan(690)
})

it('names a site that nobody can reach, and keeps two lines at once apart', async () => {
  const shut = createServer()
  await new Promise<void>((done) => shut.listen(0, '127.0.0.1', done))
  const { port } = shut.address() as AddressInfo
  await new Promise((done) => shut.close(done))
  const [gone, busy] = await Promise.all([attempt(`ws://127.0.0.1:${port}/x`), attempt(`ws://${site}/busy`)])
  expect(gone).toMatchObject({ why: 'network error ECONNREFUSED', step: 'reaching the site' })
  expect(busy.why).toBe('refused with HTTP 429')
})

it('finds the code inside a group of errors, and never repeats a text that could hold an address', () => {
  expect(codeOf(new AggregateError([new Error('no code'), Object.assign(new Error(), { code: 'ETIMEDOUT' })]))).toBe('ETIMEDOUT')
  expect(codeOf(Object.assign(new Error(), { code: 'https://private.example' }))).toBe('')
  expect(codeOf(undefined)).toBe('')
})

it('writes one line for each failed join, then the sums', () => {
  const one: Failed = { who: 'Room 03, seat 2', during: 'the first join', attempt: 1, step: 'waiting for the key', why: 'timed out', ms: 10_000, inAfter: 11_340 }
  expect(tellFailed([one, { ...one, attempt: 2, inAfter: null }])).toEqual([
    '  Room 03, seat 2, the first join, try 1: timed out, while waiting for the key, after 10.0 s. In after 11.3 s.',
    '  Room 03, seat 2, the first join, try 2: timed out, while waiting for the key, after 10.0 s. Never got in.',
    '  2 times: timed out, while waiting for the key.',
  ])
  expect(tellFailed([])).toEqual([])
})

it('looks at other files at the same time and counts what failed', async () => {
  const stop = lookBeside([{ label: 'good', url: `http://${site}/fine` }, { label: 'bad', url: `http://${site}/broken` }])
  const { seen } = await stop()
  expect(seen).toMatchObject([{ label: 'good', asked: 1, failed: 0, why: [] }, { label: 'bad', asked: 1, failed: 1, why: ['HTTP 503'] }])
})

it('gives up on a file that keeps coming in small pieces, so it can never hold up the deleting of rooms', async () => {
  const start = performance.now()
  const stop = lookBeside([{ label: 'slow', url: `http://${site}/drip` }], 300)
  const { seen } = await stop()
  expect(seen).toMatchObject([{ asked: 1, failed: 1, why: ['timed out'] }])
  expect(performance.now() - start).toBeLessThan(2000)
})
