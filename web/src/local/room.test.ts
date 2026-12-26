import type { ClientMsg, Draft, Goal, Role, Seat, View } from '@duck/contracts'
import { expect, it } from 'vitest'
import { apply, newRoom, viewFor, type Room } from './room.ts'
import { madeUp } from '../content.ts'

const goals: Goal[] = [{ who: 'one', how: 'clear-with-ability', grade: 'best' }]
const step = (room: Room, role: Role, msg: ClientMsg, now = 0) => {
  const next = apply(room, role, msg, now, 'hash')
  if ('refused' in next) throw new Error(next.refused.why)
  return next.room
}
const refusal = (room: Room, role: Role, msg: ClientMsg, now = 0) => {
  const next = apply(room, role, msg, now, 'hash')
  return 'refused' in next ? next.refused.field : null
}
const seal = (room: Room, wording = 'Somebody clear it.') => step(room, 'coach', { type: 'seal', roundId: room.now.id, wording, goals })
const draftFor = (room: Room, seat: Seat): Draft => {
  const me = room.now.record.scene.players.find((p) => p.seat === seat)!
  return { path: [{ x: me.x, y: me.y }, { x: me.x + 3, y: me.y }], leaveAt: seat, stamp: null, endLevel: 0 }
}
const lock = (room: Room, seat: Seat) => step(room, seat, { type: 'lock', roundId: room.now.id, draft: draftFor(room, seat) })
const allLocked = (room: Room) => ([1, 2, 3, 4, 5] as Seat[]).reduce(lock, room)

it('before the reveal, no screen gets another arrow, and only the coach gets goals and the count', () => {
  const room = lock(lock(seal(newRoom(madeUp)), 1), 2)
  const text = (role: Role) => JSON.stringify(viewFor(role, room))
  expect(text(1)).toContain('"leaveAt":1')
  expect(text(1)).not.toContain('"leaveAt":2')
  for (const role of [1, 3, 'screen'] as Role[]) {
    expect(text(role)).not.toContain('clear-with-ability')
    expect(text(role)).not.toContain('lockedCount')
    expect(text(role)).not.toContain('"later"')
  }
  expect(text('coach')).not.toContain('"leaveAt"')
  expect(text('coach')).not.toContain('"later":{')
  expect(viewFor('coach', room)).toMatchObject({ phase: 'coach-waiting', lockedCount: 2 })
})

it('no arrow is taken before the seal, and a second lock changes nothing', () => {
  const start = newRoom(madeUp)
  expect(refusal(start, 1, { type: 'lock', roundId: start.now.id, draft: draftFor(start, 1) })).toBe('phase')
  const once = lock(seal(start), 1)
  const twice = step(once, 1, { type: 'lock', roundId: once.now.id, draft: { ...draftFor(once, 1), leaveAt: 7 } })
  expect(twice.now.answers[0]!.leaveAt).toBe(1)
})

it('late_arrow_is_refused', () => {
  const first = allLocked(seal(newRoom(madeUp)))
  const old = first.now.id
  const second = step(step(first, 'coach', { type: 'reveal', roundId: old }), 'coach', { type: 'next', roundId: old })
  expect(refusal(seal(second), 1, { type: 'lock', roundId: old, draft: draftFor(second, 1) })).toBe('roundId')
})

it('player_cannot_act_as_coach', () => {
  const room = allLocked(seal(newRoom(madeUp)))
  const id = room.now.id
  for (const msg of [{ type: 'reveal', roundId: id }, { type: 'next', roundId: id }, { type: 'pick', habitId: 'x' }, { type: 'seal', roundId: id, wording: 'x', goals }] as ClientMsg[]) {
    expect(refusal(room, 3, msg)).toBe('role')
  }
  expect(refusal(room, 'coach', { type: 'lock', roundId: id, draft: draftFor(room, 1) })).toBe('role')
})

it('the reveal waits for five arrows or 30 seconds, and an empty seat says no answer', () => {
  const room = lock(seal(newRoom(madeUp)), 1)
  expect(refusal(room, 'coach', { type: 'reveal', roundId: room.now.id }, 29_000)).toBe('time')
  const view = viewFor(2, step(room, 'coach', { type: 'reveal', roundId: room.now.id }, 30_000)) as Extract<View, { phase: 'revealed' }>
  expect(view.now.seats.map((s) => s.state)).toEqual(['answered', 'no-answer', 'no-answer', 'no-answer', 'no-answer'])
  expect(view.now.goals).toEqual(goals)
})

it('a path that does not start at the player, or is not a real drawing, is refused', () => {
  const room = seal(newRoom(madeUp))
  const send = (draft: Draft) => refusal(room, 1, { type: 'lock', roundId: room.now.id, draft })
  expect(send({ ...draftFor(room, 1), path: [] })).toBe('path')
  expect(send({ ...draftFor(room, 1), path: [{ x: 40, y: 20 }, { x: 45, y: 20 }] })).toBe('path')
})

it('the second round is a different round, and the same words are marked as the same words', () => {
  const play = (words: string) => {
    const first = step(allLocked(seal(newRoom(madeUp))), 'coach', { type: 'reveal', roundId: 'round-1' })
    const second = seal(step(first, 'coach', { type: 'next', roundId: 'round-1' }), words)
    const view = viewFor('coach', step(allLocked(second), 'coach', { type: 'reveal', roundId: 'round-2' }))
    return view as Extract<View, { phase: 'revealed' }>
  }
  const changed = play('Seat 2 clears it, then we go.')
  expect(changed.now.scene.id).not.toBe(changed.before!.scene.id)
  expect(changed.now.kind).toBe('new-words')
  expect(play(' somebody clear it. ').now.kind).toBe('same-words')
})

it('a reason must be a word from the sentence, and is hidden until the reveal', () => {
  const room = lock(seal(newRoom(madeUp)), 1)
  const say = (word: string) => ({ type: 'reason', roundId: room.now.id, reason: { word, basis: 'chose-it' } }) as ClientMsg
  expect(refusal(room, 1, say('banana'))).toBe('word')
  expect(JSON.stringify(viewFor(2, step(room, 1, say('clear'))))).not.toContain('chose-it')
})

it('the final line needs a goal that was met, or a tick to leave it open', () => {
  const shown = step(allLocked(seal(newRoom(madeUp))), 'coach', { type: 'reveal', roundId: 'round-1' })
  const done = { type: 'finish', roundId: 'round-1', who: 'Seat 2', withWhat: 'a drone', when: 'before we go in', skipIf: 'you see it is gone', leftOpen: false } as const
  expect(refusal(shown, 'coach', done)).toBe('leftOpen')
  expect(viewFor('coach', step(shown, 'coach', { ...done, leftOpen: true }))).toMatchObject({ phase: 'finished' })
})
