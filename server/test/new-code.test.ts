// A player who changes phones. The coach makes one new code for one seat, and the old phone is out from that moment.
import { env } from 'cloudflare:workers'
import { evictDurableObject } from 'cloudflare:test'
import type { ClientMsg, Seat, SessionCreated } from '@duck/contracts'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { GOALS, HABIT, Phone, SEATS, type Table, arrow, inside, lock, makeRoom, mark, newCode, sitDown, startRound, waitThirtySeconds, web } from './help.ts'

const reveal = { type: 'reveal', roundId: 'round-1' } as const
const again = (t: Table, key: { seatCode: string } | { token: string }) => Phone.join(t.room.roomId, key)
/** The old phone is out: its line is closed, and neither its key nor its code opens the room. */
async function isOut(t: Table, old: Phone, code: string) {
  await expect.poll(() => old.closed).toBe(4009)
  await expect(again(t, { token: old.token })).rejects.toThrow('does not open this room')
  await expect(again(t, { seatCode: code })).rejects.toThrow('does not open this room')
}
const others = (seat: Seat) => SEATS.filter((s) => s !== seat).map((s) => String(mark(s)))
const seats = async (coach: Phone) => { const view = await coach.now(); return view.phase === 'writing' ? view.seats : view.phase }
type Line = { deserializeAttachment(): { role: unknown } }
/** The room's own end of the line of one seat. */
const lineOf = (ctx: DurableObjectState, seat: Seat) => ctx.getWebSockets().find((ws) => (ws as unknown as Line).deserializeAttachment().role === seat)!

