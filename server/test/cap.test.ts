// The cap on saves in one room. A program in one open room must not be able to write for ever. All rounds are made up (madeUp: true).
import { evictDurableObject, runDurableObjectAlarm } from 'cloudflare:test'
import type { ClientMsg, Seat, View } from '@duck/contracts'
import { describe, expect, it } from 'vitest'
import { MAX_SAVES } from '../src/room.ts'
import { MAX_ROUNDS, type RoomState } from '../src/rules.ts'
import { MADE_UP } from '../src/rounds.ts'
import { GOALS, HABIT, Phone, SEATS, WORDS, arrow, inside, lock, newCode, sitDown, startRound, waitThirtySeconds, web, type Table } from './help.ts'

type Inside = { saved: { state: RoomState; saves?: number; expires: number }; pace: Map<WebSocket, unknown> }
/** What is on disk, with the count of saves. */
const look = (t: Table) => inside(t, (_room, ctx) => ctx.storage.kv.get<Inside['saved']>('room') ?? null) as Promise<Inside['saved']>
/** A person is never as fast as a test, so each step starts with a full message allowance. */
const rested = (t: Table) => inside(t, (room) => { (room as unknown as Inside).pace.clear() })
const ask = async (t: Table, phone: Phone, msg: ClientMsg) => { await rested(t); return phone.ask(msg) }
/** Puts the room at its cap, as if it had already made that many changes. */
const fill = (t: Table) => inside(t, (room, ctx) => {
  Object.assign(room, { saves: MAX_SAVES })
  ctx.storage.kv.put('room', { ...room.saved, saves: MAX_SAVES })
})
const saves = async (t: Table) => (await look(t)).saves!
const word = (roundId: string, n = 0): ClientMsg =>
  ({ type: 'reason', roundId, reason: { word: 'clear', basis: n % 2 ? 'took-it-this-way' : 'chose-it', feel: n % 2 ? 'guessing' : 'sure' } })
const FULL = 'This room has made all the changes it can.'

/** The line drops before the phone has used its key, and the phone comes back with the same seat code. */
async function droppedJoin(t: Table, seat: Seat, code: string) {
  const first = await Phone.join(t.room.roomId, { seatCode: code })
  first.ws.close(1000)
  await inside(t, async (_room, ctx) => {
    // The room knows a key is lost once its line is a few seconds old.
    for (const ws of ctx.getWebSockets()) {
      const badge = ws.deserializeAttachment() as { role: unknown; since: number }
      if (badge.role === seat) ws.serializeAttachment({ ...badge, since: 0 })
    }
  })
  return Phone.join(t.room.roomId, { seatCode: code })
}

describe('the longest honest room', () => {
  it('stays under a third of the cap and is never refused', async () => {
    const t = await sitDown()
    const yes = async (phone: Phone, msg: ClientMsg) => { const said = await ask(t, phone, msg); expect(said.refused, said.why).toBeNull() }
    // The coach looks at every habit before choosing.
    for (const habit of [...MADE_UP.habits, HABIT]) await yes(t.coach, { type: 'pick', habitId: habit.id })
    for (let n = 1; n <= MAX_ROUNDS; n++) {
      const roundId = `round-${n}`
      if (n > 1) await yes(t.coach, { type: 'next', roundId: `round-${n - 1}` })
      await yes(t.coach, { type: 'seal', roundId, wording: `${WORDS} Take ${n}.`, goals: GOALS })
      const { players } = (await look(t)).state.now.record!.scene
      for (const seat of SEATS) {
        // Every phone is changed in every round, and its first try loses the line.
        await rested(t)
        t.players[seat - 1] = await droppedJoin(t, seat, await newCode(t.coach, seat))
        const phone = t.players[seat - 1]!
        const dot = (at: Seat) => players.find((p) => p.seat === at)!
        const path = (at: Seat) => [{ x: dot(at).x, y: dot(at).y }, { x: dot(at).x + 2, y: dot(at).y }]
        await yes(phone, { type: 'lock', roundId, draft: { ...arrow(seat), path: path(seat), endLevel: dot(seat).level } })
        for (let tap = 0; tap < 6; tap++) await yes(phone, word(roundId, tap))
        const mate = ((seat % 5) + 1) as Seat
        await yes(phone, { type: 'guess', roundId, aboutSeat: mate, draft: { ...arrow(mate), path: path(mate), endLevel: dot(mate).level } })
      }
      await waitThirtySeconds(t)
      await runDurableObjectAlarm(t.stub)
      await yes(t.coach, { type: 'reveal', roundId })
      for (const coachReading of [[1], 'unsure', null] as const) await yes(t.coach, { type: 'coach-reading', roundId, coachReading: coachReading as Seat[] | 'unsure' | null })
    }
    await yes(t.coach, { type: 'finish', roundId: `round-${MAX_ROUNDS}`, who: 'a', withWhat: 'b', when: 'c', skipIf: 'd', leftOpen: true })
    const saved = await web('/api/sessions', { method: 'POST', headers: { authorization: `Bearer ${t.room.coachToken}` }, body: JSON.stringify({ roomId: t.room.roomId }) })
    expect(saved.status).toBe(201)
    const made = await saves(t)
    console.log(`the longest honest room saved ${made} times`)
    expect(made).toBeGreaterThan(350) // or this test has stopped playing all of it
    expect(made * 3).toBeLessThanOrEqual(MAX_SAVES)
  }, 120_000)
})

