import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import type { ClientMsg, NearbyMsg, ServerMsg, View } from './types.ts'
import { MAX, ParseError, parseClientMsg, parseNearbyMsg, parseServerMsg } from './parse.ts'

type Example = { name: string; msg: Record<string, unknown> }
const load = (who: 'client' | 'server' | 'nearby' | 'new-code'): Example[] => {
  const dir = new URL(`../fixtures/${who}/`, import.meta.url)
  return readdirSync(dir).map((name) => {
    const file = JSON.parse(readFileSync(new URL(name, dir), 'utf8')) as { madeUp: boolean; msg: Record<string, unknown> }
    expect(file.madeUp, `${name} must say it is made up`).toBe(true)
    return { name, msg: file.msg }
  })
}
// The new seat code has its own folder. Tests of the phone apps count the files in the other two, and those apps do not know it yet.
const newCode = load('new-code')
const client = [...load('client'), ...newCode.filter((e) => e.name === 'ask.json')]
const server = [...load('server'), ...newCode.filter((e) => e.name !== 'ask.json')]
const nearby = load('nearby')
const lock = client.find((e) => e.name === 'lock.json')!.msg

/** Every object inside a message, with the path to it. */
function* objects(value: unknown, at = ''): Generator<{ at: string; keys: string[] }> {
  if (typeof value !== 'object' || value === null) return
  if (!Array.isArray(value)) yield { at, keys: Object.keys(value) }
  for (const [key, inner] of Object.entries(value)) yield* objects(inner, at ? `${at}.${key}` : key)
}
function changed(msg: unknown, at: string, change: (target: Record<string, unknown>) => void): unknown {
  const copy = structuredClone(msg)
  const target = at === '' ? copy : at.split('.').reduce((o, key) => (o as Record<string, unknown>)[key], copy)
  change(target as Record<string, unknown>)
  return copy
}
const refusal = (run: () => unknown): ParseError => {
  try { run() } catch (e) { if (e instanceof ParseError) return e; throw e }
  throw new Error('nothing was refused')
}

describe('one example file per message', () => {
  // These lists fail to compile when a message is added to the contract and not here.
  const clientTypes: Record<ClientMsg['type'], true> = {
    hello: true, pick: true, lock: true, seal: true, reveal: true, reason: true, next: true, guess: true, 'skip-guess': true, 'coach-reading': true, finish: true, 'new-code': true,
  }
  const serverTypes: Record<ServerMsg['type'], true> = { welcome: true, view: true, refused: true, 'new-code': true }
  const nearbyTypes: Record<NearbyMsg['type'], true> = {
    join: true, joined: true, key: true, keys: true, round: true, commit: true, list: true, 'list-signed': true, 'all-signed': true,
    open: true, reason: true, opened: true, 'coach-open': true,
  }
  const phases: Record<View['phase'], true> = {
    lobby: true, 'waiting-for-coach': true, writing: true, drawing: true, 'coach-waiting': true, revealed: true, guessing: true, finished: true,
  }
  it('covers every message and every view', () => {
    expect(new Set(client.map((e) => e.msg.type))).toEqual(new Set(Object.keys(clientTypes)))
    expect(new Set(server.map((e) => e.msg.type))).toEqual(new Set(Object.keys(serverTypes)))
    expect(new Set(nearby.map((e) => e.msg.type))).toEqual(new Set(Object.keys(nearbyTypes)))
    expect(new Set(server.flatMap((e) => (e.msg.view ? [(e.msg.view as View).phase] : [])))).toEqual(new Set(Object.keys(phases)))
  })
  it.each(client)('client $name reads back the same', ({ msg }) => expect(parseClientMsg(msg)).toEqual(msg))
  it.each(server)('server $name reads back the same', ({ msg }) => expect(parseServerMsg(msg)).toEqual(msg))
  it.each(nearby)('nearby $name reads back the same, and an extra field is refused', ({ msg }) => {
    expect(parseNearbyMsg(msg)).toEqual(msg)
    for (const { at } of objects(msg)) expect(refusal(() => parseNearbyMsg(changed(msg, at, (o) => { o.isCoach = true }))).field).toContain('isCoach')
  })
})