describe('a new code for one seat', () => {
  it('works once, and the old code, key and line stop straight away', async () => {
    const t = await sitDown()
    const code = await newCode(t.coach, 3)
    await isOut(t, t.players[2]!, t.room.seatCodes[2]!)
    const phone = await again(t, { seatCode: code })
    expect(phone.role).toBe(3)
    await expect(again(t, { seatCode: code })).rejects.toThrow('taken')
    phone.send({ type: 'hello', token: phone.token }) // what every app does the moment it is let in
    await phone.sync()
    await evictDurableObject(t.stub, { webSockets: 'close' })
    await expect(again(t, { seatCode: code })).rejects.toThrow('taken')
    expect((await again(t, { token: phone.token })).role).toBe(3) // a reload
  })
  it('changes nothing for the other seats', async () => {
    const t = await sitDown()
    await startRound(t)
    await newCode(t.coach, 3)
    for (const seat of [1, 2, 4, 5] as Seat[]) {
      expect((await lock(t, seat)).refused).toBeNull()
      expect((await again(t, { token: t.players[seat - 1]!.token })).role).toBe(seat)
    }
    expect((await again(t, { token: t.screen.token })).role).toBe('screen')
  })
  it('only the coach can make one', async () => {
    const t = await sitDown()
    const try3 = async () => {
      const before = await inside(t, (room) => JSON.stringify(room.saved))
      for (const phone of [t.players[0]!, t.players[2]!, t.screen]) expect((await phone.ask({ type: 'new-code', seat: 3 })).refused).toBe('role')
      const stranger = await Phone.open(t.room.roomId)
      stranger.send({ type: 'new-code', seat: 3 })
      expect(await stranger.next()).toMatchObject({ type: 'refused', field: 'type' })
      expect(await inside(t, (room) => JSON.stringify({ ...room.saved, keys: null }))).toBe(JSON.stringify({ ...JSON.parse(before), keys: null }))
      expect(t.players[2]!.closed).toBeNull()
    }
    await try3()
    await startRound(t)
    await try3()
  })
  it('a second one ends the first, so a coach whose line dropped can ask again', async () => {
    const t = await sitDown()
    await startRound(t)
    // The room takes the message, and the line is gone before the answer arrives.
    await inside(t, (room, ctx) => {
      const ws = ctx.getWebSockets().find((s) => (s as unknown as Line).deserializeAttachment().role === 'coach')!
      ;(room.webSocketMessage as (ws: WebSocket, raw: string) => void)(ws, JSON.stringify({ type: 'new-code', seat: 3 }))
    })
    const lost = await t.coach.sync().then((said) => said.find((m) => m.type === 'new-code')!.code)
    await evictDurableObject(t.stub, { webSockets: 'close' })
    const coach = await again(t, { token: t.coach.token })
    expect(coach.heard.join()).not.toContain('"code"')
    const code = await newCode(coach, 3)
    expect(code).not.toBe(lost)
    await expect(again(t, { seatCode: lost })).rejects.toThrow('does not open this room')
    expect((await again(t, { seatCode: code })).role).toBe(3)
  })
  it('uses a fresh code when the reply is lost on the coach line', async () => {
    const t = await sitDown()
    const old = t.players[2]!
    const heard = t.coach.heard.length
    const lost = await inside(t, (room, ctx) => {
      const ws = ctx.getWebSockets().find((s) => (s as unknown as Line).deserializeAttachment().role === 'coach')!
      const send = room.send as (target: WebSocket, msg: unknown) => void
      room.send = (target: WebSocket, msg: unknown) => {
        if (target === ws && (msg as { type?: string }).type === 'new-code') ws.close(1000, 'Line dropped.')
        send(target, msg)
      }
      ;(room.webSocketMessage as (ws: WebSocket, raw: string) => void)(ws, JSON.stringify({ type: 'new-code', seat: 3 }))
      return (room.saved as unknown as { keys: { seats: Record<Seat, { code?: string }> } }).keys.seats[3].code!
    })
    await expect.poll(() => t.coach.closed).toBe(1000)
    expect(t.coach.heard.slice(heard).join()).not.toContain('"type":"new-code"')
    await evictDurableObject(t.stub, { webSockets: 'close' })
    const coach = await again(t, { token: t.coach.token })
    const code = await newCode(coach, 3)
    expect(code).not.toBe(lost)
    await expect(again(t, { seatCode: lost })).rejects.toThrow('does not open this room')
    await expect(again(t, { seatCode: t.room.seatCodes[2]! })).rejects.toThrow('does not open this room')
    await expect(again(t, { token: old.token })).rejects.toThrow('does not open this room')
    expect((await again(t, { seatCode: code })).role).toBe(3)
  })
  it('ends a new phone too, when the coach asks once more', async () => {
    const t = await sitDown()
    const first = await newCode(t.coach, 3)
    const phone = await again(t, { seatCode: first })
    const second = await newCode(t.coach, 3)
    await isOut(t, phone, first)
    expect((await again(t, { seatCode: second })).role).toBe(3)
  })
  it('works for a seat nobody has taken yet', async () => {
    const room = await makeRoom()
    const coach = await Phone.join(room.roomId, { token: room.coachToken })
    const code = await newCode(coach, 2)
    await expect(Phone.join(room.roomId, { seatCode: room.seatCodes[1]! })).rejects.toThrow('does not open this room')
    expect((await Phone.join(room.roomId, { seatCode: code })).role).toBe(2)
  })
})

