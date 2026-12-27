import constants from '@duck/contracts/constants.json'
import type { Point } from '@duck/contracts'
import { inSpot } from '@duck/reader'
import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { madeUp } from '../content.ts'
import { asDrawn, curveOf, honest, pointOn, upTo, type Drawn } from './curve.ts'
import { hitsWall, inWorld } from './route.ts'

const { world } = madeUp
const FINE = 1000
const walk = (d: Drawn) => Array.from({ length: FINE + 1 }, (_, i) => pointOn(d, i / FINE))

/** The same promises as `honest`, asked again in the plainest way and ten times as closely, so the check is not checking itself. */
function promises(path: Point[], spot: Point[]): string[] {
  const [curve, raw] = [walk(curveOf(path, world, spot)), walk(asDrawn(path))]
  const bad: string[] = []
  if (curve[0]!.x !== path[0]!.x || curve[0]!.y !== path[0]!.y) bad.push('starts somewhere else')
  if (curve[FINE]!.x !== path.at(-1)!.x || curve[FINE]!.y !== path.at(-1)!.y) bad.push('ends somewhere else')
  // A path may lie along the very edge of a wall. Drawn as it is, it can do nothing new, so only a curve is asked about walls.
  if (curveOf(path, world, spot).points !== path && curve.some((p, i) => i > 0 && hitsWall(curve[i - 1]!, p, world.walls))) bad.push('goes through a wall')
  if (curve.some((p) => !inWorld(p, world))) bad.push('leaves the map')
  if (curve.some((p, i) => Math.hypot(p.x - raw[i]!.x, p.y - raw[i]!.y) > constants.fingerWidth + 0.05)) bad.push('is more than a finger away')
  const into = (line: Point[]) => line.some((p) => inSpot(p, spot))
  if (into(curve) !== into(raw)) bad.push(into(raw) ? 'misses the spot' : 'enters the spot')
  // The dot of the replay is in the spot at the same moments. inside.test.ts asks this again on the clock, with pauses.
  if (curve.some((p, i) => inSpot(p, spot) !== inSpot(raw[i]!, spot) && [-1e-6, 1e-6].every((d) => inSpot(raw[i]!, spot, d) === inSpot(raw[i]!, spot)))) bad.push('is in the spot at other times')
  return bad
}

const routes = madeUp.scenes.flatMap(({ scene, spot }) => madeUp.places[scene.id]!.flatMap((place) => Object.values(place.routeFrom).map((path) => ({ name: `${scene.id} ${place.name}`, path: path as Point[], spot }))))
const bent = routes.filter((r) => r.path.length > 2)

