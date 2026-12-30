// The coach corrects how the room read the arrows. Every rule for that, on real rooms.
import { evictDurableObject } from 'cloudflare:test'
import { env } from 'cloudflare:workers'
import type { ClientMsg, Goal, Seat, SessionCreated, SessionOpened, Shown, View } from '@duck/contracts'
import { teamPlans } from '@duck/contracts/lines'
import { describe, expect, it } from 'vitest'
import { GOALS, Phone, SEATS, type Table, arrow, inside, lock, sitDown, startRound, waitThirtySeconds, web, HABIT, ROUNDS, LOW, LOW_ROUNDS } from './help.ts'

type Choice = Seat[] | 'unsure' | null
const correct = (coachReading: Choice, roundId = 'round-1'): ClientMsg => ({ type: 'coach-reading', roundId, coachReading })
const reveal = (roundId = 'round-1'): ClientMsg => ({ type: 'reveal', roundId })
const JOB = { who: 'Seat 2', withWhat: 'a drone', when: 'before we go', skipIf: 'you see it is gone' }
const finish = (leftOpen: boolean, roundId = 'round-1'): ClientMsg => ({ type: 'finish', roundId, ...JOB, leftOpen })
const everyone = (t: Table) => [t.coach, t.screen, ...t.players]
const stored = (t: Table) => inside(t, (room) => structuredClone(room.saved.state))
const without = ({ coachReading: _, ...rest }: Shown) => rest
/** A new connection for the same person, so the speed limit is never what stops a message. */
const again = (t: Table, phone: Phone) => Phone.join(t.room.roomId, { token: phone.token })
const nowOf = (view: View) => { if (view.phase !== 'revealed') throw new Error(view.phase); return view.now }

/** Seat 1 really clears the spot when `clears` is set. Otherwise nobody goes near it. With `hold`, all five stay put. */
async function revealed({ answered = SEATS, clears = false, hold = false, goals = GOALS }: { answered?: Seat[]; clears?: boolean; hold?: boolean; goals?: Goal[] } = {}) {
  const t = await sitDown()
  const rounds = clears ? LOW_ROUNDS : ROUNDS
  await t.coach.ask({ type: 'pick', habitId: clears ? LOW.id : HABIT.id })
  await t.coach.ask({ type: 'seal', roundId: 'round-1', wording: 'Somebody clear the low road first.', goals })
  for (const seat of answered) {
    const from = arrow(seat, {}, 0, rounds).path[0]!
    const more = clears && seat === 1 ? { path: [from, { x: 32, y: 45 }, { x: 44, y: 36 }], leaveAt: 0, stamp: { ability: 'drone', at: 1 } } : hold ? { path: [from], leaveAt: 0, hold } : {}
    expect((await t.players[seat - 1]!.ask({ type: 'lock', roundId: 'round-1', draft: arrow(seat, more, 0, rounds) })).refused).toBeNull()
  }
  if (answered.length < 5) await waitThirtySeconds(t)
  await t.coach.ask(reveal())
  return t
}

