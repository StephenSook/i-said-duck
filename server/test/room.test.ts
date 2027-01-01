import { evictDurableObject, runDurableObjectAlarm } from 'cloudflare:test'
import { env } from 'cloudflare:workers'
import type { ClientMsg, View } from '@duck/contracts'
import { sealBytes } from '@duck/contracts/seal'
import { describe, expect, it } from 'vitest'
import { type Rounds } from '../src/rounds.ts'
import { GOALS, Phone, SEATS, WORDS, arrow, inside, lock, makeRoom, mark, sitDown, startRound, waitThirtySeconds, web, HABIT, ROUNDS, LOW, LOW_ROUNDS } from './help.ts'

const reveal = { type: 'reveal', roundId: 'round-1' } as const
/** A browser cannot read a 404 on a socket. It can read why an open one was closed. */
const knock = async (roomId: string) => { const phone = await Phone.open(roomId); await expect(phone.next()).rejects.toThrow('socket closed'); return phone.closed }

it('six screens finish the whole loop', async () => {
  const t = await sitDown()
  await startRound(t)
  for (const seat of SEATS) expect((await lock(t, seat)).refused).toBeNull()
  await t.players[0]!.ask({ type: 'reason', roundId: 'round-1', reason: { word: 'Somebody', basis: 'took-it-this-way' } })
  expect(await t.coach.now()).toMatchObject({ phase: 'coach-waiting', lockedCount: 5, reasonCount: 1 })

  const first = await t.coach.ask(reveal)
  if (first.view.phase !== 'revealed') throw new Error(first.view.phase)
  const { now } = first.view
  expect(now.answers.map((a) => a.path[1]!.x)).toEqual(SEATS.map((s) => mark(s)))
  const digest = await crypto.subtle.digest('SHA-256', sealBytes(t.room.roomId, now.id, now.wording, now.goals, now.salt))
  expect(Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')).toBe(now.sealHash)

  await t.coach.ask({ type: 'next', roundId: 'round-1' })
  expect((await t.players[0]!.now()).phase).toBe('waiting-for-coach')
  await t.coach.ask({ type: 'seal', roundId: 'round-2', wording: 'Seat 1 clears the low road with a drone.', goals: GOALS })
  for (const seat of SEATS) expect((await lock(t, seat, {}, 'round-2', 1)).refused).toBeNull()
  const second = await t.coach.ask({ type: 'reveal', roundId: 'round-2' })
  expect(second.view).toMatchObject({ phase: 'revealed', now: { kind: 'new-words' }, before: { id: 'round-1' }, control: null })

  const card = { who: 'Seat 1', withWhat: 'a drone', when: 'before we go', skipIf: 'you see it is gone' }
  expect((await t.coach.ask({ type: 'finish', roundId: 'round-2', ...card, leftOpen: false })).refused).toBe('leftOpen')
  expect((await t.coach.ask({ type: 'finish', roundId: 'round-2', ...card, leftOpen: true })).view).toMatchObject({ phase: 'finished', line: 'Still open: nobody has this job. We rarely saw it set from this spot: 1 of 20 rounds, May 10, 2030 to Jun 10, 2030. Skip this check unless you see it.' })
  expect((await t.screen.now()).phase).toBe('finished')
})

/** Plays one round for each sentence, with no arrows, and gives back what the coach saw at each reveal. */
async function sayInTurn(wordings: string[]) {
  const t = await sitDown()
  await t.coach.ask({ type: 'pick', habitId: HABIT.id })
  const seen: Extract<View, { phase: 'revealed' }>[] = []
  for (const [i, wording] of wordings.entries()) {
    const roundId = `round-${i + 1}`
    const coach = await Phone.join(t.room.roomId, { token: t.coach.token }) // a fresh page, so the speed limit is not what stops it
    await coach.ask({ type: 'seal', roundId, wording, goals: GOALS })
    await waitThirtySeconds(t)
    const { view } = await coach.ask({ type: 'reveal', roundId })
    if (view.phase !== 'revealed') throw new Error(view.phase)
    seen.push(view)
    await coach.ask({ type: 'next', roundId })
  }
  return seen
}
it('the words decide which rounds are repeats, and only the words', async () => {
  const kinds = async (wordings: string[]) => (await sayInTurn(wordings)).map((v) => v.now.kind)
  expect(await kinds(['Go-around, now!', 'go around now', 'Go-around later.'])).toEqual(['first', 'same-words', 'new-words'])
  expect(await kinds(['ここで待つ!', 'ここで待つ', 'ここで待て'])).toEqual(['first', 'same-words', 'new-words'])
})
it('a word too long for a player to send back is refused before anybody sees it', async () => {
  const t = await sitDown()
  await t.coach.ask({ type: 'pick', habitId: HABIT.id })
  const seal = (n: number) => t.coach.ask({ type: 'seal', roundId: 'round-1', wording: `Clear ${'go-'.repeat(60).slice(0, n)}x now`, goals: GOALS })
  expect(await seal(140)).toMatchObject({ refused: 'wording', view: { phase: 'writing' } })
  expect((await seal(139)).refused).toBeNull()
})
it('a player can tap any word the page offers, however their browser splits it', async () => {
  const t = await sitDown()
  await startRound(t, 'Go-around, now! ドローンで確認して')
  await lock(t, 1)
  const say = async (word: string) => {
    const phone = await Phone.join(t.room.roomId, { token: t.players[0]!.token }) // a fresh page, so the speed limit is not what stops it
    return (await phone.ask({ type: 'reason', roundId: 'round-1', reason: { word, basis: 'chose-it' } })).refused
  }
  // Firefox offers the whole of the third word. Chrome, Safari and the server cut it after the first letter.
  for (const word of ['go-around', 'now', 'ドローン', 'ローン', '確認']) expect([word, await say(word)]).toEqual([word, null])
  for (const word of ['go', 'go-around,', 'go-around now', 'later', 'ドロンー', '!', '待つ']) expect([word, await say(word)]).toEqual([word, 'word'])
})
it('new scenes that go live while a room is open change nothing in it', async () => {
  const read = async (deploy: boolean) => {
    const t = await sitDown()
    await t.coach.ask({ type: 'pick', habitId: LOW.id })
    await t.coach.ask({ type: 'seal', roundId: 'round-1', wording: WORDS, goals: GOALS })
    const swap = () => inside(t, (room) => {
      const { scenes, habits } = room.rounds as Rounds
      room.rounds = {
        scenes: scenes.map((s) => ({ ...s, entryAt: 2, spotLevel: 1, spot: s.spot.map((p) => ({ x: p.x + 20, y: p.y })) })),
        habits: habits.map((h) => ({ ...h, team: 'Somebody else' })),
      }
    })
    if (deploy) await swap()
    const me = LOW_ROUNDS[0]!.scene.players[0]!
    expect((await lock(t, 1, { path: [{ x: me.x, y: me.y }, { x: 32, y: 45 }, { x: 44, y: 36 }], leaveAt: 0 })).refused).toBeNull()
    await waitThirtySeconds(t)
    const { view } = await t.coach.ask(reveal)
    if (view.phase !== 'revealed') throw new Error(view.phase)
    const { sealHash: _h, salt: _s, sealedAt: _t, ...same } = view.now
    return same
  }
  const [open, usual] = await Promise.all([read(true), read(false)])
  expect(usual.reading).toMatchObject({ owner: 'one', seats: [1] })
  expect(open).toEqual(usual)
})

it('each round says when it ends, from its own scene, and a lock is held to that', async () => {
  const t = await sitDown()
  await startRound(t)
  const { roundEndsAt, spotLevel } = ROUNDS[0]!
  expect(await t.players[0]!.now()).toMatchObject({ round: { roundEndsAt, notes: { spotLevel } } })
  expect((await lock(t, 1, { leaveAt: roundEndsAt - 0.5 })).refused).toBeNull()
  expect((await lock(t, 2, { leaveAt: roundEndsAt + 0.5 })).refused).toBe('path')
})
it('a coach who reloads while rewording still has the old words', async () => {
  const t = await sitDown()
  await startRound(t)
  expect(await t.coach.now()).toMatchObject({ phase: 'coach-waiting' })
  await waitThirtySeconds(t)
  await t.coach.ask(reveal)
  await t.coach.ask({ type: 'next', roundId: 'round-1' })
  const reloaded = await Phone.join(t.room.roomId, { token: t.coach.token })
  expect(await reloaded.now()).toMatchObject({ phase: 'writing', roundId: 'round-2', before: { id: 'round-1', wording: WORDS } })
  expect(await t.players[0]!.now()).toEqual({ phase: 'waiting-for-coach' })
})

describe('comparing rounds', () => {
  it('a repeat is compared with the latest new words, not with round 1', async () => {
    const seen = await sayInTurn(['Go left.', 'go left', 'Go right.', 'Go right.'])
    expect(seen.map((v) => v.now.kind)).toEqual(['first', 'same-words', 'new-words', 'same-words'])
    expect(seen.map((v) => v.before?.id ?? null)).toEqual([null, 'round-1', 'round-1', 'round-3'])
    expect(seen.map((v) => v.control?.id ?? null)).toEqual([null, null, 'round-2', null])
  })
  it('the control has the same words as before, or there is none', async () => {
    const seen = await sayInTurn(['Go left.', 'Go left.', 'Go right.', 'Go back.'])
    expect(seen[3]).toMatchObject({ before: { id: 'round-3' }, control: null })
  })
  it('a repeat from before the words came back is not the control', async () => {
    const seen = await sayInTurn(['Go left.', 'Go left.', 'Go right.', 'Go left.', 'Go back.'])
    expect(seen[4]).toMatchObject({ before: { id: 'round-4' }, control: null })
  })
})

describe('an answer is kept', () => {
  it('sleeping_room_keeps_answers', async () => {
    const t = await sitDown()
    await startRound(t)
    for (const seat of [1, 2, 3] as const) await lock(t, seat)
    await evictDurableObject(t.stub)
    expect((await lock(t, 4)).refused).toBeNull() // the same sockets still work after the sleep
    expect(await t.coach.now()).toMatchObject({ lockedCount: 4 })
    await evictDurableObject(t.stub, { webSockets: 'close' })
    const back = await Phone.join(t.room.roomId, { token: t.players[2]!.token })
    expect(await back.now()).toMatchObject({ phase: 'drawing', mine: { seat: 3, path: arrow(3).path } })
    const state = await inside(t, (room) => room.saved.state)
    expect(state.now).toMatchObject({ wording: WORDS, goals: GOALS })
    expect(state.now.answers.map((a) => a.seat)).toEqual([1, 2, 3, 4])
  })
  it('the arrow is on disk before the player is told', async () => {
    const t = await sitDown()
    await startRound(t)
    const order = await inside(t, (room, ctx) => {
      const log: string[] = []
      const put = ctx.storage.kv.put.bind(ctx.storage.kv)
      ctx.storage.kv.put = (key: string, value: unknown) => { log.push('saved'); put(key, value) }
      const view = room.view as (...a: unknown[]) => unknown
      room.view = (...a: unknown[]) => { log.push('shown'); return view(...a) }
      const ws = ctx.getWebSockets().find((s) => (s.deserializeAttachment() as { role: unknown }).role === 1)!
      ;(room.webSocketMessage as (ws: WebSocket, raw: string) => void)(ws, JSON.stringify({ type: 'lock', roundId: 'round-1', draft: arrow(1) }))
      return log
    })
    expect(order.at(0)).toBe('saved')
    expect(order.lastIndexOf('saved')).toBeLessThan(order.indexOf('shown'))
  })
  it('reconnect_is_not_a_second_answer', async () => {
    const t = await sitDown()
    await startRound(t)
    await lock(t, 1)
    const again = await Phone.join(t.room.roomId, { token: t.players[0]!.token })
    const { view, refused } = await again.ask({ type: 'lock', roundId: 'round-1', draft: arrow(1, { leaveAt: 7 }) })
    expect(refused).toBeNull()
    expect(view).toMatchObject({ mine: { leaveAt: 1 } })
    expect(await t.coach.now()).toMatchObject({ lockedCount: 1 })
  })
})

describe('late messages', () => {
  it('late_arrow_is_refused', async () => {
    const t = await sitDown()
    await startRound(t)
    for (const seat of [1, 2, 3, 4] as const) await lock(t, seat)
    await waitThirtySeconds(t)
    await t.coach.ask(reveal)
    await t.coach.ask({ type: 'next', roundId: 'round-1' })
    await t.coach.ask({ type: 'seal', roundId: 'round-2', wording: 'New words now.', goals: GOALS })
    const late = await lock(t, 5)
    expect(late).toMatchObject({ refused: 'roundId', why: 'The words changed while you were drawing.' })
    expect(await t.coach.now()).toMatchObject({ round: { id: 'round-2' }, lockedCount: 0 })
  })
  it('a fifth answer that lands during the reveal is counted or refused, never half of each', async () => {
    const t = await sitDown()
    await startRound(t)
    for (const seat of [1, 2, 3, 4] as const) await lock(t, seat)
    await waitThirtySeconds(t)
    const [shown, fifth] = await Promise.all([t.coach.ask(reveal), lock(t, 5)])
    if (shown.view.phase !== 'revealed') throw new Error(shown.view.phase)
    const counted = shown.view.now.answers.some((a) => a.seat === 5)
    expect(fifth.refused).toBe(counted ? null : 'phase')
    expect(shown.view.now.seats[4]!.state).toBe(counted ? 'answered' : 'no-answer')
    const saved = await inside(t, (room) => room.saved.state)
    expect(saved.shown[0]!.answers).toEqual(saved.now.answers)
  })
  it('late_reason_is_refused', async () => {
    const t = await sitDown()
    await startRound(t)
    for (const seat of SEATS) await lock(t, seat)
    await t.coach.ask(reveal)
    const late = await t.players[0]!.ask({ type: 'reason', roundId: 'round-1', reason: { word: 'clear', basis: 'chose-it' } })
    expect(late.refused).toBe('phase')
    expect(late.view).toMatchObject({ now: { reasons: [] } })
  })
  it('a repeated alarm changes nothing, and tells only the coach', async () => {
    const t = await sitDown()
    await startRound(t)
    await lock(t, 1)
    await waitThirtySeconds(t)
    const before = await inside(t, (room) => JSON.stringify(room.saved))
    await t.players[1]!.sync()
    const heard = t.players[1]!.heard.length
    expect(await runDurableObjectAlarm(t.stub)).toBe(true)
    expect(await runDurableObjectAlarm(t.stub)).toBe(true)
    expect(await inside(t, (room) => JSON.stringify(room.saved))).toBe(before)
    expect(await t.players[1]!.sync()).toEqual([])
    expect(t.players[1]!.heard.length).toBe(heard + 1) // only the marker itself
  })
  it('sealing in the last seconds of a room does not keep it alive longer', async () => {
    const t = await sitDown()
    const expires = Date.now() + 5000
    await inside(t, (room) => { room.saved = { ...room.saved, expires } })
    await startRound(t)
    expect(await inside(t, (_, ctx) => ctx.storage.getAlarm())).toBe(expires)
  })
  it('a day later the room and its answers are gone', async () => {
    const t = await sitDown()
    await startRound(t)
    await inside(t, (room) => { room.saved = { ...room.saved, expires: Date.now() - 1 } })
    await runDurableObjectAlarm(t.stub)
    expect(await inside(t, async (_, ctx) => (await ctx.storage.list()).size)).toBe(0)
    expect(await knock(t.room.roomId)).toBe(4004)
  })
})

describe('the coach', () => {
  it('can reveal with an empty seat after 30 seconds, not before, and it says no answer', async () => {
    const t = await sitDown()
    await startRound(t)
    for (const seat of [1, 2, 3, 4] as const) await lock(t, seat)
    expect((await t.coach.ask(reveal)).refused).toBe('time')
    await waitThirtySeconds(t)
    const { view } = await t.coach.ask(reveal)
    expect(view).toMatchObject({ now: { seats: [{}, {}, {}, {}, { seat: 5, state: 'no-answer' }] } })
  })
  it('a player who holds has answered', async () => {
    const t = await sitDown()
    await startRound(t)
    const start = arrow(1).path.slice(0, 1)
    expect((await lock(t, 1, { path: start, leaveAt: 0 })).refused).toBe('path') // a dot is not a choice
    expect((await lock(t, 1, { path: start, leaveAt: 0, hold: true })).view).toMatchObject({ mine: { hold: true } })
  })
  it('player_cannot_act_as_coach', async () => {
    const t = await sitDown()
    const coachOnly: ClientMsg[] = [
      { type: 'pick', habitId: HABIT.id }, { type: 'seal', roundId: 'round-1', wording: 'x', goals: GOALS }, reveal,
      { type: 'next', roundId: 'round-1' }, { type: 'finish', roundId: 'round-1', who: 'a', withWhat: 'b', when: 'c', skipIf: 'd', leftOpen: true },
    ]
    const attack = async () => {
      const before = await inside(t, (room) => JSON.stringify(room.saved.state))
      for (const { token } of [t.players[2]!, t.screen]) {
        const phone = await Phone.join(t.room.roomId, { token }) // a fresh connection, so the speed limit is not what stops it
        for (const msg of coachOnly) expect((await phone.ask(msg)).refused, msg.type).toBe('role')
      }
      expect(await inside(t, (room) => JSON.stringify(room.saved.state))).toBe(before)
    }
    await attack()
    await startRound(t)
    for (const seat of SEATS) await lock(t, seat)
    await attack()
    t.players[2]!.raw(JSON.stringify({ type: 'lock', roundId: 'round-1', seat: 1, draft: arrow(1) }))
    await expect.poll(() => t.players[2]!.heard.at(-1)).toContain('"field":"seat"')
    expect((await t.coach.ask({ type: 'lock', roundId: 'round-1', draft: arrow(1) })).refused).toBe('role')
  })
})

describe('doors', () => {
  it('two_rooms_share_nothing', async () => {
    const [a, b] = await Promise.all([sitDown(), sitDown()])
    await startRound(a, 'Only room A knows this.')
    await lock(a, 1)
    expect((await b.coach.now()).phase).toBe('lobby')
    for (const p of [b.coach, b.screen, ...b.players]) await p.sync()
    expect([b.coach, b.screen, ...b.players].flatMap((p) => p.heard).join()).not.toContain('Only room A')
    for (const key of [{ token: a.room.coachToken }, { token: a.players[0]!.token }, { seatCode: a.room.seatCodes[1]! }, { seatCode: a.room.screenCode }]) {
      await expect(Phone.join(b.room.roomId, key)).rejects.toThrow('not welcome')
    }
  })
  it('a seat code works once, but survives a drop before the phone got its key', async () => {
    const room = await makeRoom()
    const code = { seatCode: room.seatCodes[0]! }
    const first = await Phone.join(room.roomId, code)
    await expect(Phone.join(room.roomId, code)).rejects.toThrow('taken')
    await evictDurableObject(env.ROOMS.getByName(room.roomId), { webSockets: 'close' })
    const second = await Phone.join(room.roomId, code)
    await expect(Phone.join(room.roomId, { token: first.token })).rejects.toThrow('not welcome')
    await second.ask({ type: 'lock', roundId: 'round-1', draft: arrow(1) }) // refused, but it shows the phone has its key
    await evictDurableObject(env.ROOMS.getByName(room.roomId), { webSockets: 'close' })
    await expect(Phone.join(room.roomId, code)).rejects.toThrow('taken')
    expect((await Phone.join(room.roomId, { token: second.token })).role).toBe(1)
  })
  it('a seat whose key was lost on the way opens again for the same code, and only once the line is silent', async () => {
    const t = await sitDown()
    const code = { seatCode: t.room.seatCodes[0]! }
    const age = (ms: number) => inside(t, (_room, ctx) => {
      for (const ws of ctx.getWebSockets()) if ((ws.deserializeAttachment() as { role: unknown }).role === 1) ws.serializeAttachment({ role: 1, since: Date.now() - ms })
    })
    await age(3000)
    await expect(Phone.join(t.room.roomId, code)).rejects.toThrow('taken')
    await age(4500)
    const back = await Phone.join(t.room.roomId, code)
    expect(back.role).toBe(1)
    await expect.poll(() => t.players[0]!.closed).toBe(4009)
    await expect(Phone.join(t.room.roomId, { token: t.players[0]!.token })).rejects.toThrow('not welcome')
    // Saying the key arrived brings no answer, and spends the code however quiet the phone is after it.
    back.send({ type: 'hello', token: back.token })
    expect(await back.sync()).toEqual([])
    await age(60_000)
    await expect(Phone.join(t.room.roomId, code)).rejects.toThrow('taken')
  })
  it('a_copied_code_cannot_take_a_seat: not from a player who is in, however long they are quiet', async () => {
    const t = await sitDown()
    const player = t.players[0]!
    player.send({ type: 'hello', token: player.token }) // what our page does the moment it is let in
    await player.sync()
    await inside(t, (_room, ctx) => {
      for (const ws of ctx.getWebSockets()) if ((ws.deserializeAttachment() as { role: unknown }).role === 1) ws.serializeAttachment({ role: 1, since: Date.now() - 60 * 60_000 })
    })
    await expect(Phone.join(t.room.roomId, { seatCode: t.room.seatCodes[0]! })).rejects.toThrow('taken')
    expect(player.closed).toBeNull()
    await startRound(t)
    expect((await lock(t, 1)).view).toMatchObject({ mine: { seat: 1 } })
  })
  it('a stranger, another site and junk get nothing', async () => {
    const room = await makeRoom()
    const stranger = await Phone.open(room.roomId)
    for (const text of ['{', '[]', '{"type":"reveal","roundId":"round-1"}', '{"type":"hello","token":"guess"}']) stranger.raw(text)
    await expect.poll(() => stranger.heard.length).toBe(4)
    expect(stranger.heard.every((h) => JSON.parse(h).type === 'refused')).toBe(true)
    expect((await web(`/api/rooms/${room.roomId}/socket`, { headers: { upgrade: 'websocket', origin: 'https://other.test' } })).status).toBe(403)
    expect(await knock('x'.repeat(22))).toBe(4004)
  })
  it('strangers who say nothing cannot keep players out, and one key cannot fill the room', async () => {
    const t = await sitDown()
    for (let i = 0; i < 40; i++) await Phone.open(t.room.roomId)
    const back = await Phone.join(t.room.roomId, { token: t.players[0]!.token })
    expect(back.role).toBe(1)
    for (let i = 0; i < 12; i++) await Phone.join(t.room.roomId, { token: t.players[1]!.token })
    expect((await Phone.join(t.room.roomId, { token: t.room.coachToken })).role).toBe('coach')
    expect(await inside(t, (_, ctx) => ctx.getWebSockets().filter((ws) => ws.readyState === 1).length)).toBeLessThan(30)
    expect((await t.coach.now()).phase).toBe('lobby') // the first coach page is still connected
  })
  it('one phone sends 200 messages and the others still finish', async () => {
    const t = await sitDown()
    await startRound(t)
    const start = Date.now()
    for (let i = 0; i < 200; i++) t.players[0]!.send({ type: 'reveal', roundId: 'round-1' })
    for (const seat of [2, 3, 4, 5] as const) expect((await lock(t, seat)).refused).toBeNull()
    await waitThirtySeconds(t)
    expect((await t.coach.ask(reveal)).view.phase).toBe('revealed')
    // The room lets 30 through at once and 5 more each second, so a slow computer rightly hears more.
    // Each one that gets through brings at most two replies, and the round itself sends a few views.
    const seconds = (Date.now() - start) / 1000
    expect(t.players[0]!.heard.length).toBeLessThan(2 * (30 + 5 * seconds) + 20)
  })
})
