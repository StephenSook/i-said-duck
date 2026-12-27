import type { ClientMsg, ServerMsg } from '@duck/contracts'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { connect, type RoomLink } from '../local/link.ts'
import { ANSWER_MS, PING_MS, TRIES, dialRoom } from './dial.ts'

/** A line the test holds the other end of. It says nothing by itself, which is the fault we saw live. */
class Line {
  static OPEN = 1
  static all: Line[] = []
  readyState = 0
  said: string[] = []
  onopen = () => {}
  onclose: (e: { code: number }) => void = () => {}
  onmessage: (e: { data: string }) => void = () => {}
  constructor(readonly url: string) { Line.all.push(this) }
  send(text: string) { this.said.push(text) }
  close() { this.readyState = 3 }
  open() { this.readyState = 1; this.onopen() }
  drop(code = 1006) { this.readyState = 3; this.onclose({ code }) }
  hear(msg: ServerMsg | 'pong') { this.onmessage({ data: msg === 'pong' ? msg : JSON.stringify(msg) }) }
  letIn() { this.open(); this.hear({ type: 'welcome', role: 1, token: 'key-1' }); this.hear({ type: 'view', view: { phase: 'waiting-for-coach' } }) }
}
const last = () => Line.all.at(-1)!
const CODE = '{"type":"hello","seatCode":"code-1"}'
const KEY = '{"type":"hello","token":"key-1"}'
let link: RoomLink
const join = (how: { seatCode?: string } = { seatCode: 'code-1' }) => { link = connect({ roomId: 'room', ...how, remember: false, dial: dialRoom }) }

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('WebSocket', Line)
  vi.stubGlobal('location', { origin: 'https://duck.test' })
  Line.all = []
})
afterEach(() => { link.close(); vi.useRealTimers(); vi.unstubAllGlobals() })

it('a line that opens and never answers is closed after 5 seconds and tried again, with a growing wait', () => {
  join()
  expect(last().url).toBe('wss://duck.test/api/rooms/room/socket')
  expect(link.get().at).toBe('joining')
  for (const wait of [1000, 2000, 4000]) {
    const silent = last()
    const lines = Line.all.length
    silent.open()
    expect(silent.said).toEqual([CODE])
    vi.advanceTimersByTime(ANSWER_MS - 1)
    expect(silent.readyState).toBe(1)
    vi.advanceTimersByTime(1)
    expect([silent.readyState, link.get().at]).toEqual([3, 'left'])
    vi.advanceTimersByTime(wait - 1)
    expect(Line.all.length).toBe(lines)
    vi.advanceTimersByTime(1)
    expect(Line.all.length).toBe(lines + 1)
  }
  const silent = Line.all[0]!
  last().letIn()
  expect(link.get()).toMatchObject({ at: 'open', role: 1 })
  silent.hear({ type: 'refused', field: 'x', why: 'Too', fix: 'late.' })
  expect(link.get().fault).toBe(null)
})

it('a line that never even opens is tried again too', () => {
  join()
  vi.advanceTimersByTime(ANSWER_MS + 1000)
  expect(Line.all.length).toBe(2)
})

it('a room that answers pings but never the join does not keep a phone waiting', () => {
  join()
  // Every line opens at once and answers each ping, and nothing else.
  for (let ms = 0; ms < 60_000; ms += 100) {
    const line = last()
    if (line.readyState === 0) line.open()
    if (line.said.at(-1) === 'ping') { line.said.push('answered'); line.hear('pong') }
    vi.advanceTimersByTime(100)
  }
  expect(Line.all.length).toBe(TRIES)
  expect(link.get().at).toBe('refused')
})

it('a dropped phone comes back with its key, never with its code, and never stops trying', () => {
  join()
  last().letIn()
  expect(last().said).toEqual([CODE, KEY]) // the key is used at once, so the room knows it arrived
  for (let i = 0; i < TRIES * 2; i++) { last().drop(); expect(link.get().at).toBe('left'); vi.advanceTimersByTime(10_000) }
  last().letIn()
  expect(last().said[0]).toBe(KEY)
  expect(link.get().at).toBe('open')
})

