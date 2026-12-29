import type { ClientMsg, Draft, Goal, Role, RoomCreated, Seat, ServerMsg, View } from '@duck/contracts'
import { parseServerMsg } from '@duck/contracts/parse'
import { describe, expect, it } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server' // eslint-disable-line no-restricted-imports -- inspect the returning phone
import { PlayScreen } from '../routes/Play.tsx'
import { leaks, mark } from '../../e2e/peek.ts'
import { madeUp } from '../content.ts'
import { createHost, type SavedRoom } from './host.ts'
import { connect, type Heard, type RoomLink } from './link.ts'
import { SEATS, viewFor } from './room.ts'

const ticket: RoomCreated = { roomId: 'abcde', coachToken: 'coach-key', screenCode: 'tv22', seatCodes: ['a222', 'b333', 'c444', 'd555', 'e666'] }
const goals: Goal[] = [{ who: 'one', how: 'clear-with-ability', grade: 'best' }]
type Of<P extends View['phase']> = Extract<View, { phase: P }>

/** A room with real links on it. `heard` holds every message each screen ever got, as text. */
function table(options: { view?: typeof viewFor; saved?: SavedRoom | null } = {}) {
  let time = 1_000
  let saved: SavedRoom | null = options.saved ?? null
  const wires = new Map<string, Heard>()
  const heard = new Map<string, string[]>()
  let host = make(saved)
  function make(from: SavedRoom | null) {
    return createHost({
      ticket, content: madeUp, saved: from, clock: () => time, ...(options.view ? { view: options.view } : {}), save: (s) => { saved = structuredClone(s) },
      tell(client, msg: ServerMsg) { expect(parseServerMsg(JSON.parse(JSON.stringify(msg)))).toEqual(JSON.parse(JSON.stringify(msg))); heard.get(client)!.push(JSON.stringify(msg)); wires.get(client)?.message(msg) },
    })
  }
  const settle = async () => { for (let i = 0; i < 12; i++) await new Promise((r) => setTimeout(r, 0)) }
  const join = async (name: string, how: { seatCode?: string; token?: string }) => {
    heard.set(name, heard.get(name) ?? [])
    const link = connect({ roomId: ticket.roomId, ...how, remember: false, dial: (_id, h) => {
      wires.set(name, h)
      queueMicrotask(h.open)
      return { send: (m) => void host.hear(name, structuredClone(m)), close: () => { wires.delete(name); host.leave(name) } }
    } })
    await settle()
    return link
  }
  return {
    join, settle, heard, saved: () => saved, wait: (ms: number) => { time += ms },
    away(name: string) { wires.get(name)!.lost('left'); host.leave(name) },
    back(name: string) { wires.get(name)!.open() },
    restart() { host = make(saved) },
    async full() {
      const coach = await join('coach', { token: ticket.coachToken })
      const screen = await join('screen', { seatCode: ticket.screenCode })
      const players: RoomLink[] = []
      for (const seat of SEATS) players.push(await join(`seat-${seat}`, { seatCode: ticket.seatCodes[seat - 1]! }))
      return { coach, screen, players }
    },
  }
}
const say = async (t: ReturnType<typeof table>, link: RoomLink, msg: ClientMsg) => { link.send(msg); await t.settle(); return link.get() }
const drawn = (link: RoomLink, seat: Seat, more: Partial<Draft> = {}): Draft => {
  const { round } = link.get().view as Of<'drawing'>
  const me = round.scene.players.find((p) => p.seat === seat)!
  return { path: [{ x: me.x, y: me.y }, { x: 3, y: mark(seat) }], leaveAt: 0, stamp: null, endLevel: me.level, ...more }
}
const start = async (t: ReturnType<typeof table>, coach: RoomLink, wording = 'Somebody clear it.') => {
  if (coach.get().view!.phase === 'lobby') await say(t, coach, { type: 'pick', habitId: madeUp.habits[0]!.id })
  return say(t, coach, { type: 'seal', roundId: (coach.get().view as Of<'writing'>).roundId, wording, goals })
}
const phase = (link: RoomLink) => link.get().view?.phase