describe('the old phone stays out', () => {
  it.each(['old first', 'new first'])('when both connect at the same moment, %s', async (order) => {
    const t = await sitDown()
    await startRound(t)
    const old = t.players[2]!
    const code = await newCode(t.coach, 3)
    const oldTries = () => [again(t, { token: old.token }), again(t, { seatCode: t.room.seatCodes[2]! })]
    const newTry = () => again(t, { seatCode: code })
    const tries = order === 'old first' ? [...oldTries(), newTry()] : [newTry(), ...oldTries()]
    const came = await Promise.allSettled(tries)
    expect(came.flatMap((c) => (c.status === 'fulfilled' ? [c.value.role] : []))).toEqual([3])
    const phone = (await Promise.allSettled(tries)).find((c) => c.status === 'fulfilled')!.value
    expect((await phone.ask({ type: 'lock', roundId: 'round-1', draft: arrow(3, { leaveAt: 4 }) })).view).toMatchObject({ mine: { leaveAt: 4 } })
    expect(phone.closed).toBeNull()
  })
  it('when it connects again while the coach asks', async () => {
    const t = await sitDown()
    const old = t.players[2]!
    const [code, back] = await Promise.all([newCode(t.coach, 3), again(t, { token: old.token }).catch(() => null)])
    if (back) await expect.poll(() => back.closed).toBe(4009)
    await isOut(t, old, t.room.seatCodes[2]!)
    expect((await again(t, { seatCode: code })).role).toBe(3)
  })
  it.each([false, true])('when its arrow was already on the way, and the new phone is in: %s', async (joined) => {
    const t = await sitDown()
    await startRound(t)
    const say = JSON.stringify({ type: 'lock', roundId: 'round-1', draft: arrow(3) } satisfies ClientMsg)
    const line = await inside(t, (room, ctx) => { room.oldLine = lineOf(ctx, 3); return room.oldLine !== undefined })
    expect(line).toBe(true)
    const code = await newCode(t.coach, 3)
    const phone = joined ? await again(t, { seatCode: code }) : null
    const late = (raw: string) => inside(t, (room) => (room.webSocketMessage as (ws: WebSocket, raw: string) => void)(room.oldLine as WebSocket, raw))
    await late(say)
    await late(JSON.stringify({ type: 'hello', seatCode: code } satisfies ClientMsg))
    await late(say)
    expect(await t.coach.now()).toMatchObject({ lockedCount: 0 })
    // The late words of the old phone do not spend the new code either.
    expect(await inside(t, (room) => (room.saved as unknown as { keys: { seats: Record<Seat, { proven: boolean }> } }).keys.seats[3].proven)).toBe(false)
    const now = phone ?? await again(t, { seatCode: code })
    expect((await now.ask({ type: 'lock', roundId: 'round-1', draft: arrow(3, { leaveAt: 4 }) })).view).toMatchObject({ mine: { leaveAt: 4 } })
  })
  it('keeps an old saved arrow when its seat gets a new code', async () => {
    const t = await sitDown()
    await startRound(t)
    const old = t.players[2]!
    await lock(t, 3)
    await old.ask({ type: 'reason', roundId: 'round-1', reason: { word: 'clear', basis: 'chose-it' } })
    await inside(t, (room, ctx) => {
      const saved = room.saved as unknown as { keys: { seats: Record<Seat, { token: string | null; proven: boolean; code?: string }> } }
      for (const seat of SEATS) delete saved.keys.seats[seat].code
      ctx.storage.kv.put('room', room.saved)
    })
    await evictDurableObject(t.stub)
    const coach = await again(t, { token: t.coach.token })
    const code = await newCode(coach, 3)
    await evictDurableObject(t.stub, { webSockets: 'close' })
    const back = await again(t, { token: t.coach.token })
    const view = await back.now()
    expect(view).toMatchObject({ phase: 'coach-waiting', lockedCount: 1, reasonCount: 1 })
    expect(JSON.stringify(view)).not.toContain(JSON.stringify(arrow(3)))
    expect(JSON.stringify(view)).not.toContain(JSON.stringify({ word: 'clear', basis: 'chose-it' }))
    await expect(again(t, { seatCode: t.room.seatCodes[2]! })).rejects.toThrow('does not open this room')
    await expect(again(t, { token: old.token })).rejects.toThrow('does not open this room')
    expect((await again(t, { seatCode: code })).role).toBe(3)
    expect(await back.now()).toMatchObject({ phase: 'coach-waiting', lockedCount: 1, reasonCount: 1 })
  })
})

