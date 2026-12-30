import { readFileSync } from 'node:fs'
import { afterEach, expect, it, vi } from 'vitest'
import { lock, open, remove, restartVisit, save } from './session.ts'
import { keep, kept } from './keep.ts'

const id = 'a'.repeat(22)
const key = 'b'.repeat(22)
const draft = { path: [{ x: 1, y: 2 }], leaveAt: 0, stamp: null, endLevel: 0, hold: true as const }
const fault = { field: 'id', why: 'missing', fix: 'ask the coach' }

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

it('a known offline lock never starts a request, unlike a lost reply', async () => {
  const send = vi.fn().mockRejectedValue(new Error('lost'))
  vi.stubGlobal('fetch', send)
  vi.stubGlobal('navigator', { onLine: false })
  await expect(lock(id, draft)).rejects.toMatchObject({ kind: 'offline' })
  expect(send).not.toHaveBeenCalled()
  vi.stubGlobal('navigator', { onLine: true })
  await expect(lock(id, draft)).rejects.toMatchObject({ kind: 'connection' })
  expect(send).toHaveBeenCalledTimes(1)
})

it.each(['pending', key])('a fresh drawing clears only this visit and its drafts (%s)', marker => {
  const slot = 'duck-visit-' + id
  const other = 'duck-visit-' + key
  keep(slot, marker)
  keep(other, 'pending')
  keep(slot + '-draft-1', draft)
  keep(slot + '-draft-5', draft)
  expect(kept(slot)).toBe(marker)
  restartVisit(id)
  expect(kept(slot)).toBeNull()
  expect(kept(slot + '-draft-1')).toBeNull()
  expect(kept(slot + '-draft-5')).toBeNull()
  expect(kept(other)).toBe('pending')
})

it('sends keys only as bearer headers and sends only the draft to lock', async () => {
  const send = vi.fn()
    .mockResolvedValueOnce(Response.json({ id, deleteKey: key }, { status: 201 }))
    .mockResolvedValueOnce(Response.json(fault, { status: 404 }))
    .mockResolvedValueOnce(Response.json({}, { status: 422 }))
    .mockResolvedValueOnce(new Response(null, { status: 204 }))
  vi.stubGlobal('fetch', send)
  expect(await save(id, key)).toEqual({ id, deleteKey: key })
  await expect(open(id, key)).rejects.toThrow('missing')
  await expect(lock(id, draft)).rejects.toThrow('drawing')
  await remove(id, key)
  expect(send.mock.calls.map(([url, init]) => [url, init.method, new Headers(init.headers).get('authorization'), init.body])).toEqual([
    ['/api/sessions', 'POST', 'Bearer ' + key, JSON.stringify({ roomId: id })],
    ['/api/sessions/' + id, 'GET', 'Bearer ' + key, undefined],
    ['/api/sessions/' + id + '/lock', 'POST', null, JSON.stringify({ draft })],
    ['/api/sessions/' + id, 'DELETE', 'Bearer ' + key, undefined],
  ])
})

it('distinguishes a static page, bad data and a lost connection', async () => {
  vi.stubGlobal('fetch', vi.fn()
    .mockResolvedValueOnce(new Response('<html></html>', { headers: { 'Content-Type': 'text/html' } }))
    .mockResolvedValueOnce(Response.json({ id, round: {} }))
    .mockRejectedValueOnce(new Error(key)))
  await expect(open(id)).rejects.toThrow('no room server')
  await expect(open(id)).rejects.toThrow('could not read')
  await expect(open(id)).rejects.toThrow('Check your connection.')
})

it('stops waiting for the body after five seconds', async () => {
  vi.useFakeTimers()
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
    ok: true, status: 200, headers: new Headers({ 'content-type': 'application/json' }),
    json: () => new Promise(() => {}),
  }))
  const result = expect(open(id)).rejects.toThrow('took too long')
  await vi.advanceTimersByTimeAsync(5000)
  await result
})

it('checks closed and opened replies with the made-up room examples', async () => {
  const fixture = (name: string) => JSON.parse(readFileSync(
    new URL('../../../contracts/fixtures/server/view-' + name + '.json', import.meta.url), 'utf8',
  )).msg.view
  const { round } = fixture('drawing')
  const { line, card } = fixture('finished')
  const result = { visitorToken: key, mine: draft, session: { id, line, card, rounds: [fixture('revealed').now], savedAt: '2026-12-27' } }
  vi.stubGlobal('fetch', vi.fn()
    .mockResolvedValueOnce(Response.json({ id, round }))
    .mockResolvedValueOnce(Response.json({ id, round: { ...round, answers: [] } }))
    .mockResolvedValueOnce(Response.json(result))
    .mockResolvedValueOnce(Response.json(result))
    .mockResolvedValueOnce(Response.json(result)))
  expect(await open(id)).toEqual({ id, round })
  await expect(open(id)).rejects.toThrow('could not read')
  expect(await lock(id, draft)).toEqual(result)
  expect(await open(id, key)).toEqual(result)
  await expect(open(id)).rejects.toThrow('could not read')
  result.session.rounds[0].reasons = [{ seat: 1, reason: { word: 'Someone', basis: 'chose-it', feel: 'guessing' } }]
  vi.stubGlobal('fetch', vi.fn(async () => Response.json(result)))
  const old = await lock(id, draft)
  expect(old.session.rounds[0]?.feelCount).toEqual({ sure: 0, guessing: 1 })
  expect(JSON.stringify(old)).not.toContain('"feel":')
})

it('a refused drawing shows why and what to do, and only when the reply is one of ours', async () => {
  const say = (status: number, body: unknown) => vi.stubGlobal('fetch', vi.fn(async () => Response.json(body, { status })))
  const walls = { field: 'path', why: 'That is behind a wall.', fix: 'Drag from your dot and go around it.' }
  say(422, walls)
  await expect(lock(id, draft)).rejects.toMatchObject({ kind: 'drawing', message: 'That is behind a wall. Drag from your dot and go around it.' })
  for (const [status, body] of [[422, { ...walls, more: 1 }], [422, { field: 'path', why: 5, fix: '' }], [422, null], [400, walls]] as const) {
    say(status, body)
    await expect(lock(id, draft)).rejects.toMatchObject({ kind: 'drawing', message: 'The server could not use this drawing. Try another path.' })
  }
})
