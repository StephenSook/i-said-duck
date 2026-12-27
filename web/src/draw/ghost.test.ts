import { inSpot } from '@duck/reader'
import { expect, it } from 'vitest'
import { madeUp } from '../content.ts'
import { hitsWall, inWorld } from '../map/route.ts'
import { ghostEnd } from './ghost.ts'

it('the ghost finger never points at the spot, never goes through a wall, and every seat gets one', () => {
  let seen = 0
  for (const { scene, spot } of madeUp.scenes) for (const p of scene.players.filter((x) => x.seat)) {
    const end = ghostEnd(p, spot, madeUp.world, scene.players)!
    expect(end, `${scene.id} seat ${p.seat}`).not.toBeNull()
    expect(inWorld(end, madeUp.world) && !hitsWall(p, end, madeUp.world.walls)).toBe(true)
    const middle = { x: spot.reduce((s, q) => s + q.x, 0) / spot.length, y: spot.reduce((s, q) => s + q.y, 0) / spot.length }
    const angle = Math.abs(Math.atan2(end.y - p.y, end.x - p.x) - Math.atan2(middle.y - p.y, middle.x - p.x)) * (180 / Math.PI)
    expect(Math.min(angle, 360 - angle)).toBeGreaterThanOrEqual(59)
    expect(inSpot(end, spot, 5)).toBe(false)
    expect(Math.min(end.x, end.y, madeUp.world.size.w - end.x, madeUp.world.size.h - end.y), 'cut off by the edge').toBeGreaterThanOrEqual(3)
    expect(Math.min(...scene.players.filter((o) => o !== p).map((o) => Math.hypot(o.x - end.x, o.y - end.y))), 'on another player').toBeGreaterThan(4)
    seen++
  }
  expect(seen).toBe(20)
})