describe('the switch in the middle of a round', () => {
  it('while drawing: the new phone draws and locks, also after the room slept', async () => {
    const t = await sitDown()
    await startRound(t)
    await lock(t, 1)
    const code = await newCode(t.coach, 3)
    await evictDurableObject(t.stub) // asleep before the new phone comes
    const phone = await again(t, { seatCode: code })
    expect(await phone.now()).toMatchObject({ phase: 'drawing', mine: null })
    await evictDurableObject(t.stub)
    expect((await phone.ask({ type: 'lock', roundId: 'round-1', draft: arrow(3) })).view).toMatchObject({ mine: { seat: 3 } })
    await isOut(t, t.players[2]!, t.room.seatCodes[2]!)
    expect(await t.coach.now()).toMatchObject({ lockedCount: 2 })
    expect(phone.heard.join()).not.toContain(String(mark(1)))
  })
  it('after the lock: the answer stays, the new phone sees it, and cannot lock again or see anything early', async () => {
    const t = await sitDown()
    await startRound(t)
    for (const seat of SEATS) await lock(t, seat)
    const code = await newCode(t.coach, 3)
    expect(await t.coach.now()).toMatchObject({ phase: 'coach-waiting', lockedCount: 5 })
    let phone = await again(t, { seatCode: code })
    expect(await phone.now()).toMatchObject({ phase: 'drawing', mine: { seat: 3, leaveAt: 1, path: arrow(3).path } })
    expect((await phone.ask({ type: 'lock', roundId: 'round-1', draft: arrow(3, { leaveAt: 7 }) })).view).toMatchObject({ mine: { leaveAt: 1 } })
    expect((await phone.ask(reveal)).refused).toBe('role')
    const early = phone.heard.join()
    phone = await again(t, { token: phone.token }) // a reload
    expect(await phone.now()).toMatchObject({ mine: { leaveAt: 1 } })
    for (const text of [...others(3), 'lockedCount', '"goals"', '"salt"', 'clear-with-ability']) expect(early + phone.heard.join()).not.toContain(text)
    const { view } = await t.coach.ask(reveal)
    if (view.phase !== 'revealed') throw new Error(view.phase)
    expect(view.now.answers.map((a) => [a.seat, a.leaveAt])).toEqual(SEATS.map((s) => [s, 1]))
  })
  it('a guess about a teammate goes with the player who made it, and the other guesses stay', async () => {
    const t = await sitDown()
    await startRound(t)
    for (const seat of [1, 3] as Seat[]) {
      await lock(t, seat)
      const player = t.players[seat - 1]!
      await player.ask({ type: 'reason', roundId: 'round-1', reason: { word: 'clear', basis: 'chose-it' } })
      const about = seat + 1 as Seat
      expect((await player.ask({ type: 'guess', roundId: 'round-1', aboutSeat: about, draft: arrow(about, { leaveAt: 6 }) })).view).toMatchObject({ myGuess: { leaveAt: 6 } })
    }
    const phone = await again(t, { seatCode: await newCode(t.coach, 3) })
    expect(await phone.now()).toMatchObject({ phase: 'guessing', aboutSeat: 4, myGuess: null })
    expect(phone.heard.join()).not.toContain('"leaveAt":6')
    expect((await phone.ask({ type: 'guess', roundId: 'round-1', aboutSeat: 4, draft: arrow(4, { leaveAt: 2 }) })).view).toMatchObject({ myGuess: { leaveAt: 2 } })
    expect(await t.players[0]!.now()).toMatchObject({ myGuess: { leaveAt: 6 } })
  })
  it('during the reveal: the new phone sees the arrows, cannot add one, and plays the next round', async () => {
    const t = await sitDown()
    await startRound(t)
    for (const seat of [1, 2, 4, 5] as Seat[]) await lock(t, seat)
    await waitThirtySeconds(t)
    const early = await newCode(t.coach, 3)
    const joining = again(t, { seatCode: early }).catch(() => null)
    t.coach.send(reveal)
    t.coach.send({ type: 'new-code', seat: 3 })
    const code = (await t.coach.sync()).findLast((m) => m.type === 'new-code')!.code
    const first = await joining
    if (first) await expect.poll(() => first.closed).toBe(4009)
    const phone = await again(t, { seatCode: code })
    expect(await phone.now()).toMatchObject({ phase: 'revealed', now: { seats: [{}, {}, { seat: 3, state: 'no-answer' }, {}, {}] } })
    expect((await phone.ask({ type: 'lock', roundId: 'round-1', draft: arrow(3) })).refused).toBe('phase')
    await t.coach.ask({ type: 'next', roundId: 'round-1' })
    await t.coach.ask({ type: 'seal', roundId: 'round-2', wording: 'New words now.', goals: GOALS })
    expect((await phone.ask({ type: 'lock', roundId: 'round-2', draft: arrow(3, {}, 1) })).view).toMatchObject({ mine: { seat: 3, roundId: 'round-2' } })
  })
  it('nobody but the coach is told, except in the lobby, where every screen shows who is in', async () => {
    const t = await sitDown()
    const quiet = [t.screen, ...t.players.filter((_, i) => i !== 2)]
    await newCode(t.coach, 3)
    for (const phone of [...quiet, t.coach]) expect(await phone.now()).toMatchObject({ phase: 'lobby', seats: [{}, {}, { seat: 3, joined: false, code: null }, {}, {}] })
    await again(t, { seatCode: await newCode(t.coach, 3) })
    for (const phone of [...quiet, t.coach]) expect(await phone.now()).toMatchObject({ seats: [{}, {}, { seat: 3, joined: true, code: null }, {}, {}] })
    await startRound(t)
    for (const phone of quiet) await phone.sync()
    await again(t, { seatCode: await newCode(t.coach, 3) })
    for (const phone of quiet) expect(await phone.sync()).toEqual([])
  })
})

