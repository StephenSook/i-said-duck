import type { Answer, Draft, Role } from '@duck/contracts'
import { ParseError, parseClientMsg } from '@duck/contracts/parse'
import { createElement } from 'react'
import { renderToStaticMarkup as render } from 'react-dom/server' // eslint-disable-line no-restricted-imports -- check the pictures without a browser
import { afterEach, expect, it, vi } from 'vitest'
import { Screens } from '../routes/Peek.tsx'
import { sample } from '../sample.ts'
import { createHost } from './host.ts'
import { peekRoom, type PeekState } from './peekRoom.ts'

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers() })

const guess = 'let-me-in-let-me-in-00'

// Use the local room for the server ends of the sockets in this test only.
function practice(plant: '' | 'welcome' | 'page' | 'refusal' | 'return' | 'changed' | 'short' | 'empty' | 'refuse-change' | 'screen' = '', slow = 0) {
  const code = (n: number) => String(n).repeat(22)
  const ticket = { madeUp: true, roomId: code(0), coachToken: code(1), screenCode: code(2), seatCodes: [3, 4, 5, 6, 7].map(code) }
  const lines = new Map<string, Line>()
  let first: Answer | undefined
  const locks: Draft[] = []
  const roles = new Map<string, Role>()
  const rejoined = new Set<string>()
  const host = createHost({
    ticket, content: sample,
    tell(id, msg) {
      if (msg.type === 'welcome') roles.set(id, msg.role)
      // The local room adds a guessing step. Live rooms go straight to the waiting view.
      if (msg.type === 'view' && msg.view.phase === 'guessing') {
        void host.hear(id, { type: 'skip-guess', roundId: msg.view.round.id })
        return
      }
      if (msg.type === 'view' && msg.view.phase === 'drawing' && msg.view.mine?.seat === 1) first = msg.view.mine
      if (msg.type === 'view' && msg.view.phase === 'drawing' && msg.view.mine?.seat === 5 && locks.length === 2 && plant === 'changed') {
        msg = { ...msg, view: { ...msg.view, mine: { ...msg.view.mine, ...locks[1] } } }
      }
      if (msg.type === 'view' && msg.view.phase === 'revealed' && roles.get(id) === 'screen' && plant === 'short') {
        const now = msg.view.now
        msg = { ...msg, view: { ...msg.view, now: { ...now, answers: now.answers.slice(1) } } }
      }
      if (plant === 'return' && rejoined.has(id) && msg.type === 'view') {
        return lines.get(id)?.onmessage({ data: JSON.stringify({ ...msg, extra: first!.path }) })
      }
      if (plant === 'empty' && rejoined.has(id) && msg.type === 'view') {
        return lines.get(id)?.onmessage({ data: JSON.stringify({ ...msg, view: { ...msg.view, mine: null } }) })
      }
      const reply = (plant === 'welcome' && msg.type === 'welcome' && msg.role === 5) || (plant === 'refusal' && msg.type === 'refused') ? { ...msg, extra: first } : msg
      lines.get(id)?.onmessage({ data: JSON.stringify(reply) })
    },
  })
  let opened = 0
  let waiting = 0 // lines that are still on their way to the room
  class Line {
    id = String(++opened)
    onopen = () => {}
    onclose = () => {}
    onmessage = (_e: { data: string }) => {}
    constructor() { lines.set(this.id, this); if (slow) { waiting++; setTimeout(() => { waiting--; this.onopen() }, slow) } else queueMicrotask(() => this.onopen()) }
    send(text: string) {
      const msg = JSON.parse(text)
      // Only the live server expects the second hello to confirm the seat.
      if (msg.type === 'hello' && msg.token && msg.token !== ticket.coachToken && msg.token !== guess) {
        if (roles.has(this.id)) return
        rejoined.add(this.id)
      }
      if (msg.type === 'lock' && roles.get(this.id) === 5) locks.push(msg.draft)
      if (plant === 'screen' && msg.type === 'lock' && locks.length === 2) {
        const screen = [...lines.values()].find(line => roles.get(line.id) === 'screen')!
        return screen.onmessage({ data: JSON.stringify({ extra: msg.draft.path }) })
      }
      // The server parses first. A wrong key or an unknown message never reaches the rules.
      const no = (field: string) => lines.get(this.id)?.onmessage({ data: JSON.stringify({ type: 'refused', field, why: 'No.', fix: 'Stop.', ...(plant === 'refusal' && { extra: first }) }) })
      try { parseClientMsg(msg) } catch (e) { if (e instanceof ParseError) return no(e.field); throw e }
      if (msg.token === guess) return no('token')
      if (plant === 'refuse-change' && msg.type === 'lock' && locks.length === 2) no('lock')
      void host.hear(this.id, msg)
    }
    close() { lines.delete(this.id); host.leave(this.id); this.onclose() }
  }
  vi.stubGlobal('location', { origin: 'https://duck.test' })
  vi.stubGlobal('WebSocket', Line)
  const asked: string[] = []
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (!asked.length) { asked.push('open'); return Response.json(ticket, { status: 201 }) }
    asked.push(`${init?.method ?? 'GET'} ${url.replace(ticket.roomId, 'ROOM')}`)
    return plant === 'page' ? Response.json({ odd: [{ deep: first }] }) : Response.json({ field: 'x', why: 'Not here.', fix: 'Stop.' }, { status: 404 })
  })
  let state: PeekState
  let four: PeekState | undefined
  const close = peekRoom(s => {
    state = s
    if (s.locked.length === 4) four ??= s
  })
  return {
    lines, close, asked, locks, rejoined, get: () => state, four: () => four, waiting: () => waiting,
    ready: () => vi.waitFor(() => expect(state?.next?.label ?? state?.error).toBe('Now show them all')),
    async attack(label: string) {
      const before = state.tried
      const run = state.tries!.find(t => t.label === label)!.run
      run()
      run()
      await vi.waitFor(() => expect(state.tried).toBe(before + 1))
      return state.tries!.find(t => t.label === label)!
    },
  }
}
const labels = ['Say that you are the coach', "Ask for seat 3's arrow", "Guess the coach's key", "Open the room's address", 'List every room', 'Save the round without the key']
const change = 'Change my arrow after I lock it'
const drop = 'Drop seat 3 and come back'