it('an open line that goes silent is noticed', () => {
  join()
  last().letIn()
  last().hear('pong')
  vi.advanceTimersByTime(PING_MS)
  expect(last().said.at(-1)).toBe('ping')
  last().hear('pong')
  vi.advanceTimersByTime(ANSWER_MS)
  expect(link.get().at).toBe('open')
  vi.advanceTimersByTime(PING_MS)
  expect(link.get().at).toBe('left')
})

it('a phone that was never let in gives up and says why', () => {
  join()
  vi.advanceTimersByTime(10 * 60_000)
  expect(Line.all.length).toBe(TRIES)
  expect(link.get()).toMatchObject({ at: 'refused', fault: 'The room did not answer. Check the connection, then reload this page.' })
})

it.each([
  ['the room is gone', () => { last().letIn(); last().drop(4004) }, 'no-room'],
  ['the code is refused', () => { last().open(); last().hear({ type: 'refused', field: 'seatCode', why: 'No.', fix: 'Ask.' }) }, 'refused'],
  ['another page took the seat', () => { last().letIn(); last().drop(4009) }, 'refused'],
])('does not try again when %s', (_, end, at) => {
  join()
  end()
  vi.advanceTimersByTime(10 * 60_000)
  expect([Line.all.length, link.get().at]).toEqual([1, at])
})

it('a page with no code and no key waits for one', () => {
  join({})
  last().open()
  vi.advanceTimersByTime(10 * 60_000)
  expect([Line.all.length, link.get().at]).toEqual([1, 'refused'])
})

const LOCK: ClientMsg = { type: 'lock', roundId: 'round-1', draft: { path: [{ x: 1, y: 1 }], leaveAt: 0, stamp: null, endLevel: 0, hold: true } }
it('a lock sent while the line is closing goes out exactly once, on the next line', () => {
  join()
  last().letIn()
  last().readyState = 2 // closing, and this page has not been told yet
  link.send(LOCK)
  expect(link.get()).toMatchObject({ held: true, waiting: false })
  last().drop()
  vi.advanceTimersByTime(1000)
  last().letIn()
  expect(Line.all.flatMap((l) => l.said).filter((s) => s.includes('"lock"'))).toEqual([JSON.stringify(LOCK)])
  expect(link.get().held).toBe(false)
})

it('a welcome with no view after it is not an answer, even while pings are answered', () => {
  join()
  // Every line lets the phone in, answers each ping, and never shows it anything.
  for (let ms = 0; ms < 60_000; ms += 100) {
    const line = last()
    if (line.readyState === 0) { line.open(); line.hear({ type: 'welcome', role: 1, token: 'key-1' }) }
    if (line.said.at(-1) === 'ping') { line.said.push('answered'); line.hear('pong') }
    vi.advanceTimersByTime(100)
    if (ms === ANSWER_MS) expect([Line.all[0]!.readyState, link.get().at]).toEqual([3, 'left'])
  }
  expect(Line.all.length).toBe(6) // 5 seconds each, with 1, 2, 4, 8, then 10 seconds between
  vi.advanceTimersByTime(ANSWER_MS)
  last().letIn()
  expect(link.get().at).toBe('open')
})

it.each([['drops', () => last().drop()], ['goes silent', () => { vi.advanceTimersByTime(PING_MS + ANSWER_MS) }], ['never opens', () => { vi.advanceTimersByTime(ANSWER_MS) }]])(
  'a page that closes the moment its line %s gets no new tries', (how, end) => {
    const wire = dialRoom('room', { mismatch() {}, open: () => { wire.send(LOCK) }, message() {}, lost: () => wire.close() })
    if (how !== 'never opens') last().letIn()
    end()
    vi.advanceTimersByTime(10 * 60_000)
    expect(Line.all.length).toBe(1)
    expect(wire.send(LOCK)).toBe(false)
  })