describe('the new code itself', () => {
  afterEach(() => { vi.restoreAllMocks() })
  it('goes only to the line that asked: in no view, log, saved session, web reply or error', async () => {
    const logged: string[] = []
    for (const how of ['error', 'log', 'warn', 'info', 'debug'] as const) vi.spyOn(console, how).mockImplementation((...said) => { logged.push(said.map(String).join(' ')) })
    const t = await sitDown()
    const tab = await again(t, { token: t.coach.token }) // the coach's other tab
    const codes = [await newCode(t.coach, 3)]
    await t.coach.ask({ type: 'pick', habitId: HABIT.id })
    codes.push(await newCode(t.coach, 3))
    await t.coach.ask({ type: 'seal', roundId: 'round-1', wording: 'Clear the low road.', goals: GOALS })
    codes.push(await newCode(t.coach, 3))
    await expect(again(t, { seatCode: codes[0]! })).rejects.toThrow('does not open this room')
    const phone = await again(t, { seatCode: codes[2]! })
    await phone.ask({ type: 'lock', roundId: 'round-1', draft: arrow(3) })
    await expect(again(t, { seatCode: codes[2]! })).rejects.toThrow('taken')
    await waitThirtySeconds(t)
    await t.coach.ask(reveal)
    codes.push(await newCode(t.coach, 5))
    await t.coach.ask({ type: 'finish', roundId: 'round-1', who: 'a', withWhat: 'b', when: 'c', skipIf: 'd', leftOpen: true })
    codes.push(await newCode(t.coach, 4))
    expect(new Set(codes).size).toBe(5)

    const headers = { authorization: `Bearer ${t.room.coachToken}` }
    const made = await (await web('/api/sessions', { method: 'POST', headers, body: JSON.stringify({ roomId: t.room.roomId }) })).json() as SessionCreated
    const everything: Record<string, string> = { log: logged.join('\n') }
    for (const table of ['sessions', 'session_rounds']) everything[table] = JSON.stringify((await env.DB.prepare(`SELECT * FROM ${table}`).all()).results)
    for (const path of [`/api/sessions/${made.id}`, `/api/rooms/${t.room.roomId}`, `/api/rooms/${t.room.roomId}/socket`, '/api/health']) everything[path] = await (await web(path)).text()
    everything.state = await inside(t, (room) => JSON.stringify(room.saved.state)) // what every view and every saved session is made from
    for (const [name, p] of Object.entries<Phone>({ tab, screen: t.screen, phone, ...Object.fromEntries(t.players.entries()) })) { if (p.closed === null) await p.sync(); everything[name] = p.heard.join('\n') }
    await t.coach.sync()
    everything.coach = t.coach.heard.filter((h) => JSON.parse(h).type !== 'new-code').join('\n')
    expect(everything.sessions).toContain(made.id)
    expect(Object.entries(everything).filter(([, text]) => codes.some((code) => text.includes(code))).map(([where]) => where)).toEqual([])
  })
})