describe('who may correct, and when', () => {
  it('only the coach: no player, not the big screen, not a stranger, not the coach of another room', async () => {
    const [t, other] = await Promise.all([revealed(), sitDown()])
    const before = await stored(t)
    for (const phone of [t.screen, ...t.players]) {
      for (const choice of [[1], [], 'unsure', null] as Choice[]) {
        expect((await (await again(t, phone)).ask(correct(choice))).refused, `${phone.role}`).toBe('role')
      }
    }
    const stranger = await Phone.open(t.room.roomId)
    stranger.send(correct([1]))
    expect(await stranger.next()).toMatchObject({ type: 'refused', field: 'type' })
    await expect(Phone.join(t.room.roomId, { token: other.room.coachToken })).rejects.toThrow('not welcome')
    expect((await other.coach.ask(correct([1]))).refused).toBe('phase')
    expect(await stored(t)).toEqual(before)
  })
  it('not before the reveal, and nobody hears of the try', async () => {
    const t = await sitDown()
    const refused = async (at: string) => {
      const before = await stored(t)
      for (const phone of everyone(t)) await phone.sync()
      expect((await t.coach.ask(correct([1]))).refused, at).toBe('phase')
      for (const phone of [t.screen, ...t.players]) expect(await phone.sync(), at).toEqual([])
      expect(await stored(t), at).toEqual(before)
    }
    await refused('lobby')
    await t.coach.ask({ type: 'pick', habitId: HABIT.id })
    await refused('writing')
    await startRound(t)
    await refused('drawing')
    for (const seat of SEATS) await lock(t, seat)
    await refused('all five locked')
  })
  it('not a round that has moved on, and not after the last line', async () => {
    const t = await revealed()
    await t.coach.ask(correct([2]))
    const kept = (await stored(t)).shown[0]
    await t.coach.ask({ type: 'next', roundId: 'round-1' })
    expect(await t.coach.ask(correct([3]))).toMatchObject({ refused: 'roundId', why: 'That round is over.' })
    expect((await t.coach.ask(correct([3], 'round-2'))).refused).toBe('phase')
    const coach = await again(t, t.coach)
    await coach.ask({ type: 'seal', roundId: 'round-2', wording: 'Seat 1 clears the low road.', goals: GOALS })
    for (const seat of SEATS) await lock(t, seat, {}, 'round-2', 1)
    expect((await coach.ask(correct(null))).refused).toBe('roundId')
    await coach.ask(reveal('round-2'))
    const late = await again(t, t.coach)
    expect((await late.ask(correct(null))).refused).toBe('roundId')
    expect((await late.ask(correct([1], 'round-9'))).refused).toBe('roundId')
    await late.ask(finish(true, 'round-2'))
    expect((await late.ask(correct([1], 'round-2'))).refused).toBe('phase')
    const { shown } = await stored(t)
    expect(shown[0]).toEqual(kept)
    expect(shown[1]).not.toHaveProperty('coachReading')
  })
  it('only seats that answered, and never a round nobody answered', async () => {
    const t = await revealed({ answered: [1, 2, 3, 4] })
    const before = await stored(t)
    expect((await t.coach.ask(correct([1, 5]))).refused).toBe('coachReading')
    expect(await stored(t)).toEqual(before)
    const empty = await revealed({ answered: [] })
    for (const choice of [[], 'unsure', [1]] as Choice[]) expect((await empty.coach.ask(correct(choice))).refused).toBe('coachReading')
  })
})

describe('what a correction changes', () => {
  it.each([[[2]], [[4, 2]], [[]], ['unsure']] as [Choice][])('%j reaches every screen beside our own reading, changes nothing else, and can be undone', async (choice) => {
    const t = await revealed({ clears: true })
    const first = await stored(t)
    expect(first.shown[0]!.reading.arrivals.filter((a) => a.cleared).map((a) => a.seat)).toEqual([1])
    await t.coach.ask(correct(choice))
    const after = await stored(t)
    const wanted = Array.isArray(choice) ? [...choice].sort() : choice
    expect(after.shown[0]!.coachReading).toEqual(wanted)
    expect({ ...after, shown: after.shown.map(without) }).toEqual(first)
    for (const phone of everyone(t)) {
      const now = nowOf(await phone.now())
      expect(now.coachReading, `${phone.role}`).toEqual(wanted)
      expect(without(now), `${phone.role}`).toEqual(JSON.parse(JSON.stringify(first.shown[0])))
    }
    await t.coach.ask(correct(null))
    expect(await stored(t)).toEqual(first)
    for (const phone of everyone(t)) expect(nowOf(await phone.now()), `${phone.role}`).not.toHaveProperty('coachReading')
  })
  it('is on disk before anybody is told', async () => {
    const t = await revealed()
    const order = await inside(t, (room, ctx) => {
      const log: string[] = []
      const put = ctx.storage.kv.put.bind(ctx.storage.kv)
      ctx.storage.kv.put = (key: string, value: unknown) => { log.push('saved'); put(key, value) }
      const view = room.view as (...a: unknown[]) => unknown
      room.view = (...a: unknown[]) => { log.push('shown'); return view(...a) }
      const ws = ctx.getWebSockets().find((s) => (s.deserializeAttachment() as { role: unknown }).role === 'coach')!
      ;(room.webSocketMessage as (ws: WebSocket, raw: string) => void)(ws, JSON.stringify(correct([2])))
      return log
    })
    expect(order).toEqual(['saved', ...Array(7).fill('shown')])
  })
  it('survives a sleeping room and a reload of every screen', async () => {
    const t = await revealed()
    await t.coach.ask(correct([2, 3]))
    await evictDurableObject(t.stub)
    expect(nowOf(await t.players[0]!.now()).coachReading).toEqual([2, 3])
    await evictDurableObject(t.stub, { webSockets: 'close' })
    for (const phone of everyone(t)) expect(nowOf(await (await again(t, phone)).now()).coachReading, `${phone.role}`).toEqual([2, 3])
  })
})