describe('joining', () => {
  it('only the practice coach gets the new seat list after leaving the lobby', async () => {
    const updates: [string, unknown][] = []
    const host = createHost({ ticket, content: madeUp, tell(client, msg, local) {
      if (msg.type === 'view') updates.push([client, local])
    } })
    await host.hear('coach', { type: 'hello', token: ticket.coachToken })
    await host.hear('coach', { type: 'pick', habitId: madeUp.habits[0]!.id })
    await host.hear('screen', { type: 'hello', seatCode: ticket.screenCode })
    updates.length = 0
    await host.hear('one', { type: 'hello', seatCode: ticket.seatCodes[0] })
    expect(updates).toEqual([['one', undefined], ['coach', { joined: [1] }]])
  })

  it('a seat code gives that seat once, and a wrong code gives nothing', async () => {
    const t = table()
    const { players } = await t.full()
    expect(players.map((p) => p.get().role)).toEqual(SEATS)
    const thief = await t.join('thief', { seatCode: ticket.seatCodes[0]! })
    expect(thief.get()).toMatchObject({ at: 'refused', view: null, fault: 'This seat is taken. Ask the coach for another code.' })
    expect((await t.join('guess', { seatCode: 'zzzz' })).get()).toMatchObject({ at: 'refused', fault: 'This code does not open this room. Scan the code again.' })
    expect((await t.join('empty', {})).get()).toMatchObject({ at: 'refused', fault: 'This page has no seat yet. Type your seat code.' })
  })
  it('a page that went away before it used its key can use the same code again', async () => {
    const t = table()
    const first = await t.join('first', { seatCode: 'a222' })
    first.close()
    expect((await t.join('second', { seatCode: 'a222' })).get()).toMatchObject({ at: 'open', role: 1 })
  })
})

it('screen_never_shows_goals_before_reveal, and no screen hears anything it should not', async () => {
  const t = table()
  const { coach, screen, players } = await t.full()
  await start(t, coach)
  for (const [i, p] of players.entries()) {
    const seat = SEATS[i]!
    expect((await say(t, p, { type: 'lock', roundId: 'round-1', draft: drawn(p, seat) })).fault).toBeNull()
    await say(t, p, { type: 'reason', roundId: 'round-1', reason: { word: 'clear', basis: 'chose-it' } })
  }
  expect(coach.get().view).toMatchObject({ phase: 'coach-waiting', lockedCount: 5, reasonCount: 5 })
  expect(phase(screen)).toBe('drawing')
  for (const [name, all] of t.heard) expect(leaks(name === 'coach' ? 'coach' : name === 'screen' ? 'screen' : Number(name.slice(5)) as Seat, all), name).toEqual([])
  // Nobody else is even told that somebody locked: hello, two lobby changes at most per later joiner, then one page per change.
  const before = t.heard.get('screen')!.length
  await say(t, players[0]!, { type: 'lock', roundId: 'round-1', draft: drawn(coach, 1) })
  expect(t.heard.get('screen')!.length).toBe(before)
  await say(t, coach, { type: 'reveal', roundId: 'round-1' })
  expect(phase(screen)).toBe('revealed')
  expect(leaks('screen', t.heard.get('screen')!)).not.toEqual([]) // the same search does find them once they are allowed
})

it.each<[string, (role: Role, room: Parameters<typeof viewFor>[1]) => object, string]>([
  ['another arrow', (_r, room) => ({ mine: room.now.answers[0] }), 'the arrow of seat 1'],
  ['the goals', (_r, room) => ({ goals: room.now.goals }), 'the good answers'],
  ['a later count', (_r, room) => ({ habit: room.content.habits[0] }), 'a later count'],
  ['how many have locked', (_r, room) => ({ lockedCount: room.now.answers.length }), 'how many have locked'],
])('a planted leak of %s is caught', async (_name, extra, found) => {
  const heard: string[] = []
  const host = createHost({
    ticket, content: madeUp, tell: (client, msg) => { if (client === 'seat-2') heard.push(JSON.stringify(msg)) },
    view: (role, room) => (role === 'coach' || room.phase !== 'drawing' ? viewFor(role, room) : { ...viewFor(role, room), ...extra(role, room) } as View),
  })
  await host.hear('coach', { type: 'hello', token: ticket.coachToken })
  await host.hear('seat-1', { type: 'hello', seatCode: 'a222' })
  await host.hear('seat-2', { type: 'hello', seatCode: 'b333' })
  await host.hear('coach', { type: 'pick', habitId: madeUp.habits[0]!.id })
  await host.hear('coach', { type: 'seal', roundId: 'round-1', wording: 'Somebody clear it.', goals })
  const { scene } = madeUp.scenes.find((s) => s.habitId === madeUp.habits[0]!.id)!
  const me = scene.players.find((p) => p.seat === 1)!
  await host.hear('seat-1', { type: 'lock', roundId: 'round-1', draft: { path: [{ x: me.x, y: me.y }, { x: 3, y: mark(1) }], leaveAt: 0, stamp: null, endLevel: 0 } })
  await host.hear('seat-2', { type: 'skip-guess', roundId: 'round-1' }) // refused, so seat 2 is shown its page again
  expect(leaks(2, heard)).toContain(found)
})

