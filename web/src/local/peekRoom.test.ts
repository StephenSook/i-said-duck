import { ParseError, parseClientMsg } from '@duck/contracts/parse'
import { afterEach, expect, it, vi } from 'vitest'
import { sample } from '../sample.ts'
import { createHost } from './host.ts'
import { peekRoom, type PeekState } from './peekRoom.ts'

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers() })

const guess = 'let-me-in-let-me-in-00'

// Use the local room for the six ends of the socket in this test only.
function practice(plant: '' | 'welcome' | 'page' | 'refusal' = '', slow = 0) {
  const code = (n: number) => String(n).repeat(22)
  const ticket = { madeUp: true, roomId: code(0), coachToken: code(1), screenCode: code(2), seatCodes: [3, 4, 5, 6, 7].map(code) }
  const lines = new Map<string, Line>()
  let first: unknown
  const host = createHost({
    ticket, content: sample,
    tell(id, msg) {
      // The local room adds a guessing step. Live rooms go straight to the waiting view.
      if (msg.type === 'view' && msg.view.phase === 'guessing') {
        void host.hear(id, { type: 'skip-guess', roundId: msg.view.round.id })
        return
      }
      if (msg.type === 'view' && msg.view.phase === 'drawing' && msg.view.mine?.seat === 1) first = msg.view.mine
      const reply = (plant === 'welcome' && msg.type === 'welcome' && msg.role === 5) || (plant === 'refusal' && msg.type === 'refused') ? { ...msg, extra: first } : msg
      lines.get(id)?.onmessage({ data: JSON.stringify(reply) })
    },
  })
  let opened = 0
  let waiting = 0 // lines that are still on their way to the room
  class Line {
    static OPEN = 1
    readyState = 1
    id = String(++opened)
    onopen = () => {}
    onmessage = (_e: { data: string }) => {}
    constructor() { lines.set(this.id, this); if (slow) { waiting++; setTimeout(() => { waiting--; this.onopen() }, slow) } else queueMicrotask(() => this.onopen()) }
    send(text: string) {
      const msg = JSON.parse(text)
      // Only the live server expects the second hello to confirm the seat.
      if (msg.type === 'hello' && msg.token && msg.token !== ticket.coachToken && msg.token !== guess) return
      // The server parses first. A wrong key or an unknown message never reaches the rules.
      const no = (field: string) => lines.get(this.id)?.onmessage({ data: JSON.stringify({ type: 'refused', field, why: 'No.', fix: 'Stop.', ...(plant === 'refusal' && { extra: first }) }) })
      try { parseClientMsg(msg) } catch (e) { if (e instanceof ParseError) return no(e.field); throw e }
      if (msg.token === guess) return no('token')
      void host.hear(this.id, msg)
    }
    close() { lines.delete(this.id); host.leave(this.id) }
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
  const close = peekRoom(s => { state = s })
  return {
    lines, close, asked, get: () => state, waiting: () => waiting,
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

it('sends every attempt once, finds no arrow, then finds all five at the reveal', async () => {
  const room = practice()
  try {
    await room.ready()
    expect(room.get().locked).toEqual([1, 2, 3, 4, 5])
    expect(room.get().tries!.map(t => t.label)).toEqual(labels)
    for (const [i, label] of labels.entries()) {
      expect((await room.attack(label)).said).toMatch(/^The server said no\. ./)
      expect(room.get()).toMatchObject({ tried: i + 1, early: 0, busy: false })
      expect(room.get().error).toBeUndefined()
      expect(room.get().shown).toBeUndefined()
    }
    expect(room.asked).toEqual(['open', 'GET /api/rooms/ROOM', 'GET /api/rooms', 'POST /api/sessions'])
    expect(JSON.stringify(room.get().tries)).not.toMatch(/roomId|seatCode|[\w-]{22}/)
    const { run } = room.get().next!
    run()
    run()
    await vi.waitFor(() => expect(room.get().shown?.answers).toHaveLength(5))
    expect(room.get()).toMatchObject({ tried: 6, early: 0, found: 5 })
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

it('closes the coach and player when leaving before the reveal', async () => {
  const room = practice()
  try {
    await room.ready()
    expect(room.lines.size).toBe(2)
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