describe('the compare step', () => {
  it('keeps the correction of each round, and picks the same rounds to compare', async () => {
    const t = await revealed()
    await t.coach.ask(correct([2]))
    const play = async (roundId: string, wording: string, scene: number, choice: Choice) => {
      const coach = await again(t, t.coach)
      const writing = await coach.ask({ type: 'next', roundId: `round-${Number(roundId.at(-1)) - 1}` })
      await coach.ask({ type: 'seal', roundId, wording, goals: GOALS })
      for (const seat of SEATS) await t.players[seat - 1]!.ask({ type: 'lock', roundId, draft: arrow(seat, {}, scene) })
      await coach.ask(reveal(roundId))
      return { writing: writing.view, view: (await coach.ask(correct(choice, roundId))).view }
    }
    const similar = (from: number) => ROUNDS.findIndex((s) => s.scene.id === ROUNDS[from]!.similarId)
    const second = await play('round-2', 'Somebody clear the low road first!', similar(0), 'unsure')
    expect(second.writing).toMatchObject({ phase: 'writing', before: { id: 'round-1', coachReading: [2] } })
    const third = await play('round-3', 'Seat 1 clears the low road.', similar(similar(0)), null)
    expect(third.view).toMatchObject({ before: { id: 'round-1', coachReading: [2] }, control: { id: 'round-2', coachReading: 'unsure' } })
    expect(nowOf(third.view)).not.toHaveProperty('coachReading')
  })
})