describe('a room at its cap', () => {
  /** A change that is refused leaves the room as it was and writes nothing. */
  async function refused(t: Table, phone: Phone, msg: ClientMsg) {
    const before = await look(t)
    const said = await ask(t, phone, msg)
    expect(said.why).toBe(FULL)
    expect(await look(t)).toEqual(before)
  }
  async function revealed(t: Table) {
    await waitThirtySeconds(t)
    await ask(t, t.coach, { type: 'reveal', roundId: 'round-1' })
  }

  it('is still at its cap after it has slept', async () => {
    const t = await sitDown()
    await ask(t, t.coach, { type: 'pick', habitId: HABIT.id })
    await fill(t)
    await evictDurableObject(t.stub)
    await refused(t, t.coach, { type: 'pick', habitId: MADE_UP.habits[0]!.id })
  })

  it('does not let the habit be picked again', async () => {
    const t = await sitDown()
    await ask(t, t.coach, { type: 'pick', habitId: HABIT.id })
    await fill(t)
    await refused(t, t.coach, { type: 'pick', habitId: MADE_UP.habits[0]!.id })
  })

  it('does not let a player change their word, and keeps the first one', async () => {
    const t = await sitDown()
    await startRound(t)
    await lock(t, 1)
    await ask(t, t.players[0]!, word('round-1', 0))
    await fill(t)
    await refused(t, t.players[0]!, word('round-1', 1))
    expect((await look(t)).state.now.reasons).toHaveLength(1)
  })

  it('does not write the same word twice, before the cap or at it', async () => {
    const t = await sitDown()
    await startRound(t)
    await lock(t, 1)
    await ask(t, t.players[0]!, word('round-1'))
    const made = await saves(t)
    expect((await ask(t, t.players[0]!, word('round-1'))).refused).toBeNull()
    expect(await saves(t)).toBe(made)
    await fill(t)
    expect((await ask(t, t.players[0]!, word('round-1'))).refused).toBeNull()
  })

  it('does not let the coach correct the reading', async () => {
    const t = await sitDown()
    await startRound(t)
    await lock(t, 1)
    await revealed(t)
    await fill(t)
    await refused(t, t.coach, { type: 'coach-reading', roundId: 'round-1', coachReading: 'unsure' })
  })

  it('does not make a new seat code', async () => {
    const t = await sitDown()
    await startRound(t)
    await fill(t)
    await rested(t)
    await t.coach.sync()
    const before = await look(t)
    t.coach.send({ type: 'new-code', seat: 1 })
    const said = await t.coach.sync()
    expect(said.find((m) => m.type === 'refused')).toMatchObject({ why: FULL, fix: 'Open a new room.' })
    expect(said.some((m) => m.type === 'new-code')).toBe(false)
    expect(await look(t)).toEqual(before)
  })

  it('does not give a taken seat a second key', async () => {
    const t = await sitDown()
    await startRound(t)
    await rested(t)
    const code = await newCode(t.coach, 1)
    await Phone.join(t.room.roomId, { seatCode: code }) // joins, and never says that the key arrived
    await inside(t, (_room, ctx) => { for (const ws of ctx.getWebSockets()) ws.serializeAttachment({ ...ws.deserializeAttachment() as object, since: 0 }) })
    await fill(t)
    const before = await look(t)
    const again = await Phone.open(t.room.roomId)
    again.send({ type: 'hello', seatCode: code })
    expect(await again.next()).toMatchObject({ type: 'refused', why: FULL })
    expect(await look(t)).toEqual(before)
  })

  it('still lets a seat join for the first time', async () => {
    const t = await sitDown()
    await startRound(t)
    await rested(t)
    const code = await newCode(t.coach, 1)
    await fill(t)
    expect((await Phone.join(t.room.roomId, { seatCode: code })).role).toBe(1)
  })

  it('still takes every first lock, word and guess, then reveals, goes on, finishes, saves and deletes', async () => {
    const t = await sitDown()
    await startRound(t)
    await fill(t)
    const yes = async (phone: Phone, msg: ClientMsg) => { const said = await ask(t, phone, msg); expect(said.refused, said.why).toBeNull(); return said.view as View }
    for (const seat of SEATS) {
      await rested(t)
      expect((await lock(t, seat)).refused).toBeNull()
      await yes(t.players[seat - 1]!, word('round-1'))
      await yes(t.players[seat - 1]!, { type: 'skip-guess', roundId: 'round-1' })
    }
    await yes(t.coach, { type: 'reveal', roundId: 'round-1' })
    expect((await look(t)).state.shown[0]!.answers).toHaveLength(5)
    await yes(t.coach, { type: 'next', roundId: 'round-1' })
    await yes(t.coach, { type: 'seal', roundId: 'round-2', wording: `${WORDS} Take 2.`, goals: GOALS })
    await waitThirtySeconds(t) // nobody has locked in this round
    await yes(t.coach, { type: 'reveal', roundId: 'round-2' })
    await yes(t.coach, { type: 'finish', roundId: 'round-2', who: 'a', withWhat: 'b', when: 'c', skipIf: 'd', leftOpen: true })
    const auth = (key: string) => ({ authorization: `Bearer ${key}` })
    const saved = await web('/api/sessions', { method: 'POST', headers: auth(t.room.coachToken), body: JSON.stringify({ roomId: t.room.roomId }) })
    expect(saved.status).toBe(201)
    const { id, deleteKey } = await saved.json() as { id: string; deleteKey: string }
    expect((await web(`/api/sessions/${id}`, { method: 'DELETE', headers: auth(deleteKey) })).status).toBe(204)
    expect(await look(t)).toBeNull() // the room went with it
  })
})
