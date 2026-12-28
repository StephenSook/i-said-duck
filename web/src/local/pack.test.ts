import type { Goal } from '@duck/contracts'
import { expect, it } from 'vitest'
import { madeUp } from '../content.ts'
import { packRoom, unpackRoom } from './pack.ts'
import { apply, newRoom, viewFor, type Room } from './room.ts'

const seal = { now: 1000, salt: 'salt', hash: 'hash' }
const goals: Goal[] = [{ who: 'one', how: 'clear-with-ability', grade: 'best' }]
const step = (room: Room, ...[role, msg]: [Parameters<typeof apply>[1], Parameters<typeof apply>[2]]) => {
  const next = apply(room, role, msg, seal)
  if ('refused' in next) throw new Error(next.refused.why)
  return next.room
}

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
