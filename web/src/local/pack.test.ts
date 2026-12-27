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