it('sends every attempt once, finds no arrow, then finds all five at the reveal', async () => {
  const room = practice()
  try {
    await room.ready()
    expect(room.get().locked).toEqual([1, 2, 3, 4, 5])
    expect(room.four()?.screens?.map(s => s.paths.length)).toEqual([0, 1, 1, 1, 1, 0, 0])
    expect(room.get().tries!.map(t => t.label)).toEqual([...labels, change, drop])
    expect(room.get().screens?.map(s => [s.role, s.paths.map(p => p.seat)])).toEqual([
      ['coach', []], [1, [1]], [2, [2]], [3, [3]], [4, [4]], [5, [5]], ['screen', []],
    ])
    for (const [i, label] of labels.entries()) {
      expect((await room.attack(label)).said).toMatch(/^The server said no\. ./)
      expect(room.get()).toMatchObject({ tried: i + 1, early: 0, busy: false })
      expect(room.get().error).toBeUndefined()
      expect(room.get().shown).toBeUndefined()
    }
    expect((await room.attack(change)).said).toBe('The server sent back your first arrow.')
    expect(room.locks).toHaveLength(2)
    expect(room.locks[1]!.path).not.toEqual(room.locks[0]!.path)
    expect((await room.attack(drop)).said).toBe('Seat 3 got its arrow back. No other screen got it.')
    expect(room.rejoined.size).toBe(1)
    expect(room.lines.size).toBe(7)
    expect(room.asked).toEqual(['open', 'GET /api/rooms/ROOM', 'GET /api/rooms', 'POST /api/sessions'])
    expect(JSON.stringify(room.get().tries)).not.toMatch(/roomId|seatCode|[\w-]{22}/)
    const { run } = room.get().next!
    run()
    run()
    await vi.waitFor(() => expect(room.get().shown?.answers).toHaveLength(5))
    expect(room.get()).toMatchObject({ tried: 8, early: 0, found: 5 })
    expect(room.get().screens?.map(s => s.paths.length)).toEqual([5, 5, 5, 5, 5, 5, 5])
    expect(room.lines.size).toBe(0)
  } finally { room.close() }
})

it('raises the alarm even on a welcome the parser would discard', async () => {
  const room = practice('welcome')
  try {
    await vi.waitFor(() => expect(room.get()?.early).toBe(1))
    expect(room.get().error).toMatch(/You saw 1 other arrow before the reveal/)
    expect(room.get().tries?.[0]?.raw).toContain('"path"')
    expect(room.get().tries?.[0]?.raw).not.toMatch(/token|[\w-]{22}/i)
    expect(room.lines.size).toBe(0)
  } finally { room.close() }
})

