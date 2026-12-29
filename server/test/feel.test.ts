// "Were you sure, or guessing?" Everybody learns how many, after the reveal. Nobody ever learns who. Every rule for that, on real rooms.
import { evictDurableObject } from 'cloudflare:test'
import { env } from 'cloudflare:workers'
import type { ClientMsg, Reason, Seat, SessionCreated, SessionOpened, Shown, View } from '@duck/contracts'
import { describe, expect, it } from 'vitest'
import { GOALS, Phone, SEATS, type Table, arrow, inside, lock, sitDown, startRound, waitThirtySeconds, web } from './help.ts'

type Feel = Reason['feel']
const say = (feel: Feel, roundId = 'round-1'): ClientMsg => ({ type: 'reason', roundId, reason: { word: 'clear', basis: 'chose-it', ...(feel && { feel }) } })
const reveal = (roundId = 'round-1'): ClientMsg => ({ type: 'reveal', roundId })
const everyone = (t: Table) => [t.coach, t.screen, ...t.players]
const stored = (t: Table) => inside(t, (room) => structuredClone(room.saved.state))
const again = (t: Table, phone: Phone) => Phone.join(t.room.roomId, { token: phone.token })
const nowOf = (view: View) => { if (view.phase !== 'revealed') throw new Error(view.phase); return view.now }
/** The choice beside a player's word, which no screen may ever get. */
const WHO = /"feel":/

/** All five lock. Each seat in `feels` also taps a word, with that choice or with none. */
async function locked(feels: Partial<Record<Seat, Feel>>) {
  const t = await sitDown()
  await startRound(t)
  for (const seat of SEATS) await lock(t, seat)
  for (const [seat, feel] of Object.entries(feels)) expect((await t.players[Number(seat) - 1]!.ask(say(feel))).refused).toBeNull()
  return t
}
const MIXED = { 1: 'guessing', 2: 'sure', 3: undefined, 4: 'guessing' } as const

