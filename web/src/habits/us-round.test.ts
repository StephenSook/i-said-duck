import { expect, it } from 'vitest'
import type { Place, SceneRecord } from '@duck/contracts'
import { readFileSync } from 'node:fs'
import { hitsWall, inWorld, insideWall } from '../map/route.ts'
import { shipped } from './testing.ts'
import { ourHabits } from './own.ts'

it('two close attacking starts, with a known defender and every walk on the Courtyard floor', () => {
  const data = shipped()
  const h = ourHabits(data)[0]!
  const world = data.worlds[h.map]!
  const records: SceneRecord[] = JSON.parse(readFileSync('content/made-up/season/scenes.json', 'utf8'))
  const walks: Record<string, Place[]> = JSON.parse(readFileSync('content/made-up/season/places.json', 'utf8'))
  expect(records).toHaveLength(2)
  for (const [i, r] of records.entries()) {
    const other = records[1-i]!.scene
    expect(r).toMatchObject({ schema: 1, habitId: h.id, spot: h.spot, spotLevel: 0, similarId: other.id, approvedBy: 'us',
      scene: { madeUp: true, map: h.map, side: 'attack', freezeSecond: other.freezeSecond, floor: 'hand' } })
    expect(r.pickedBecause).toContain('AI agent')
    expect(r.entryAt).toBeGreaterThan(0)
    expect(r.roundEndsAt).toBeGreaterThan(r.entryAt)
    expect(r.scene.id).not.toBe(other.id)
    expect(r.scene.players.map(p => p.seat)).toEqual([1,2,3,4,5,null])
    const places = walks[r.scene.id]!
    expect(places.map(({ name, at, level }) => ({ name, at, level }))).toEqual(world.places)
    for (const [j,p] of r.scene.players.entries()) {
      expect(p.ours).toBe(!!p.seat)
      expect(p.ageSeconds).toBeLessThanOrEqual(2)
      expect(world.walls.some(w => insideWall(p,w))).toBe(false)
      const q = other.players[j]!
      expect(Math.hypot(q.x-p.x,q.y-p.y)).toBeGreaterThan(0)
      expect(Math.hypot(q.x-p.x,q.y-p.y)).toBeLessThanOrEqual(5)
      if (p.seat) for (const place of places) {
        const path = place.routeFrom[p.seat]
        expect(path[0]).toEqual({ x:p.x, y:p.y })
        expect(path.at(-1)).toEqual(place.at)
        path.forEach((at,k) => {
          expect(inWorld(at,world)).toBe(true)
          if (k) expect(hitsWall(path[k-1]!,at,world.walls)).toBe(false)
        })
      }
    }
  }
})