describe('rejects_unknown_fields', () => {
  it('an answer carrying isCoach is refused, and the error names the field', () => {
    const e = refusal(() => parseClientMsg({ ...lock, isCoach: true }))
    expect(e.field).toBe('isCoach')
    expect(e.message).toContain('isCoach')
  })
  it('a client can never name its own seat', () => {
    expect(refusal(() => parseClientMsg({ ...lock, seat: 1 })).field).toBe('seat')
    expect(refusal(() => parseClientMsg(changed(lock, 'draft', (d) => { d.seat = 1 }))).field).toBe('draft.seat')
  })
  const cases = [...client.map((e) => ({ ...e, parse: parseClientMsg })), ...server.map((e) => ({ ...e, parse: parseServerMsg })), ...nearby.map((e) => ({ ...e, parse: parseNearbyMsg }))]
  it.each(cases)('$name refuses an extra field at every depth', ({ msg, parse }) => {
    for (const { at } of objects(msg)) {
      const e = refusal(() => parse(changed(msg, at, (o) => { o.isCoach = true })))
      expect(e.field).toBe(at ? `${at}.isCoach` : 'isCoach')
    }
  })
  it.each(cases)('$name refuses a missing field at every depth', ({ msg, parse }) => {
    for (const { at, keys } of objects(msg)) for (const key of keys) {
      if (key === 'strokeMs' || key === 'hold' || key === 'feel' || key === 'feelCount' || (key === 'coachReading' && msg.type === 'view')) continue // the only optional fields
      if (at === 'view' && (msg.view as View).phase === 'writing' && (key === 'seats' || key === 'habits')) continue // a practice room leaves them out
      refusal(() => parse(changed(msg, at, (o) => { delete o[key] })))
    }
  })
  it('names that every object already has are unknown too', () => {
    expect(refusal(() => parseClientMsg(JSON.parse('{"type":"pick","habitId":"h","__proto__":{}}'))).field).toBe('__proto__')
    expect(refusal(() => parseClientMsg({ type: 'constructor' })).field).toBe('type')
  })
})