it('player_cannot_act_as_coach', async () => {
  const t = table()
  const { coach, screen, players } = await t.full()
  await start(t, coach)
  const coachOnly: ClientMsg[] = [
    { type: 'pick', habitId: madeUp.habits[0]!.id }, { type: 'seal', roundId: 'round-1', wording: 'x', goals }, { type: 'reveal', roundId: 'round-1' },
    { type: 'next', roundId: 'round-1' }, { type: 'finish', roundId: 'round-1', who: 'a', withWhat: 'b', when: 'c', skipIf: 'd', leftOpen: true },
  ]
  const was = JSON.stringify(t.saved()!.room)
  for (const link of [players[2]!, screen]) for (const msg of coachOnly) expect((await say(t, link, msg)).fault, msg.type).toBe('Only the coach can do that. Wait for the coach.')
  expect((await say(t, coach, { type: 'lock', roundId: 'round-1', draft: drawn(coach, 1) })).fault).toBe('Only a player can do that. Join with a seat code.')
  expect(JSON.stringify(t.saved()!.room)).toBe(was)
})

it('reload keeps the seat and the locked arrow, and is not a second answer', async () => {
  const t = table()
  const { coach, players } = await t.full()
  await start(t, coach)
  await say(t, players[0]!, { type: 'lock', roundId: 'round-1', draft: drawn(players[0]!, 1) })
  const key = JSON.parse(t.heard.get('seat-1')![0]!).token as string
  players[0]!.close()
  const again = await t.join('seat-1-again', { token: key })
  expect(again.get()).toMatchObject({ role: 1, view: { phase: 'drawing', mine: { seat: 1, leaveAt: 0 } } })
  expect((await say(t, again, { type: 'lock', roundId: 'round-1', draft: drawn(again, 1, { leaveAt: 7 }) })).view).toMatchObject({ mine: { leaveAt: 0 } })
  expect(coach.get().view).toMatchObject({ lockedCount: 1 })
})

it('the coach reloads: the room comes back whole, and no guess was ever saved', async () => {
  const t = table()
  const { coach, players } = await t.full()
  await start(t, coach)
  const [one] = players as [RoomLink]
  await say(t, one, { type: 'lock', roundId: 'round-1', draft: drawn(one, 1) })
  await say(t, one, { type: 'reason', roundId: 'round-1', reason: { word: 'clear', basis: 'chose-it', feel: 'guessing' } })
  await say(t, one, { type: 'guess', roundId: 'round-1', aboutSeat: 2, draft: drawn(one, 2, { leaveAt: 9.25 }) })
  expect(one.get().view).toMatchObject({ phase: 'guessing', myGuess: { leaveAt: 9.25 } })
  expect(JSON.stringify(t.saved())).not.toContain('9.25')
  t.restart()
  const back = await t.join('coach-again', { token: ticket.coachToken })
  expect(back.get().view).toMatchObject({ phase: 'coach-waiting', lockedCount: 1, reasonCount: 1 })
  t.wait(30_000)
  const { now } = (await say(t, back, { type: 'reveal', roundId: 'round-1' })).view as Of<'revealed'>
  expect(now.seats.map((s) => s.state)).toEqual(['answered', 'no-answer', 'no-answer', 'no-answer', 'no-answer'])
  expect(now.feelCount).toEqual({ sure: 0, guessing: 1 })
  expect(JSON.stringify(t.saved())).not.toContain('"feel":')
  expect(JSON.stringify(t.heard.get('coach-again')!.at(-1))).not.toContain('"feel":')
  t.restart()
  expect((await t.join('coach-3', { token: ticket.coachToken })).get().view).toEqual({ phase: 'revealed', now, before: null, control: null })
})

