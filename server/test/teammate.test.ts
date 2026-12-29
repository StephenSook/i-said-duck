// After locking, a player may guess where one teammate will go. For fun: only that player ever sees it. Every rule for that, on real rooms.
// Not the "sure or guessing" tap, which is in feel.test.ts.
import { evictDurableObject } from 'cloudflare:test'
import { env } from 'cloudflare:workers'
import type { ClientMsg, Draft, Seat, SessionCreated, View } from '@duck/contracts'
import { describe, expect, it } from 'vitest'
import { guessAbout } from '../src/rules.ts'
import { GOALS, Phone, SEATS, type Table, arrow, inside, lock, sitDown, startRound, waitThirtySeconds, web } from './help.ts'

/** The end of the made-up guess. No arrow in these tests ends there, so it can be found in plain text. */
const END = 7.7731
const guessed = (about: Seat, more: Partial<Draft> = {}): Draft => ({ ...arrow(about), path: [arrow(about).path[0]!, { x: END, y: 9 }], ...more })
const guess = (about: Seat, more: Partial<Draft> = {}, roundId = 'round-1'): ClientMsg => ({ type: 'guess', roundId, aboutSeat: about, draft: guessed(about, more) })
const skip = (roundId = 'round-1'): ClientMsg => ({ type: 'skip-guess', roundId })
const why = (roundId = 'round-1'): ClientMsg => ({ type: 'reason', roundId, reason: { word: 'clear', basis: 'chose-it' } })
const reveal = (roundId = 'round-1'): ClientMsg => ({ type: 'reveal', roundId })
const finish: ClientMsg = { type: 'finish', roundId: 'round-1', who: 'Seat 1', withWhat: 'a drone', when: 'now', skipIf: 'it is gone', leftOpen: true }
const everyone = (t: Table) => [t.coach, t.screen, ...t.players]
const others = (t: Table) => [t.coach, t.screen, ...t.players.slice(1)]
const stored = (t: Table) => inside(t, (room) => structuredClone(room.saved.state))
const again = (t: Table, phone: Phone) => Phone.join(t.room.roomId, { token: phone.token })
const revealed = (view: View) => { if (view.phase !== 'revealed') throw new Error(view.phase); return view }
/** What would tell somebody that a guess was made, or what it was. */
const TOLD = new RegExp(`${END}|aboutSeat|myGuess|mateGuess`)

/** All five lock, or only some, and seat 1 says why, so the guess is open for seat 1. */
async function ready(seats: Seat[] = SEATS) {
  const t = await sitDown()
  await startRound(t)
  for (const seat of seats) await lock(t, seat)
  await t.players[0]!.ask(why())
  return t
}

describe('one guess in a round', () => {
  it('opens after the lock and the word, about the next seat, as in solo', async () => {
    const t = await sitDown()
    await startRound(t)
    const one = t.players[0]!
    await lock(t, 2)
    expect(await one.ask(guess(2))).toMatchObject({ refused: 'role', why: 'Lock your arrow first.' })
    expect((await one.ask(skip())).refused).toBe('role')
    expect((await lock(t, 1)).view.phase).toBe('drawing')
    expect((await one.ask(why())).view).toMatchObject({ phase: 'guessing', aboutSeat: 2, myGuess: null })
    expect((await one.ask(guess(2))).view).toMatchObject({ phase: 'guessing', aboutSeat: 2, myGuess: guessed(2) })
    expect(SEATS.map(guessAbout)).toEqual([2, 3, 4, 5, 1])
  })
  it('the first one stays: no second guess, no skip after it, and no guess after a skip', async () => {
    const t = await ready()
    const one = t.players[0]!
    await one.ask(guess(2))
    const kept = await stored(t)
    for (const more of [guess(2, { leaveAt: 3 }), skip()]) expect(await one.ask(more)).toMatchObject({ refused: null, view: { phase: 'guessing', myGuess: { leaveAt: 1 } } })
    expect(await stored(t)).toEqual(kept)
    const two = t.players[1]!
    await two.ask(why())
    expect((await two.ask(skip())).view).toMatchObject({ phase: 'drawing', mine: { seat: 2 }, myReason: { word: 'clear' } })
    expect((await two.ask(guess(3))).view.phase).toBe('drawing')
  })
  it('never about themselves, nor about any seat but the one on the page', async () => {
    const t = await ready()
    const before = await stored(t)
    for (const about of [1, 3, 4, 5] as Seat[]) expect((await t.players[0]!.ask(guess(about))).refused, `about ${about}`).toBe('aboutSeat')
    expect(await t.players[0]!.ask(guess(2, { path: arrow(1).path }))).toMatchObject({ refused: 'path', why: 'The path must start at their dot.' })
    expect(await stored(t)).toEqual(before)
  })
  it('only players guess', async () => {
    const t = await ready()
    for (const phone of [t.coach, t.screen]) for (const msg of [guess(2), skip()]) expect((await phone.ask(msg)).refused).toBe('role')
  })
  it('the next round has a guess of its own', async () => {
    const t = await ready()
    await t.players[0]!.ask(guess(2))
    await t.coach.ask(reveal())
    await t.coach.ask({ type: 'next', roundId: 'round-1' })
    await t.coach.ask({ type: 'seal', roundId: 'round-2', wording: 'Seat 1 should clear the low road.', goals: GOALS })
    await lock(t, 1, {}, 'round-2', 1)
    expect((await t.players[0]!.ask(why('round-2'))).view).toMatchObject({ phase: 'guessing', myGuess: null })
  })
})