describe('who is in, on the page where the coach writes', () => {
  it('has the seats as numbers, and follows who joins and who changes phones', async () => {
    const room = await makeRoom()
    const coach = await Phone.join(room.roomId, { token: room.coachToken })
    const screen = await Phone.join(room.roomId, { seatCode: room.screenCode })
    const second = await Phone.join(room.roomId, { seatCode: room.seatCodes[1]! })
    const { view } = await coach.ask({ type: 'pick', habitId: HABIT.id })
    expect(view).toMatchObject({ phase: 'writing', seats: [2] })
    for (const phone of [screen, second]) await phone.sync()

    const heard = coach.heard.length
    await Phone.join(room.roomId, { seatCode: room.seatCodes[0]! })
    await expect.poll(() => coach.heard.length).toBe(heard + 1) // without asking
    expect(await seats(coach)).toEqual([1, 2])
    const code = await newCode(coach, 2)
    expect(await seats(coach)).toEqual([1])
    await Phone.join(room.roomId, { seatCode: code })
    expect(await seats(coach)).toEqual([1, 2])
    expect(await seats(await Phone.join(room.roomId, { token: room.coachToken }))).toEqual([1, 2]) // a reload
    expect(await screen.sync()).toEqual([])
    for (const phone of [screen, second]) expect(phone.heard.slice(-1).join()).not.toMatch(/"seats"/)
  })
  it('keeps a disconnected player in the writing seats and lets them return with their key', async () => {
    const t = await sitDown()
    await t.coach.ask({ type: 'pick', habitId: HABIT.id })
    const player = t.players[2]!
    await inside(t, (_room, ctx) => lineOf(ctx, 3).close(1000, 'Line dropped.'))
    await expect.poll(() => player.closed).toBe(1000)
    await evictDurableObject(t.stub, { webSockets: 'close' })
    const coach = await again(t, { token: t.coach.token })
    expect(await seats(coach)).toContain(3)
    expect((await again(t, { token: player.token })).role).toBe(3)
  })
  it('keeps the habits until a round has been shown, and never their later counts', async () => {
    const t = await sitDown()
    const lobby = await t.coach.now()
    const { view } = await t.coach.ask({ type: 'pick', habitId: HABIT.id })
    if (lobby.phase !== 'lobby' || view.phase !== 'writing') throw new Error(view.phase)
    expect(view.habits).toEqual(lobby.habits)
    expect(JSON.stringify(view)).not.toMatch(/"later"|"state"/)
    const back = await again(t, { token: t.coach.token })
    expect(await back.now()).toEqual(view)
    await back.ask({ type: 'seal', roundId: 'round-1', wording: 'Go now.', goals: GOALS })
    await waitThirtySeconds(t)
    await back.ask(reveal)
    const next = await back.ask({ type: 'next', roundId: 'round-1' })
    expect(next.view).toMatchObject({ phase: 'writing', seats: SEATS })
    expect(next.view).not.toHaveProperty('habits')
  })
  it('is for the coach only: players and the big screen still get one bare waiting page', async () => {
    const t = await sitDown()
    await t.coach.ask({ type: 'pick', habitId: HABIT.id })
    for (const phone of [t.screen, ...t.players]) expect(await phone.now()).toEqual({ phase: 'waiting-for-coach' })
  })
})
