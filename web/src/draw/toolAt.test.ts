import { expect, it } from 'vitest'
import { pointAlong, inSpot } from '@duck/reader'
import constants from '@duck/contracts/constants.json' with { type: 'json' }
import { madeUp } from '../content.ts'
import { route } from '../map/route.ts'
import { markedSpot, toolAt } from './toolAt.ts'
import table from './toolAt.cases.json' with { type: 'json' }

it('matches the paths shared with both phones', () => {
  expect(table.madeUp && table.cases.length > 0).toBe(true)
  for (const row of table.cases) expect(toolAt(row.path, table.spot), row.name).toBeCloseTo(row.at, 12)
})

// A ring 3 metres wide around 40, 20, like the spots of a real map.
const spot = Array.from({ length: 24 }, (_, i) => ({ x: 40 + 3 * Math.cos(i * Math.PI / 12), y: 20 + 3 * Math.sin(i * Math.PI / 12) }))
const walk = (...points: [number, number][]) => points.map(([x, y]) => ({ x, y }))

it('uses the tool where the path passes the spot when the site name is out of reach', () => {
  const past = walk([70, 20], [32.9, 20])
  expect(inSpot(past[1]!, spot, constants.abilityReach)).toBe(false)
  const at = toolAt(past, spot)
  expect(at).toBeCloseTo(30 / 37.1)
  expect(inSpot(pointAlong(past, at), spot, constants.abilityReach)).toBe(true)
})

it('keeps its place on the map when the path goes on, however long the path is', () => {
  for (const x of [30, 0, -60, -200]) expect(pointAlong(walk([70, 20], [x, 20]), toolAt(walk([70, 20], [x, 20]), spot)).x).toBeCloseTo(40)
})

it('keeps the end when the end is safely in reach, and when the path never comes near', () => {
  expect(toolAt(walk([70, 20], [36, 20]), spot)).toBe(1)
  expect(toolAt(walk([70, 20], [70, 60]), spot)).toBe(1)
  expect(toolAt([], spot)).toBe(1)
  expect(toolAt(walk([70, 20], [32, 20]), [])).toBe(1)
})

it('moves an end that is only just in reach, where a small wobble could change the reading', () => {
  expect(toolAt(walk([70, 20], [34.5, 20]), spot)).toBeLessThan(1)
})

it('finds the part in reach when the point nearest the middle is not, because a spot can have corners', () => {
  const square = walk([37, 17], [43, 17], [43, 23], [37, 23])
  const path = walk([70, 20], [46.2, 20], [70, 22], [70, 26], [45, 25], [70, 30])
  expect(inSpot({ x: 46.2, y: 20 }, square, constants.abilityReach)).toBe(false)
  const at = toolAt(path, square)
  expect(at).toBeLessThan(1)
  expect(inSpot(pointAlong(path, at), square, constants.abilityReach)).toBe(true)
  // The end in the corner is in reach, so our choice may not be worse.
  const ends = path.slice(0, 5)
  expect(inSpot(ends.at(-1)!, square, constants.abilityReach)).toBe(true)
  expect(inSpot(pointAlong(ends, toolAt(ends, square)), square, constants.abilityReach)).toBe(true)
})

const made = madeUp.scenes[0]!
const marked = (places: { at: { x: number; y: number }; level: number }[], notes = made) => markedSpot('Where they set up', notes, places)

it('offers the marked spot when no name is on it, and every seat can walk there', () => {
  const [extra] = marked(madeUp.world.places.filter(p => !inSpot(p.at, made.spot, 0)))
  expect(extra).toMatchObject({ name: 'Where they set up', level: made.spotLevel })
  expect(inSpot(extra!.at, made.spot, 0)).toBe(true)
  for (const { x, y } of made.scene.players.filter(p => p.seat)) expect(route({ x, y }, extra!.at, madeUp.world).at(-1)).toEqual(extra!.at)
})

it('offers nothing when a named place is on the spot already, or nothing is marked', () => {
  const { at } = marked([])[0]!
  expect(marked([{ at, level: made.spotLevel }])).toEqual([])
  expect(marked([{ at, level: made.spotLevel + 1 }])).toHaveLength(1)
  expect(marked([], { ...made, spot: [] })).toEqual([])
})
