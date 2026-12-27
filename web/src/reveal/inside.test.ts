// The replay moves a dot along the curve. The reading looks at the path. At every moment both must say the same about the spot.
import constants from '@duck/contracts/constants.json'
import type { Answer, Point } from '@duck/contracts'
import { inSpot, pathLength, readArrows } from '@duck/reader'
import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { madeUp } from '../content.ts'
import { asDrawn, curveOf, pointOn } from '../map/curve.ts'
import { hitsWall, inWorld } from '../map/route.ts'
import { shareAt, stopsAt } from './replay.ts'

const { world } = madeUp
/** How near the edge of the spot a point is, in metres. */
const edge = (p: Point, spot: Point[]) => Math.min(...spot.map((a, i) => {
  const b = spot[(i + 1) % spot.length]!
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / ((b.x - a.x) ** 2 + (b.y - a.y) ** 2)))
  return Math.hypot(p.x - a.x - t * (b.x - a.x), p.y - a.y - t * (b.y - a.y))
}))

/** Every second at which the dot of the replay and the real path do not agree about the spot. A real point on the very edge is left out. */
function disagree(a: Answer, spot: Point[]) {
  const reached = readArrows([a], spot, [], 8).arrivals[0]!.at
  const [curve, raw] = [curveOf(a.path, world, spot), asDrawn(a.path)]
  const times = Array.from({ length: 401 }, (_, i) => a.leaveAt + ((stopsAt(a) - a.leaveAt) * i) / 400)
  if (reached !== null) times.push(reached - 1e-4, reached + 1e-4)
  return times.filter((t) => {
    const share = shareAt(a, reached, t)
    const real = pointOn(raw, share)
    return edge(real, spot) > 1e-5 && inSpot(real, spot) !== inSpot(pointOn(curve, share), spot)
  })
}
const answer = (path: Point[], strokeMs: number[], leaveAt = 0): Answer => ({ seat: 2, roundId: 'r', path, strokeMs, leaveAt, stamp: null, endLevel: 0 })

describe('the dot of the replay is in the spot exactly when the real path is', () => {
  describe.each(madeUp.scenes)('for a player who waits just outside the spot, $scene.id', ({ scene, spot }) => {
    let [seen, curved] = [0, 0]
    // One place at a time, so a busy machine cannot time one long test out.
    it.each(madeUp.places[scene.id]!)('on the way to $name', (place) => {
      for (const path of Object.values(place.routeFrom) as Point[][]) {
        if (path.length < 3) continue
        const reached = readArrows([answer(path, [])], spot, [], 8).arrivals[0]!.at
        if (reached === null || reached === 0) continue
        seen++
        if (curveOf(path, world, spot).points !== path) curved++
        // The finger stops 1% of the way before the edge, and stays there for most of the time.
        const stop = Math.max(0, (reached * constants.runSpeed) / pathLength(path) - 0.01)
        const raw = asDrawn(path)
        const after = raw.shares.findIndex((s) => s > stop)
        const waits = [...path.slice(0, after), pointOn(raw, stop), pointOn(raw, stop), ...path.slice(after)]
        const ms = waits.map((_, i) => (i <= after ? i * 100 : 9000 + i * 100))
        expect(disagree(answer(waits, ms, 3), spot), scene.id).toEqual([])
      }
    })
    it('saw enough ways, and some as curves', () => {
      expect(seen).toBeGreaterThan(2)
      expect(curved).toBeGreaterThan(0)
    })
  })
  // In parts, so a busy machine cannot time one long test out.
  it.each([0, 1, 2, 3, 4, 5])('for any drawing near the spot, with pauses, part %i', (part) => {
    const { spot } = madeUp.scenes[part % madeUp.scenes.length]!
    const [cx, cy] = [spot.reduce((s, p) => s + p.x, 0) / spot.length, spot.reduce((s, p) => s + p.y, 0) / spot.length]
    const step = fc.record({ turn: fc.double({ min: -1, max: 1, noNaN: true }), long: fc.double({ min: 0.6, max: 3, noNaN: true }), wait: fc.constantFrom(0, 16, 16, 40, 2500) })
    return fc.assert(fc.property(fc.double({ min: 0, max: 6.28, noNaN: true }), fc.double({ min: 0, max: 18, noNaN: true }), fc.double({ min: -0.5, max: 0.5, noNaN: true }), fc.constantFrom(0.25, 0.9), fc.integer({ min: 0, max: 9 }), fc.array(step, { minLength: 5, maxLength: 40 }), (from, away, aim, wild, leaveAt, steps) => {
      const path: Point[] = [{ x: cx + Math.cos(from) * away, y: cy + Math.sin(from) * away }]
      if (!inWorld(path[0]!, world) || hitsWall(path[0]!, path[0]!, world.walls)) return
      const ms = [0]
      let way = from + Math.PI + aim
      for (const { turn, long, wait } of steps) {
        way += turn * wild
        const last = path.at(-1)!
        const to = { x: last.x + Math.cos(way) * long, y: last.y + Math.sin(way) * long }
        if (inWorld(to, world) && !hitsWall(last, to, world.walls)) { path.push(to); ms.push(ms.at(-1)! + wait) }
      }
      if (path.length < 3) return
      expect(disagree(answer(path, ms, leaveAt), spot)).toEqual([])
    }), { numRuns: 80, seed: constants.seed + part })
  })
})