describe('nobody else is told', () => {
  it('not a message, not a different view, and not after a reload', async () => {
    const t = await ready()
    const before = await Promise.all(others(t).map((phone) => phone.now()))
    for (const phone of others(t)) await phone.sync()
    await t.players[0]!.ask(guess(2))
    await t.players[0]!.ask(guess(2))
    for (const phone of others(t)) expect(await phone.sync(), `${phone.role}`).toEqual([])
    const back = await Promise.all(others(t).map((phone) => again(t, phone)))
    expect(await Promise.all(back.map((phone) => phone.now()))).toEqual(before)
    for (const phone of [...others(t), ...back]) expect(phone.heard.join('\n'), `${phone.role}`).not.toMatch(TOLD)
  })
  it('a skip is just as quiet', async () => {
    const t = await ready()
    for (const phone of others(t)) await phone.sync()
    await t.players[0]!.ask(skip())
    for (const phone of others(t)) expect(await phone.sync(), `${phone.role}`).toEqual([])
  })
  it('and the reveal says nothing about it, to anybody', async () => {
    const t = await ready()
    await t.players[0]!.ask(guess(2))
    await t.coach.ask(reveal())
    for (const phone of everyone(t)) expect(JSON.stringify(revealed(await phone.now())), `${phone.role}`).not.toMatch(TOLD)
    expect(JSON.stringify(await stored(t))).not.toContain(String(END))
  })
})

it('guess_never_changes_reading, the goals, the card or the last line', async () => {
  const play = async (msg: ClientMsg | null) => {
    const t = await ready()
    if (msg) await t.players[0]!.ask(msg)
    await t.coach.ask(reveal())
    await t.coach.ask(finish)
    const { shown, card } = await stored(t)
    const { salt: _salt, sealHash: _hash, sealedAt: _at, ...round } = shown[0]!
    const end = await t.players[0]!.now()
    return { round, card, end }
  }
  // The guess walks seat 2 to the spot and clears it, so a reading that took it for an arrow would come out different.
  const clears = guess(2, { path: [arrow(2).path[0]!, { x: 32, y: 45 }, { x: 44, y: 36 }], leaveAt: 0, stamp: { ability: 'drone', at: 1 } })
  const [none, one, skipped] = await Promise.all([play(null), play(clears), play(skip())])
  expect(one).toEqual(none)
  expect(skipped).toEqual(none)
  expect(none.end.phase).toBe('finished')
})

describe('the reveal never waits for a guess', () => {
  it('five locks, and a guess page still open', async () => {
    const t = await ready()
    expect((await t.players[0]!.now()).phase).toBe('guessing')
    expect((await t.coach.ask(reveal())).refused).toBeNull()
    expect((await t.players[0]!.now()).phase).toBe('revealed')
  })
  it('an empty seat: 30 seconds, whoever has guessed, and the guess never becomes the answer of that seat', async () => {
    const t = await ready([1, 3])
    await t.players[0]!.ask(guess(2))
    expect((await t.coach.ask(reveal())).refused).toBe('time')
    await waitThirtySeconds(t)
    const { now } = revealed((await t.coach.ask(reveal())).view)
    expect(now.answers.map((a) => a.seat)).toEqual([1, 3])
    expect(now.seats[1]).toEqual({ seat: 2, state: 'no-answer' })
  })
})