it('before the reveal nobody is told a choice or a count, not even the player who made it', async () => {
  const t = await locked(MIXED)
  await t.players[0]!.ask({ type: 'skip-guess', roundId: 'round-1' }) // the waiting page after it repeats the word
  for (const phone of everyone(t)) {
    const fresh = await again(t, phone)
    await fresh.sync()
    await phone.sync()
    expect([...phone.heard, ...fresh.heard].join('\n'), `${phone.role}`).not.toMatch(/"feel/)
  }
  expect(await t.players[0]!.now()).toMatchObject({ phase: 'drawing', myReason: { word: 'clear', basis: 'chose-it' } })
  expect(await t.coach.now()).toMatchObject({ phase: 'coach-waiting', reasonCount: 4 })
})

it('a change of mind looks the same to everybody else', async () => {
  const t = await locked({ 1: 'sure' })
  const before = await t.coach.now()
  for (const phone of [t.screen, ...t.players.slice(1)]) await phone.sync()
  await t.players[0]!.ask(say('guessing'))
  expect(await t.coach.now()).toEqual(before)
  for (const phone of [t.screen, ...t.players.slice(1)]) expect(await phone.sync()).toEqual([])
  expect(nowOf((await t.coach.ask(reveal())).view).feelCount).toEqual({ sure: 0, guessing: 1 })
})

it('after the reveal every screen gets how many, and never who', async () => {
  const t = await locked(MIXED)
  await t.coach.ask(reveal())
  for (const phone of everyone(t)) {
    const now = nowOf(await phone.now())
    expect(now.feelCount, `${phone.role}`).toEqual({ sure: 1, guessing: 2 })
    expect(now.reasons, `${phone.role}`).toEqual([1, 2, 3, 4].map((seat) => ({ seat, reason: { word: 'clear', basis: 'chose-it' } })))
    expect(phone.heard.join('\n'), `${phone.role}`).not.toMatch(WHO)
  }
  expect(JSON.stringify((await stored(t)).shown)).not.toMatch(WHO)
})

it('the rounds it is compared with keep their own counts, and never who', async () => {
  const t = await locked(MIXED)
  await t.coach.ask(reveal())
  await t.coach.ask({ type: 'next', roundId: 'round-1' })
  expect(await t.coach.now()).toMatchObject({ phase: 'writing', before: { feelCount: { sure: 1, guessing: 2 } } })
  await t.coach.ask({ type: 'seal', roundId: 'round-2', wording: 'Seat 1 clears the low road.', goals: GOALS })
  for (const seat of SEATS) await lock(t, seat, {}, 'round-2', 1)
  const { view } = await t.coach.ask(reveal('round-2'))
  expect(view).toMatchObject({ phase: 'revealed', before: { feelCount: { sure: 1, guessing: 2 } } })
  expect(nowOf(view)).not.toHaveProperty('feelCount')
  expect(t.coach.heard.join('\n')).not.toMatch(WHO)
})

describe('nobody has to tap', () => {
  it('five locks and no tap: the coach reveals at once, and nothing is said about it', async () => {
    const t = await locked({ 2: undefined })
    const { refused, view } = await t.coach.ask(reveal())
    expect(refused).toBeNull()
    expect(nowOf(view)).not.toHaveProperty('feelCount')
  })
  it('an empty seat and no tap: the coach reveals after 30 seconds', async () => {
    const t = await sitDown()
    await startRound(t)
    for (const seat of [1, 2, 3] as Seat[]) await lock(t, seat)
    await t.players[0]!.ask(say('guessing'))
    await waitThirtySeconds(t)
    expect(nowOf((await t.coach.ask(reveal())).view).feelCount).toEqual({ sure: 0, guessing: 1 })
  })
})

it('feel_never_changes_reading', async () => {
  const shown = async (feels: Partial<Record<Seat, Feel>>) => { const t = await locked(feels); await t.coach.ask(reveal()); return (await stored(t)).shown[0]! }
  const [plain, guessed] = await Promise.all([shown({ 1: undefined, 2: undefined }), shown({ 1: 'guessing', 2: 'sure' })])
  for (const part of ['reading', 'answers', 'goals', 'seats', 'kind', 'habit', 'reasons'] as (keyof Shown)[]) expect(guessed[part], part).toEqual(plain[part])
})

describe('bad lines', () => {
  it('a reload and a sleeping room keep the choice, and still hide it', async () => {
    const t = await locked(MIXED)
    await t.players[0]!.ask({ type: 'skip-guess', roundId: 'round-1' })
    await evictDurableObject(t.stub)
    expect(await t.players[0]!.now()).toMatchObject({ phase: 'drawing', myReason: { word: 'clear' } })
    await evictDurableObject(t.stub, { webSockets: 'close' })
    const back = await Promise.all(everyone(t).map((phone) => again(t, phone)))
    for (const phone of back) { await phone.sync(); expect(phone.heard.join('\n'), `${phone.role}`).not.toMatch(/"feel/) }
    await back[0]!.ask(reveal())
    await evictDurableObject(t.stub)
    for (const phone of back) expect(nowOf(await phone.now()).feelCount, `${phone.role}`).toEqual({ sure: 1, guessing: 2 })
  })
  it('a line that drops right after the tap: sent again, it counts once', async () => {
    const t = await locked({})
    const phone = t.players[0]!
    phone.send(say('guessing'))
    phone.ws.close()
    const back = await again(t, phone)
    expect((await back.ask(say('guessing'))).refused).toBeNull()
    expect(nowOf((await t.coach.ask(reveal())).view).feelCount).toEqual({ sure: 0, guessing: 1 })
  })
  it('a choice that comes after the reveal is refused, in words that say nothing about it, and changes nothing', async () => {
    const t = await locked({ 2: 'sure' })
    await t.coach.ask(reveal())
    const before = await stored(t)
    for (const phone of everyone(t)) await phone.sync()
    for (const feel of ['guessing', 'sure'] as const) {
      expect(await t.players[0]!.ask(say(feel))).toMatchObject({ refused: 'phase', why: 'The arrows are already showing.' })
    }
    expect(await stored(t)).toEqual(before)
    for (const phone of [t.coach, t.screen, ...t.players.slice(1)]) expect(await phone.sync(), `${phone.role}`).toEqual([])
    expect(nowOf(await t.players[0]!.now()).feelCount).toEqual({ sure: 1, guessing: 0 })
  })
})

describe('a saved session', () => {
  const post = (path: string, key: string, body: unknown) => web(path, { method: 'POST', headers: { authorization: `Bearer ${key}` }, body: JSON.stringify(body) })
  async function savedOne() {
    const t = await locked(MIXED)
    await t.coach.ask(reveal())
    await t.coach.ask({ type: 'finish', roundId: 'round-1', who: 'Seat 1', withWhat: 'a drone', when: 'now', skipIf: 'it is gone', leftOpen: true })
    return { t, made: await (await post('/api/sessions', t.room.coachToken, { roomId: t.room.roomId })).json() as SessionCreated }
  }
  const open = async (id: string) => (await post(`/api/sessions/${id}/lock`, 'x'.repeat(22), { draft: arrow(3) })).text()
  it('keeps how many and never who, and says neither before the visitor locks', async () => {
    const { made } = await savedOne()
    const rows = await env.DB.prepare('SELECT shown FROM session_rounds WHERE session = ?').bind(made.id).all<{ shown: string }>()
    expect(JSON.stringify(rows.results)).not.toMatch(/feel\\?":/)
    expect(await (await web(`/api/sessions/${made.id}`)).text()).not.toMatch(/"feel/)
    const text = await open(made.id)
    expect((JSON.parse(text) as SessionOpened).session.rounds[0]!.feelCount).toEqual({ sure: 1, guessing: 2 })
    expect(text).not.toMatch(WHO)
  })
})

describe('kept by the build before this one, with the choice beside each seat', () => {
  const old = { reasons: [{ seat: 1, reason: { word: 'clear', basis: 'chose-it', feel: 'guessing' } }, { seat: 2, reason: { word: 'clear', basis: 'chose-it', feel: 'sure' } }] }
  it('an open room shows the count, and saves the count', async () => {
    const t = await locked({ 1: undefined, 2: undefined })
    await t.coach.ask(reveal())
    await inside(t, (room, ctx) => {
      const { state } = room.saved
      ctx.storage.kv.put('room', { ...room.saved, state: { ...state, shown: [{ ...state.shown[0]!, ...old }] } })
    })
    await evictDurableObject(t.stub, { webSockets: 'close' })
    const coach = await again(t, t.coach)
    expect(nowOf(await coach.now()).feelCount).toEqual({ sure: 1, guessing: 1 })
    await coach.ask({ type: 'finish', roundId: 'round-1', who: 'Seat 1', withWhat: 'a drone', when: 'now', skipIf: 'it is gone', leftOpen: true })
    expect(coach.heard.join('\n')).not.toMatch(WHO)
    const made = await (await web('/api/sessions', { method: 'POST', headers: { authorization: `Bearer ${t.room.coachToken}` }, body: JSON.stringify({ roomId: t.room.roomId }) })).json() as SessionCreated
    const row = await env.DB.prepare('SELECT shown FROM session_rounds WHERE session = ?').bind(made.id).first<{ shown: string }>()
    expect(row!.shown).not.toMatch(WHO)
    // And a session that the older build itself saved.
    await env.DB.prepare('UPDATE session_rounds SET shown = ? WHERE session = ?').bind(JSON.stringify({ ...JSON.parse(row!.shown), feelCount: undefined, ...old }), made.id).run()
    const text = await (await web(`/api/sessions/${made.id}/lock`, { method: 'POST', body: JSON.stringify({ draft: arrow(3) }) })).text()
    expect(text).not.toMatch(WHO)
    expect((JSON.parse(text) as SessionOpened).session.rounds[0]!.feelCount).toEqual({ sure: 1, guessing: 1 })
  })
})
