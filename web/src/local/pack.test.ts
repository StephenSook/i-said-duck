import type { Goal } from '@duck/contracts'
import { expect, it } from 'vitest'
import { exampleFor, madeUp } from '../content.ts'
import { soloFiles } from '../habits/testing.ts'
import { seasonOf } from '../source/season.ts'
import { anotherHabit, practice } from './courtyard.ts'
import { packRoom, unpackRoom } from './pack.ts'
import { afterLock } from './recorded.ts'
import { apply, newRoom, viewFor, type Room } from './room.ts'
import { linkOf, readLink } from './useSteps.ts'

const seal = { now: 1000, salt: 'salt', hash: 'hash' }
const goals: Goal[] = [{ who: 'one', how: 'clear-with-ability', grade: 'best' }]
const step = (room: Room, ...[role, msg]: [Parameters<typeof apply>[1], Parameters<typeof apply>[2]]) => {
  const next = apply(room, role, msg, seal)
  if ('refused' in next) throw new Error(next.refused.why)
  return next.room
}

it('cycles by state across playable habits, even when the same teams switch states', () => {
  const { examples } = seasonOf(soloFiles(true))
  const first = examples[0]!.scenes[0]!.habitId
  const next = anotherHabit(first, examples)!
  expect(examples[0]!.habits.find(h => h.id === next)?.state).toBe('dead')
  const last = anotherHabit(next, examples)!
  expect(last).toBe(examples[1]!.scenes[0]!.habitId)
  expect(anotherHabit(last, examples)).toBe(first)
  examples[0]!.habits.find(h => h.id === next)!.state = 'unclear'
  examples[1]!.habits.find(h => h.id === last)!.state = 'dead'
  expect(anotherHabit(first, examples)).toBe(last)
  const one = examples[1]!
  expect(anotherHabit(last, [one])).toBeUndefined()
})

it('restores each solo step on both maps and shares the round without answers', () => {
  const { examples } = seasonOf(soloFiles(true))
  const reload = (r: Room) => unpackRoom(JSON.parse(JSON.stringify(packRoom(r))), exampleFor(examples, r.habitId))
  for (const content of examples) {
    let room = reload(newRoom(content, { revealAfter: 0 }))
    for (const { scene } of content.scenes.slice(0, 2)) {
      expect(room.now.sceneId).toBe(scene.id)
      expect(room.now.answers).toEqual([])
      const roundId = room.now.id
      const wording = room.shown.length ? 'Wait for the drone.' : 'Stay here.'
      room = reload(step(room, 'coach', { type: 'seal', roundId, wording, goals }))
      for (const { seat, x, y, level } of scene.players) {
        if (!seat) continue
        const draft = { path: [{ x, y }], leaveAt: 0, endLevel: level, stamp: null, hold: true as const }
        room = reload(afterLock(step(room, seat, { type: 'lock', roundId, draft })))
      }
      expect(room.phase).toBe('revealed')
      const link = readLink(linkOf({ room, side: '' }))!
      const shared = newRoom(practice(null, link.round), { sceneId: link.round })
      expect(shared.content.world.name).toBe(content.world.name)
      expect(shared.now).toMatchObject({ sceneId: scene.id, answers: [] })
      expect(link.words).toBe(wording)
      if (room.shown.length === 1) room = reload(step(room, 'coach', { type: 'next', roundId }))
    }
    room = reload(step(room, 'coach', { type: 'finish', roundId: room.now.id, who: '', when: '', withWhat: '', skipIf: '', leftOpen: true }))
    expect(room.phase).toBe('finished')
    expect(room.card?.early).toEqual(content.habits.find(h => h.id === room.habitId)!.early)
    expect(() => unpackRoom(packRoom(room), examples.find(c => c !== content)!)).toThrow()
  }
})

it('a saved room comes back the same for every screen, is small, and never holds a guess', () => {
  let room = newRoom(madeUp, { revealAfter: 0 })
  room = step(room, 'coach', { type: 'seal', roundId: room.now.id, wording: 'Seat 1 clears it.', goals })
  const me = madeUp.scenes.find((s) => s.scene.id === room.now.sceneId)!.scene.players.find((p) => p.seat === 1)!
  const other = madeUp.scenes.find((s) => s.scene.id === room.now.sceneId)!.scene.players.find((p) => p.seat === 2)!
  room = step(room, 1, { type: 'lock', roundId: room.now.id, draft: { path: [{ x: me.x, y: me.y }], leaveAt: 0, stamp: null, endLevel: me.level, hold: true } })
  room = step(room, 1, { type: 'reason', roundId: room.now.id, reason: { word: 'clears', basis: 'chose-it' } })
  room = step(room, 1, { type: 'guess', roundId: room.now.id, aboutSeat: 2, draft: { path: [{ x: other.x, y: other.y }], leaveAt: 17, stamp: null, endLevel: other.level, hold: true } })
  room = step(room, 'coach', { type: 'reveal', roundId: room.now.id })
  const text = JSON.stringify(packRoom(room))
  expect(text).not.toContain('"leaveAt":17')
  expect(text.length).toBeLessThan(JSON.stringify(room).length / 4)
  const back = unpackRoom(JSON.parse(text), madeUp)
  for (const role of ['coach', 'screen', 1, 2, 5] as const) expect(viewFor(role, back)).toEqual(viewFor(role, room))
})

