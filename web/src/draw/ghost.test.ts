import { inSpot } from '@duck/reader'
import { expect, it } from 'vitest'
import { madeUp } from '../content.ts'
import { examples, practice } from '../local/courtyard.ts'
import { ourTurret } from '../us.ts'
import { hitsWall, inWorld } from '../map/route.ts'
import { ghostEnd, HAND_SCALE } from './ghost.ts'

for (const { scenes, world } of [...examples, practice(ourTurret)]) it(`every seat on ${world.name} gets a drag clear of the spot and walls`, () => {
  let seen = 0
  expect(scenes.length).toBeGreaterThan(0)
  for (const { scene, spot } of scenes) for (const p of scene.players.filter((x) => x.seat)) {
    const end = ghostEnd(p, spot, world, scene.players)!
    expect(end, `${scene.id} seat ${p.seat}`).not.toBeNull()
    expect(inWorld(end, world) && !hitsWall(p, end, world.walls)).toBe(true)
    const middle = { x: spot.reduce((s, q) => s + q.x, 0) / spot.length, y: spot.reduce((s, q) => s + q.y, 0) / spot.length }
    const angle = Math.abs(Math.atan2(end.y - p.y, end.x - p.x) - Math.atan2(middle.y - p.y, middle.x - p.x)) * (180 / Math.PI)
    expect(Math.min(angle, 360 - angle)).toBeGreaterThanOrEqual(59)
    for (let i = 0; i <= 100; i++) {
      expect(inSpot({ x: p.x + (end.x - p.x) * i / 100, y: p.y + (end.y - p.y) * i / 100 }, spot, 5)).toBe(false)
    }
    expect(Math.min(end.x, end.y, world.size.w - end.x, world.size.h - end.y), 'cut off by the edge').toBeGreaterThanOrEqual(3)
    expect(Math.min(...scene.players.filter((o) => o !== p).map((o) => Math.hypot(o.x - end.x, o.y - end.y))), 'on another player').toBeGreaterThan(4)
    // A 14px label on a 256px map, plus the dot's half stroke.
    const radius = 14 * 0.85 * world.size.w / 256 + 0.2
    const turn = end.angle * Math.PI / 180
    for (const other of scene.players) {
      const dx = (other.x - end.x) * Math.cos(turn) + (other.y - end.y) * Math.sin(turn)
      const dy = (other.y - end.y) * Math.cos(turn) - (other.x - end.x) * Math.sin(turn)
      expect(dx < -2.8 * HAND_SCALE - radius || dx > 4.5 * HAND_SCALE + radius || dy < -radius || dy > 8 * HAND_SCALE + radius, scene.id + ' seat ' + p.seat).toBe(true)
    }
    seen++
  }
  expect(seen).toBe(scenes.length * 5)
})

it('skips the picture if even the starting dot is too close to the spot', () => {
  const { scene, spot } = madeUp.scenes[0]!
  expect(ghostEnd(spot[0]!, spot, madeUp.world, scene.players)).toBeNull()
})