describe('bad lines', () => {
  it('a reload and a sleeping room keep the guess for the one who made it', async () => {
    const t = await ready()
    await t.players[0]!.ask(guess(2))
    await t.players[1]!.ask(why())
    await t.players[1]!.ask(skip())
    await evictDurableObject(t.stub)
    expect(await t.players[0]!.now()).toMatchObject({ phase: 'guessing', myGuess: guessed(2) })
    await evictDurableObject(t.stub, { webSockets: 'close' })
    const back = await Promise.all(everyone(t).map((phone) => again(t, phone)))
    for (const phone of back) if (phone.role !== 1) { await phone.sync(); expect(phone.heard.join('\n'), `${phone.role}`).not.toMatch(TOLD) }
    expect(await back[2]!.now()).toMatchObject({ phase: 'guessing', aboutSeat: 2, myGuess: guessed(2) })
    expect(await back[3]!.now()).toMatchObject({ phase: 'drawing', mine: { seat: 2 } })
  })
  it('a line that drops right after the guess: sent again, the first one stays', async () => {
    const t = await ready()
    const phone = t.players[0]!
    phone.send(guess(2))
    phone.ws.close()
    const back = await again(t, phone)
    expect(await back.ask(guess(2, { leaveAt: 5 }))).toMatchObject({ refused: null, view: { phase: 'guessing', myGuess: { leaveAt: 1 } } })
  })
  it('a guess that comes after the reveal, or for a round that is gone, is refused and changes nothing', async () => {
    const t = await ready()
    await t.coach.ask(reveal())
    const before = await stored(t)
    for (const phone of everyone(t)) await phone.sync()
    for (const msg of [guess(2), skip()]) expect(await t.players[0]!.ask(msg)).toMatchObject({ refused: 'phase', why: 'The arrows are already showing.', view: { phase: 'revealed' } })
    for (const phone of others(t)) expect(await phone.sync(), `${phone.role}`).toEqual([])
    expect(await stored(t)).toEqual(before)
    await t.coach.ask({ type: 'next', roundId: 'round-1' })
    for (const msg of [guess(2), skip()]) expect((await t.players[0]!.ask(msg)).refused).toBe('roundId')
    expect(await t.players[0]!.ask(guess(2, {}, 'round-2'))).toMatchObject({ refused: 'phase', why: 'The coach has not sent the words yet.' })
  })
  it('a room that was open before this build takes a guess', async () => {
    const t = await ready()
    await inside(t, (room, ctx) => {
      const { mateGuesses: _new, ...now } = room.saved.state.now
      ctx.storage.kv.put('room', { ...room.saved, state: { ...room.saved.state, now } })
    })
    await evictDurableObject(t.stub, { webSockets: 'close' })
    const one = await again(t, t.players[0]!)
    expect((await one.ask(guess(2))).view).toMatchObject({ phase: 'guessing', myGuess: guessed(2) })
    expect((await (await again(t, t.coach)).ask(reveal())).refused).toBeNull()
  })
})

it('a saved session never holds a guess, not in the database and not in any reply', async () => {
  const t = await ready()
  await t.players[0]!.ask(guess(2))
  await t.coach.ask(reveal())
  await t.coach.ask(finish)
  const post = (path: string, body: unknown) => web(path, { method: 'POST', headers: { authorization: `Bearer ${t.room.coachToken}` }, body: JSON.stringify(body) })
  const made = await (await post('/api/sessions', { roomId: t.room.roomId })).json() as SessionCreated
  const rows = await Promise.all(['SELECT * FROM sessions WHERE id = ?', 'SELECT * FROM session_rounds WHERE session = ?'].map((sql) => env.DB.prepare(sql).bind(made.id).all()))
  expect(rows.map((r) => r.results.length)).toEqual([1, 1])
  const replies = [await (await web(`/api/sessions/${made.id}`)).text(), await (await post(`/api/sessions/${made.id}/lock`, { draft: arrow(3) })).text()]
  for (const text of [JSON.stringify(rows), ...replies]) expect(text).not.toMatch(TOLD)
})