describe('while the room is away', () => {
  it('shows the missing lock on the reveal and on reload, only for this seat and round', async () => {
    const t = table()
    const { coach, players } = await t.full()
    await start(t, coach)
    const one = players[0]!, two = players[1]!
    const roundId = 'round-1'
    await say(t, one, { type: 'lock', roundId, draft: drawn(one, 1) })
    t.away('seat-2')
    await say(t, two, { type: 'lock', roundId, draft: drawn(two, 2) })
    expect(two.get().held).toBe(true)
    t.wait(30_000)
    await say(t, coach, { type: 'reveal', roundId })
    t.back('seat-2')
    await t.settle()
    const phone = (link: RoomLink) => {
      const { view, fault, role } = link.get()
      return renderToStaticMarkup(createElement(PlayScreen, { slot: ticket.roomId, seat: role as Seat, view: view!, fault, busy: false, send: link.send }))
    }
    const late = 'Your answer came too late. It is not in this round.'
    expect(two.get().view).toMatchObject({ phase: 'revealed', now: { answers: [{ seat: 1 }] } })
    expect.soft(phone(two)).toContain(late)
    expect(phone(one)).not.toContain(late)
    expect(phone(players[2]!)).not.toContain(late)
    two.close()
    const back = await t.join('reload', { token: t.saved()!.keys.seats[1]!.token! })
    expect.soft(phone(back)).toContain(late)
    await say(t, coach, { type: 'next', roundId })
    expect(back.get()).toMatchObject({ view: { phase: 'waiting-for-coach' }, fault: null })
    expect(phone(back)).not.toContain(late)
  })
  it('a lock is kept and counts when the room is back', async () => {
    const t = table()
    const { coach, players } = await t.full()
    await start(t, coach)
    const [one] = players as [RoomLink]
    t.away('seat-1')
    expect(await say(t, one, { type: 'lock', roundId: 'round-1', draft: drawn(one, 1) })).toMatchObject({ at: 'left', held: true, view: { phase: 'drawing', mine: null } })
    expect(coach.get().view).toMatchObject({ lockedCount: 0 })
    t.back('seat-1')
    await t.settle()
    expect(one.get()).toMatchObject({ at: 'open', held: false, fault: null, view: { mine: { seat: 1 } } })
    expect(coach.get().view).toMatchObject({ lockedCount: 1 })
  })
  it('late_arrow_is_refused: the words changed meanwhile, the page says so, and it never counts for the new words', async () => {
    const t = table()
    const { coach, players } = await t.full()
    await start(t, coach)
    const five = players[4]!
    for (const seat of [1, 2, 3, 4] as Seat[]) await say(t, players[seat - 1]!, { type: 'lock', roundId: 'round-1', draft: drawn(players[seat - 1]!, seat) })
    t.away('seat-5')
    await say(t, five, { type: 'lock', roundId: 'round-1', draft: drawn(five, 5) })
    t.wait(30_000)
    await say(t, coach, { type: 'reveal', roundId: 'round-1' })
    await say(t, coach, { type: 'next', roundId: 'round-1' })
    await start(t, coach, 'New words now.')
    t.back('seat-5')
    await t.settle()
    expect(five.get()).toMatchObject({ fault: 'The words changed while you were drawing. Look at the new sentence and draw again.', view: { phase: 'drawing', mine: null, round: { id: 'round-2' } } })
    expect(coach.get().view).toMatchObject({ lockedCount: 0 })
  })
  it('an old reason goes away when the page moves on', async () => {
    const t = table()
    const { coach, players } = await t.full()
    await start(t, coach)
    expect((await say(t, players[0]!, { type: 'lock', roundId: 'round-1', draft: { ...drawn(players[0]!, 1), path: [] } })).fault).toBe('There is no path yet. Drag from your dot to where you would go.')
    t.wait(30_000)
    await say(t, coach, { type: 'reveal', roundId: 'round-1' })
    expect(players[0]!.get()).toMatchObject({ fault: null, view: { phase: 'revealed' } })
  })
})

it('junk is refused with a reason and changes nothing', async () => {
  const t = table()
  const heard: ServerMsg[] = []
  const host = createHost({ ticket, content: madeUp, tell: (_c, m) => heard.push(m) })
  for (const raw of [null, 'x', {}, { type: 'reveal', roundId: 'round-1' }, { type: 'hello', seatCode: 'a222', extra: 1 }]) await host.hear('stranger', raw)
  expect(heard.map((m) => m.type)).toEqual(['refused', 'refused', 'refused', 'refused', 'refused'])
  expect(t.saved()).toBeNull()
})

it('a message this page does not know yet changes nothing', async () => {
  const t = table()
  let heard: Heard | null = null
  const link = connect({ roomId: 'abcde', seatCode: 'a222', remember: false, dial: (_id, h) => { heard = h; return { send: () => {}, close: () => {} } } })
  const { screen } = await t.full()
  const view = screen.get().view!
  heard!.message({ type: 'welcome', role: 'screen', token: 'key' } as ServerMsg)
  heard!.message({ type: 'view', view } as ServerMsg)
  const before = link.get()
  expect(before.view).toEqual(view)
  heard!.message({ type: 'news', about: 'something later' } as unknown as ServerMsg)
  expect(link.get()).toEqual(before)
})

it.each([[-3_600_000, 30_000], [12_000, 18_000], [3_600_000, 0]])('reload after a clock shift of %i ms bounds the wait', async (shift, wait) => {
  const t = table()
  const { coach, players } = await t.full()
  await start(t, coach)
  await say(t, players[0]!, { type: 'lock', roundId: 'round-1', draft: drawn(players[0]!, 1) })
  t.wait(shift)
  t.restart()
  const back = await t.join('back', { token: ticket.coachToken })
  const view = back.get().view as Of<'coach-waiting'>
  expect(Math.max(0, Date.parse(view.revealFrom) - (1000 + shift))).toBe(wait)
  t.wait(wait)
  expect((await say(t, back, { type: 'reveal', roundId: 'round-1' })).view?.phase).toBe('revealed')
})