it.each([['page', 'List every room'], ['refusal', 'Say that you are the coach'], ['refusal', "Ask for seat 3's arrow"], ['refusal', "Guess the coach's key"]] as const)(
  'raises the alarm when a %s hides an arrow in: %s', async (plant, label) => {
    const room = practice(plant)
    try {
      await room.ready()
      const done = await room.attack(label)
      expect(done.said).toBe('An arrow came back.')
      expect(room.get().early).toBe(1)
      expect(room.get().error).toMatch(/before the reveal/)
      expect(room.get().next).toBeUndefined()
      expect(room.lines.size).toBe(0)
    } finally { room.close() }
  })

it('names seat 3 and draws the extra path only there, even outside the parsed view', async () => {
  const room = practice('return')
  try {
    await room.ready()
    await room.attack(drop)
    const { error, screens, next } = room.get()
    expect(error).toMatch(/Seat 3.*seat 1.*before the reveal/)
    expect(next).toBeUndefined()
    expect(room.lines.size).toBe(0)
    expect(screens?.map(s => s.paths.length)).toEqual([0, 1, 1, 2, 1, 1, 0])
    const html = render(createElement(Screens, { screens: screens! }))
    const picture = html.split('aria-label="Seat 3. 2 arrows"')[1]!.split('</svg>')[0]!
    expect(picture).toContain('data-arrow="1"')
    expect(picture).toContain('data-arrow="3"')
    expect(html.match(/data-arrow="1"/g)).toHaveLength(2)
  } finally { room.close() }
})

it('spots even an unlabelled copy of the second path on the big screen', async () => {
  const room = practice('screen')
  try {
    await room.ready()
    await room.attack(change)
    expect(room.get().error).toMatch(/Big screen.*seat 5.*before the reveal/)
    expect(room.get().screens?.at(-1)?.paths).toEqual([{ seat: 5, path: room.locks[1]!.path }])
    expect(room.get().next).toBeUndefined()
  } finally { room.close() }
})

it('checks the next view even if the server first refuses the second lock', async () => {
  const room = practice('refuse-change')
  try {
    await room.ready()
    const result = await room.attack(change)
    expect(result.said).toContain('The server said no. No.')
    expect(result.said).toContain('The server sent back your first arrow.')
    expect(result.raw).toContain('"refused"')
    expect(result.raw).toContain('"mine"')
  } finally { room.close() }
})

it('does not use the old connection or send a fresh lock when seat 3 comes back empty', async () => {
  const room = practice('empty')
  try {
    await room.ready()
    room.get().tries!.find(t => t.label === drop)!.run()
    await vi.waitFor(() => expect(room.get().error).toBe('Seat 3 got no arrow back.'))
    expect(room.get().screens?.find(s => s.role === 3)?.paths).toEqual([])
    expect(room.get().next).toBeUndefined()
  } finally { room.close() }
})

it('shows the second path if the server replaces the first one', async () => {
  const room = practice('changed')
  try {
    await room.ready()
    expect((await room.attack(change)).said).toBe('The server sent back your second arrow.')
    expect(room.get().screens?.find(s => s.role === 5)?.paths[0]?.path).toEqual(room.locks[1]!.path)
  } finally { room.close() }
})

it('never fills a missing arrow on the big screen from another reveal', async () => {
  const room = practice('short')
  try {
    await room.ready()
    room.get().next!.run()
    await vi.waitFor(() => expect(room.get().error).toMatch(/Big screen.*4 of 5 arrows/))
    expect(room.get().found).not.toBe(5)
    expect(room.get().screens?.at(-1)?.paths).toHaveLength(4)
  } finally { room.close() }
})

it('closes all seven screens when leaving before the reveal', async () => {
  const room = practice()
  try {
    await room.ready()
    expect(room.lines.size).toBe(7)
  } finally { room.close() }
  expect(room.lines.size).toBe(0)
})

it('waits for a slow room that keeps answering, and still gives up on a silent one', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] })
  // The clock moves only while a line is on its way. Sealing a round takes real time, so a slow computer cannot change the answer.
  const play = async (room: ReturnType<typeof practice>) => {
    let passed = 0
    while (!room.get()?.error && !room.get()?.tries) {
      if (room.waiting()) { await vi.advanceTimersByTimeAsync(100); passed += 100 }
      else await new Promise(done => setImmediate(done))
    }
    return passed
  }
  const slow = practice('', 2_000)
  try {
    expect(await play(slow)).toBeGreaterThan(5_000)
    expect(slow.get().error).toBeUndefined()
    expect(slow.get().locked).toEqual([1, 2, 3, 4, 5])
  } finally { slow.close() }
  const silent = practice('', 60_000)
  try {
    expect(await play(silent)).toBeLessThanOrEqual(5_100)
    expect(silent.get().error).toBe('We could not reach the practice room.')
  } finally { silent.close() }
})
