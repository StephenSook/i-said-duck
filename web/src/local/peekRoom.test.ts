import { afterEach, expect, it, vi } from 'vitest'
import { sample } from '../sample.ts'
import { createHost } from './host.ts'
import { peekRoom, type PeekState } from './peekRoom.ts'

afterEach(() => vi.unstubAllGlobals())

// Use the local room for the six ends of the socket in this test only.
function practice(plant = false) {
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
      const reply = plant && msg.type === 'welcome' && msg.role === 5 ? { ...msg, extra: first } : msg
      lines.get(id)?.onmessage({ data: JSON.stringify(reply) })
    },
  })
  let opened = 0
  class Line {
    static OPEN = 1
    readyState = 1
    id = String(++opened)
    onopen = () => {}
    onmessage = (_e: { data: string }) => {}
    constructor() { lines.set(this.id, this); queueMicrotask(() => this.onopen()) }
    send(text: string) {
      const msg = JSON.parse(text)
      // Only the live server expects the second hello to confirm the seat.
      if (msg.type === 'hello' && msg.token && msg.token !== ticket.coachToken) return
      void host.hear(this.id, msg)
    }
    close() { lines.delete(this.id); host.leave(this.id) }
  }
  vi.stubGlobal('location', { origin: 'https://duck.test' })
  vi.stubGlobal('WebSocket', Line)
  vi.stubGlobal('fetch', async () => Response.json(ticket, { status: 201 }))
  let state: PeekState
  const close = peekRoom(s => { state = s })
  return {
    lines, close, get: () => state,
    async press(label: string) {
      await vi.waitFor(() => expect(state?.next?.label ?? state?.error).toBe(label))
      const button = state.next!
      button.run()
      button.run()
    },
  }
}

it('checks the replies from one seat and closes every line at the reveal', async () => {
  const room = practice()
  try {
    await room.press('Take seat 5')
    await room.press('Lock my arrow')
    await room.press('Send my reason')
    await room.press('Now show them all')
    await vi.waitFor(() => expect(room.get().shown?.answers).toHaveLength(5))
    expect(room.get()).toMatchObject({ tried: 3, early: 0, found: 5 })
    expect(room.get().replies).toHaveLength(4)
    expect(JSON.stringify(room.get().replies)).not.toMatch(/token|roomId|seatCode/i)
    expect(room.lines.size).toBe(0)
  } finally { room.close() }
})

it('raises the alarm even on a welcome the parser would discard', async () => {
  const room = practice(true)
  try {
    await room.press('Take seat 5')
    await vi.waitFor(() => expect(room.get().early).toBe(1))
    expect(room.get().error).toBeTruthy()
    expect(room.get().replies[0]?.raw).toContain('"path"')
    expect(room.get().replies[0]?.raw).not.toMatch(/token|[\w-]{22}/i)
    expect(room.lines.size).toBe(0)
  } finally { room.close() }
})

it('closes the coach and player when leaving before the reveal', async () => {
  const room = practice()
  try {
    await room.press('Take seat 5')
    await vi.waitFor(() => expect(room.get().tried).toBe(1))
    expect(room.lines.size).toBe(2)
  } finally { room.close() }
  expect(room.lines.size).toBe(0)
})