describe('the last line and the saved session', () => {
  const NOTE = 'The coach read it this way. Seat 2 cleared it. Our reading was that nobody cleared it.'
  // The made-up habit is dead, so every line ends with this.
  const SKIP = 'We rarely saw it set from this spot: 1 of 20 rounds, May 10, 2030 to Jun 10, 2030. Skip this check unless you see it.'
  it('a job needs a marked answer that her reading meets', async () => {
    const t = await revealed()
    expect((await t.coach.ask(finish(false))).refused).toBe('leftOpen')
    for (const choice of [[], 'unsure', [2, 3]] as Choice[]) {
      const coach = await again(t, t.coach)
      await coach.ask(correct(choice))
      expect(await coach.ask(finish(false)), JSON.stringify(choice)).toMatchObject({ refused: 'leftOpen', view: { phase: 'revealed' } })
    }
    const coach = await again(t, t.coach)
    await coach.ask(correct([2]))
    expect((await coach.ask(finish(false))).refused).toBeNull()
  })
  it('a job our reading allowed is refused once she says nobody cleared it, and open is always allowed', async () => {
    const t = await revealed({ clears: true })
    await t.coach.ask(correct([]))
    expect((await t.coach.ask(finish(false))).refused).toBe('leftOpen')
    expect((await t.coach.ask(finish(true))).refused).toBeNull()
    const usual = await revealed({ clears: true })
    expect((await usual.coach.ask(finish(false))).refused).toBeNull()
  })
  it('a plan for the whole team must be the one the round gives, before a correction, with one, and after an undo', async () => {
    const goals: Goal[] = [...GOALS, { who: 'any', how: 'ignore', grade: 'fine' }]
    const team = (withWhat: string): ClientMsg => ({ type: 'finish', roundId: 'round-1', ...JOB, who: 'Everyone', withWhat, leftOpen: false })
    const [ignore, around] = [team(teamPlans.ignore.withWhat), team(teamPlans['go-around'].withWhat)]
    const stay = () => revealed({ goals, hold: true })
    const refused = { refused: 'who', view: { phase: 'revealed' } }

    const plain = await stay()
    expect(await plain.coach.ask(around), 'an answer nobody marked').toMatchObject(refused)
    expect(await plain.coach.ask(ignore)).toMatchObject({ refused: null, view: { phase: 'finished', card: { who: 'Everyone' } } })

    const fixed = await stay()
    await fixed.coach.ask(correct([2]))
    const before = await stored(fixed)
    for (const plan of [ignore, around]) expect(await fixed.coach.ask(plan), 'Seat 2 cleared it').toMatchObject(refused)
    expect(await stored(fixed)).toEqual(before)
    expect((await fixed.coach.ask(finish(false))).refused).toBeNull()

    const undone = await stay()
    await undone.coach.ask(correct([2]))
    expect(await undone.coach.ask(ignore)).toMatchObject(refused)
    await undone.coach.ask(correct(null))
    expect(await undone.coach.ask(around)).toMatchObject(refused)
    expect((await undone.coach.ask(ignore)).refused).toBeNull()
  })
  it('says so on every finished screen and in the saved session, and not in its first reply', async () => {
    const t = await revealed()
    await t.coach.ask(correct([2]))
    await t.coach.ask(finish(false))
    const plain = await revealed()
    await plain.coach.ask(finish(true))
    expect(await plain.coach.now()).toMatchObject({ phase: 'finished', line: `Still open: nobody has this job. ${SKIP}` })
    const line = `${NOTE} ${SKIP}`
    for (const phone of [...everyone(t), await again(t, t.players[1]!)]) expect(await phone.now()).toMatchObject({ phase: 'finished', line })

    const headers = { authorization: `Bearer ${t.room.coachToken}` }
    const made = await (await web('/api/sessions', { method: 'POST', headers, body: JSON.stringify({ roomId: t.room.roomId }) })).json() as SessionCreated
    const LEAK = /coachReading|coach-reading|read it this way|cleared it/
    for (const key of [undefined, t.room.coachToken, made.deleteKey]) {
      const first = await web(`/api/sessions/${made.id}`, key ? { headers: { authorization: `Bearer ${key}` } } : {})
      expect(await first.text()).not.toMatch(LEAK)
    }
    const refused = await web(`/api/sessions/${made.id}/lock`, { method: 'POST', body: '{"draft":{}}' })
    expect(await refused.text()).not.toMatch(LEAK)
    const opened = await (await web(`/api/sessions/${made.id}/lock`, { method: 'POST', body: JSON.stringify({ draft: arrow(3) }) })).json() as SessionOpened
    const { shown } = await stored(t)
    expect(opened.session.line).toBe(line)
    expect(opened.session.rounds).toEqual(JSON.parse(JSON.stringify(shown)))
    expect(opened.session.rounds[0]).toMatchObject({ coachReading: [2], reading: { arrivals: shown[0]!.reading.arrivals } })
    expect(await env.DB.prepare('SELECT line FROM sessions WHERE id = ?').bind(made.id).first()).toEqual({ line })
  })
})