describe('refuses input that is not a message', () => {
  it.each([undefined, null, 7, 'pick', [], {}, { type: 'nope' }])('%j', (raw) => { refusal(() => parseClientMsg(raw)) })
  it('a hello with both a code and a token', () => {
    expect(refusal(() => parseClientMsg({ type: 'hello', seatCode: 'a', token: 'b' })).field).toBe('seatCode')
  })
  it.each([
    ['draft.leaveAt', (d: Record<string, unknown>) => { d.leaveAt = -1 }],
    ['draft.leaveAt', (d: Record<string, unknown>) => { d.leaveAt = Infinity }],
    ['draft.path.0.x', (d: Record<string, unknown>) => { d.path = [{ x: NaN, y: 0 }] }],
    ['draft.path', (d: Record<string, unknown>) => { d.path = Array(MAX.points + 1).fill({ x: 0, y: 0 }) }],
    ['draft.stamp.at', (d: Record<string, unknown>) => { d.stamp = { ability: 'drone', at: 2 } }],
  ])('a bad number or size in %s', (field, change) => {
    expect(refusal(() => parseClientMsg(changed(lock, 'draft', change))).field).toBe(field)
  })
  it('a hold that also moves, waits, or says false', () => {
    const hold = client.find((e) => e.name === 'lock-hold.json')!.msg
    const field = (change: (d: Record<string, unknown>) => void) => refusal(() => parseClientMsg(changed(hold, 'draft', change))).field
    expect(field((d) => { d.path = [{ x: 0, y: 0 }, { x: 5, y: 0 }] })).toBe('draft.path')
    expect(field((d) => { d.path = [] })).toBe('draft.path')
    expect(field((d) => { d.leaveAt = 3 })).toBe('draft.leaveAt')
    expect(field((d) => { d.hold = false })).toBe('draft.hold')
  })
  it('a correction that names a seat twice, a seat that is not there, or brings a verdict of its own', () => {
    const msg = client.find((e) => e.name === 'coach-reading.json')!.msg
    for (const [bad, field] of [[[1, 1], 'coachReading'], [[6], 'coachReading.0'], [[1, 2, 3, 4, 5, 1], 'coachReading'], ['sure', 'coachReading'], [{}, 'coachReading']] as const) {
      expect(refusal(() => parseClientMsg({ ...msg, coachReading: bad })).field).toBe(field)
    }
    expect(refusal(() => parseClientMsg({ ...msg, reading: {} })).field).toBe('reading')
  })
  it('how sure a player was is sure, guessing or left out, and nothing else', () => {
    const say = (more: object) => parseClientMsg({ type: 'reason', roundId: 'made-up-round-1', reason: { word: 'low', basis: 'chose-it', ...more } })
    for (const more of [{}, { feel: 'sure' }, { feel: 'guessing' }]) expect(say(more)).toEqual({ type: 'reason', roundId: 'made-up-round-1', reason: { word: 'low', basis: 'chose-it', ...more } })
    for (const feel of ['Sure', '', null, true, 3, 'very sure']) expect(refusal(() => say({ feel })).field).toBe('reason.feel')
  })
  it('a count of sure and guessing that names a seat, or counts more than five', () => {
    const { msg } = server.find((e) => e.name === 'view-revealed-feel.json')!
    const field = (feelCount: unknown) => refusal(() => parseServerMsg(changed(msg, 'view.now', (now) => { now.feelCount = feelCount }))).field
    for (const [bad, at] of [[null, ''], [{ sure: 1 }, '.guessing'], [{ sure: 6, guessing: 0 }, '.sure'], [{ sure: 1, guessing: 0, seats: [1] }, '.seats'], [{ sure: 0.5, guessing: 0 }, '.sure']] as const) expect(field(bad)).toBe(`view.now.feelCount${at}`)
  })
  it('a seal with no words or no good answers', () => {
    const seal = client.find((e) => e.name === 'seal.json')!.msg
    expect(refusal(() => parseClientMsg({ ...seal, wording: '  ' })).field).toBe('wording')
    expect(refusal(() => parseClientMsg({ ...seal, goals: [] })).field).toBe('goals')
    expect(refusal(() => parseClientMsg({ ...seal, wording: 'a'.repeat(MAX.wording + 1) })).field).toBe('wording')
  })
})

it('a later count or a later box is refused in the coach view before the reveal', () => {
  const writing = server.find((e) => e.name === 'view-writing.json')!.msg
  expect(refusal(() => parseServerMsg(changed(writing, 'view.habit', (h) => { h.later = {} }))).field).toBe('view.habit.later')
  expect(refusal(() => parseServerMsg(changed(writing, 'view.habit.boxes.0', (b) => { b.part = 'later' }))).field).toBe('view.habit.boxes.0.part')
})

describe('a new code for a seat', () => {
  it('is asked for one seat, by its number, and brings no code of its own', () => {
    for (const seat of [0, 6, '3', null, [1, 2], undefined]) expect(refusal(() => parseClientMsg({ type: 'new-code', seat })).field).toBe('seat')
    expect(refusal(() => parseClientMsg({ type: 'new-code', seat: 3, code: 'mine' })).field).toBe('code')
  })
  it('never fits in the writing view, which has seat numbers and nothing else', () => {
    const { msg } = newCode.find((e) => e.name === 'view-writing-seats.json')!
    const field = (seats: unknown) => refusal(() => parseServerMsg(changed(msg, 'view', (v) => { v.seats = seats }))).field
    expect(field([{ seat: 1, joined: false, code: 'made-up-code-1b' }])).toBe('view.seats.0')
    expect(field([1, 6])).toBe('view.seats.1')
  })
  it('and who is in fits in no other view after the lobby', () => {
    for (const { name, msg } of server) {
      const { phase } = (msg.view ?? {}) as { phase?: string }
      if (!phase || phase === 'lobby' || phase === 'writing') continue
      expect(refusal(() => parseServerMsg(changed(msg, 'view', (v) => { v.seats = [1] }))).field, name).toBe('view.seats')
    }
  })
})
