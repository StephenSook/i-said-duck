import wallCases from '../../../content/made-up/wall-cases.json'
import { throughWall } from '@duck/contracts/walls'
import { expect, it } from 'vitest'
import { madeUp } from '../content.ts'
import { apply, newRoom, recordOf, viewFor } from '../local/room.ts'
import { plansOf } from '../reveal/plans.ts'
import { curveOf } from './curve.ts'
import { follow } from './follow.ts'
import { hitsWall, route, type World } from './route.ts'

it('uses the marked wall cases on every made-up wall shape', () => {
  expect(wallCases.madeUp).toBe(true)
  for (const { world, cases } of wallCases.maps) {
    for (const row of cases) expect(throughWall(row.path, world), `${world.name}: ${row.name}`).toBe(row.throughWall)
  }
})

const through = wallCases.maps.map(({ world, cases }) => ({ world: world as World, path: cases.find(row => row.name === 'through')!.path }))
it.each(through)('bends or stops a straight draw through $world.name', ({ world, path }) => {
    const [from, to] = [path[0]!, path.at(-1)!]
    expect(hitsWall(from, to, world.walls)).toBe(true)

    for (const walk of [route(from, to, world), follow({ path: [from], strokes: [0] }, to, 0.01, world, 1).path]) {
      expect(walk.length).toBeGreaterThan(1)
      walk.forEach((point, i) => { if (i) expect(hitsWall(walk[i - 1]!, point, world.walls)).toBe(false) })
      const curve = curveOf(walk, world, [{ x: 17, y: 10 }, { x: 19, y: 10 }, { x: 19, y: 14 }, { x: 17, y: 14 }]).points
      curve.forEach((point, i) => { if (i) expect(hitsWall(curve[i - 1]!, point, world.walls)).toBe(false) })
    }
  })

it('refuses a crossing before a room can count it as a plan', () => {
  const first = newRoom(madeUp)
  const sealed = apply(first, 'coach', {
    type: 'seal', roundId: first.now.id, wording: 'Somebody clear the alarm box before we go in.',
    goals: [{ who: 'one', how: 'clear-with-ability', grade: 'best' }],
  }, { now: 1, hash: 'hash', salt: 'salt' })
  if ('refused' in sealed) throw new Error(sealed.refused.why)

  const scene = recordOf(sealed.room).scene
  const me = scene.players.find(player => player.seat === 1)!
  const path = [{ x: me.x, y: me.y }, { x: 40, y: 6 }]
  expect(hitsWall(path[0]!, path[1]!, madeUp.world.walls)).toBe(true)
  const locked = apply(sealed.room, 1, {
    type: 'lock', roundId: sealed.room.now.id,
    draft: { path, leaveAt: 0, stamp: null, endLevel: me.level },
  }, { now: 2 })
  expect(locked).toMatchObject({ refused: {
    field: 'path', why: 'That is behind a wall.', fix: 'Drag from your dot and go around it.',
  } })
  if (!('refused' in locked)) throw new Error('The path crossed a wall but was locked.')

  const revealed = apply(sealed.room, 'coach', { type: 'reveal', roundId: sealed.room.now.id }, { now: 30_001 })
  if ('refused' in revealed) throw new Error(revealed.refused.why)
  const view = viewFor('coach', revealed.room)
  if (view.phase !== 'revealed') throw new Error(view.phase)
  expect(view.now.answers).toEqual([])
  expect(view.now.reading.groups).toEqual([])
  expect(plansOf(view.now, madeUp.world)).toEqual([])
})