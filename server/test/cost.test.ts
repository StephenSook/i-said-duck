// What one room writes, counted as Cloudflare counts it: one row for each value that is kept or deleted, and one for each alarm.
// Written rows are the first free limit that rooms use up, so the number of rooms in a day must fit this count. All rounds are made up (madeUp: true).
import { runDurableObjectAlarm, runInDurableObject } from 'cloudflare:test'
import { env } from 'cloudflare:workers'
import { afterEach, expect, it, vi } from 'vitest'
import { SITE_ROOMS } from '../src/limit.ts'
import { MAX_ROUNDS, type RoomState } from '../src/rules.ts'
import { GOALS, SEATS, WORDS, arrow, inside, makeRoom, sitDown, startRound, waitThirtySeconds, web, type Table } from './help.ts'

/** Cloudflare's free plan for one day, read on January 1, 2027. */
const FREE_ROWS = 100_000
afterEach(() => vi.restoreAllMocks())

async function countRows() {
  const { roomId } = await makeRoom()
  // Every room shares these, so this also counts the rooms that open later.
  return runInDurableObject(env.ROOMS.getByName(roomId), (_it, { storage }) => {
    const spies = [vi.spyOn(Object.getPrototypeOf(storage), 'setAlarm'), vi.spyOn(Object.getPrototypeOf(storage), 'deleteAll'),
      vi.spyOn(Object.getPrototypeOf(storage.kv), 'put'), vi.spyOn(Object.getPrototypeOf(storage.kv), 'delete')]
    return () => spies.reduce((sum, spy) => sum + spy.mock.calls.length, 0)
  })
}
/** Sends what a real page sends and nothing more, because a room drops what comes faster than it allows. Then it waits for the room. */
const until = (t: Table, done: (state: RoomState) => boolean) => vi.waitFor(() => inside(t, ({ saved }) => { expect(done(saved.state)).toBe(true) }), { timeout: 5000, interval: 20 })
async function play(t: Table, n: number) {
  const roundId = `round-${n}`
  const { players } = await inside(t, ({ saved }) => saved.state.now.record!.scene)
  for (const seat of SEATS) {
    const me = players.find((p) => p.seat === seat)!
    const phone = t.players[seat - 1]!
    // Our page says hello again with its key, to say that the key arrived.
    if (n === 1) phone.send({ type: 'hello', token: phone.token })
    phone.send({ type: 'lock', roundId, draft: { ...arrow(seat), path: [{ x: me.x, y: me.y }, { x: me.x + 2, y: me.y }], endLevel: me.level } })
    phone.send({ type: 'reason', roundId, reason: { word: 'clear', basis: 'chose-it' } })
    phone.send({ type: 'skip-guess', roundId })
  }
  await until(t, ({ now }) => now.answers.length === 5 && now.reasons.length === 5 && now.mateGuesses?.length === 5)
  await waitThirtySeconds(t)
  await runDurableObjectAlarm(t.stub)
  t.coach.send({ type: 'reveal', roundId })
  await until(t, ({ phase }) => phase === 'revealed')
}

it('a full day of the longest rooms still fits the rows we may write', async () => {
  const rows = await countRows()
  const t = await sitDown()
  await startRound(t)
  await play(t, 1)
  for (let n = 2; n <= MAX_ROUNDS; n++) {
    t.coach.send({ type: 'next', roundId: `round-${n - 1}` })
    t.coach.send({ type: 'seal', roundId: `round-${n}`, wording: `${WORDS} Take ${n}.`, goals: GOALS })
    await until(t, ({ phase, now }) => phase === 'drawing' && now.id === `round-${n}`)
    await play(t, n)
  }
  t.coach.send({ type: 'finish', roundId: `round-${MAX_ROUNDS}`, who: 'a', withWhat: 'b', when: 'c', skipIf: 'd', leftOpen: true })
  await until(t, ({ phase }) => phase === 'finished')
  expect((await web('/api/sessions', { method: 'POST', headers: { authorization: `Bearer ${t.room.coachToken}` }, body: JSON.stringify({ roomId: t.room.roomId }) })).status).toBe(201)
  await inside(t, (room) => { room.saved = { ...room.saved, expires: 0 } })
  await runDurableObjectAlarm(t.stub) // a day later
  // The counter writes one more row for each room. A tenth of the day stays free for rooms of the day before.
  const each = rows() + 1
  expect(each).toBeGreaterThan(150) // or this test has stopped counting
  expect(SITE_ROOMS * each).toBeLessThanOrEqual(FREE_ROWS * 0.9)
}, 30_000)