it.each(['sure', 'guessing'] as const)('keeps %s private through a reload until reveal', feel => {
  let room = newRoom(madeUp, { revealAfter: 0 })
  const roundId = room.now.id
  room = step(room, 'coach', { type: 'seal', roundId, wording: 'Stay here.', goals })
  const { x, y, level } = madeUp.scenes[0]!.scene.players.find(p => p.seat === 1)!
  room = step(room, 1, { type: 'lock', roundId, draft: { path: [{ x, y }], leaveAt: 0, stamp: null, endLevel: level, hold: true } })
  const reason = { word: 'stay', basis: 'chose-it', feel } as const
  room = step(room, 1, { type: 'reason', roundId, reason })
  const saved = JSON.stringify(packRoom(room))
  const back = unpackRoom(JSON.parse(saved), madeUp)
  const waiting = step(back, 1, { type: 'skip-guess', roundId })
  const revealed = step(waiting, 'coach', { type: 'reveal', roundId })
  expect(viewFor('coach', waiting)).toMatchObject({ reasonCount: 1 })
  const count = { guessing: Number(feel === 'guessing'), sure: Number(feel === 'sure') }
  const old = structuredClone(packRoom(revealed))
  delete old.shown[0]!.feelCount
  old.now.reasons = old.shown[0]!.reasons = [{ seat: 1, reason }]
  for (const current of [revealed, unpackRoom(old, madeUp)]) {
    expect.soft(current.shown[0]?.feelCount).toEqual(count)
    expect.soft(JSON.stringify(packRoom(current)).includes('"feel":')).toBe(false)
  }
  for (const role of ['coach', 'screen', 1, 2, 3, 4, 5] as const) {
    const view = viewFor(role, revealed)
    expect(view).toMatchObject({ now: { feelCount: count } })
    expect(JSON.stringify(view)).not.toContain('"feel":')
    const hidden = /"feel"|\bsure\b|\bguessing\b/i
    if (role !== 1) expect(JSON.stringify(viewFor(role, room))).not.toMatch(hidden)
    expect(JSON.stringify(viewFor(role, waiting))).not.toMatch(hidden)
  }
  const damaged = JSON.parse(saved)
  damaged.now.reasons[0].reason.feel = 'maybe'
  expect(() => unpackRoom(damaged, madeUp)).toThrow()
})

it('does not resume a room from an incompatible save version', () => {
  const saved = packRoom(newRoom(madeUp))
  expect(() => unpackRoom({ ...saved, version: 0 }, madeUp)).toThrow()
})

it.each(['go-around', 'ignore'] as const)('reopens an old %s card with the answers intact', how => {
  let room = newRoom(madeUp)
  const roundId = room.now.id
  room = step(room, 'coach', { type: 'seal', roundId, wording: 'Stay.', goals: [{ who: 'any', grade: 'best', how }] })
  for (const { seat, x, y, level } of madeUp.scenes[0]!.scene.players) {
    if (seat) room = step(room, seat, { type: 'lock', roundId, draft: { path: [{ x, y }], leaveAt: 0, endLevel: level, stamp: null, hold: true } })
  }
  room = step(room, 'coach', { type: 'reveal', roundId })
  const { early, later, others } = room.shown[0]!.habit
  const card = { early, later, others, who: 'Seat 2', when: 'now', withWhat: 'a drone', leftOpen: false,
    skipIf: how === 'ignore' ? 'we are late' : 'their box is gone' }
  const back = unpackRoom(packRoom({ ...room, phase: 'finished', card }), madeUp)
  expect(back.shown).toEqual(room.shown)
  expect(back.phase).toBe('revealed')
  expect(back).toMatchObject({ card: null, redo: card })
  expect(apply(back, 'coach', { ...card, type: 'finish', roundId }, seal)).toHaveProperty('refused')
})