describe('a curved arrow says the same as the path', () => {
  it('for every stored route', () => {
    expect(routes.length).toBeGreaterThan(50)
    expect(routes.flatMap((r) => promises(r.path, r.spot).map((bad) => `${r.name} ${bad}`))).toEqual([])
  })
  it('and most stored routes with a corner do become a curve', () => {
    const curved = bent.filter((r) => curveOf(r.path, world, r.spot).points !== r.path).length
    expect(bent.length).toBeGreaterThan(20)
    expect(curved / bent.length).toBeGreaterThan(0.8)
  })
  // In parts, so a busy machine cannot time one long test out.
  it.each([0, 1, 2, 3, 4])('for paths drawn by a shaky hand anywhere on the map, part %i', async (part) => {
    const { spot } = madeUp.scenes[0]!
    const step = fc.record({ turn: fc.double({ min: -1, max: 1, noNaN: true }), long: fc.double({ min: 0.6, max: 3, noNaN: true }) })
    await fc.assert(fc.property(fc.integer({ min: 2, max: 74 }), fc.integer({ min: 2, max: 50 }), fc.double({ min: 0, max: 6.28, noNaN: true }), fc.constantFrom(0.25, 0.9), fc.array(step, { minLength: 5, maxLength: 60 }), (x, y, first, wild, steps) => {
      const path: Point[] = [{ x, y }]
      if (hitsWall({ x, y }, { x, y }, world.walls)) return
      let way = first
      for (const { turn, long } of steps) {
        way += turn * wild
        const [from, to] = [path.at(-1)!, { x: path.at(-1)!.x + Math.cos(way) * long, y: path.at(-1)!.y + Math.sin(way) * long }]
        if (inWorld(to, world) && !hitsWall(from, to, world.walls)) path.push(to) // the pad skips the same points
      }
      if (path.length < 2) return
      expect(promises(path, spot)).toEqual([])
    }), { numRuns: 300, seed: constants.seed + part })
  })
  it.each([7, 11, 13, 17])('and a calm hand mostly gets a curve, with every promise kept, seed %i', (start) => {
    const { spot } = madeUp.scenes[0]!
    let seed = start
    const any = () => (seed = (seed * 16807) % 2147483647) / 2147483647
    let [paths, curved] = [0, 0]
    for (let n = 0; n < 250; n++) {
      const path: Point[] = [{ x: 2 + any() * 70, y: 2 + any() * 48 }]
      if (hitsWall(path[0]!, path[0]!, world.walls)) continue
      let [way, turn] = [any() * Math.PI * 2, 0]
      for (let i = 0; i < 40; i++) {
        way += turn = turn * 0.9 + (any() - 0.5) * 0.2
        const [from, to] = [path.at(-1)!, { x: path.at(-1)!.x + Math.cos(way), y: path.at(-1)!.y + Math.sin(way) }]
        if (inWorld(to, world) && !hitsWall(from, to, world.walls)) path.push(to)
      }
      paths++
      if (curveOf(path, world, spot).points !== path) curved++
      expect(promises(path, spot)).toEqual([])
    }
    expect(paths).toBeGreaterThan(125)
    expect(curved / paths).toBeGreaterThan(0.6)
  })
})

describe('when a curve cannot be honest', () => {
  const box = (x: number, y: number, w: number, h: number) => [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }]
  const empty = { ...world, walls: [] as Point[][] }
  const path = [{ x: 5, y: 5 }, { x: 20, y: 5 }, { x: 20, y: 20 }]
  it('draws the path itself in a corridor with no room to swing', () => {
    const tight = { ...world, walls: [box(0, 0, 40, 4.9), box(20.1, 4.9, 10, 30), box(0, 5.1, 19.9, 30)] }
    expect(curveOf(path, tight, box(50, 40, 4, 4)).points).toBe(path)
  })
  it('never swings into a spot that the path only passes', () => {
    const spot = box(20.3, 1, 4, 3.8)
    expect(path.some((p) => inSpot(p, spot))).toBe(false)
    expect(walk(curveOf(path, empty, spot)).some((p) => inSpot(p, spot))).toBe(false)
  })
  it('the check says no to a line that goes too far, through a wall, or past the spot', () => {
    const raw = asDrawn(path)
    const wide = asDrawn([path[0]!, { x: 24, y: 1 }, path[2]!])
    expect(honest(raw, raw, empty, box(50, 40, 4, 4))).toBe(true)
    expect(honest(wide, raw, empty, box(50, 40, 4, 4))).toBe(false)
    expect(honest(raw, raw, { ...world, walls: [box(10, 3, 2, 4)] }, box(50, 40, 4, 4))).toBe(false)
    const cut = asDrawn([path[0]!, { x: 19.2, y: 5 }, { x: 20, y: 5.8 }, path[2]!])
    expect(honest(cut, raw, empty, box(19.7, 4, 2, 1.2))).toBe(false)
  })
})

it('a half drawn arrow stops at the dot', () => {
  const d = asDrawn([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }])
  expect(pointOn(d, 0.75)).toEqual({ x: 10, y: 5 })
  expect(upTo(d, 0.75)).toEqual([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 5 }])
  expect(upTo(d, 1)).toBe(d.points)
})
