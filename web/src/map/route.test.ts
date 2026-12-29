import { expect, it } from 'vitest'
import places from '../../../content/made-up/places.json'
import scenes from '../../../content/made-up/scenes.json'
import world from '../../../content/made-up/world.json'
import { hitsWall, inWorld, insideWall, route } from './route.ts'

it('a line through a wall is caught, a line beside it is not', () => {
  const wall = [[{ x: 5, y: 0 }, { x: 7, y: 0 }, { x: 7, y: 10 }, { x: 5, y: 10 }]]
  expect(hitsWall({ x: 0, y: 5 }, { x: 10, y: 5 }, wall)).toBe(true)
  expect(hitsWall({ x: 0, y: 12 }, { x: 10, y: 12 }, wall)).toBe(false)
  expect(insideWall({ x: 6, y: 5 }, wall[0]!)).toBe(true)
})

it('every seat has a stored walk to every place in both rounds, and none goes through a wall', () => {
  let walked = 0
  for (const record of scenes) {
    const list = places[record.scene.id as keyof typeof places]
    expect(list.length).toBe(world.places.length)
    for (const place of list) for (const player of record.scene.players.filter((p) => p.seat)) {
      const path = place.routeFrom[String(player.seat) as '1']
      expect(path.length).toBeGreaterThan(1)
      expect(path[0]).toEqual({ x: player.x, y: player.y })
      path.forEach((p, i) => {
        expect(inWorld(p, world)).toBe(true)
        if (i) expect(hitsWall(path[i - 1]!, p, world.walls)).toBe(false)
      })
      walked++
    }
  }
  expect(walked).toBe(200)
})

it('works out the same walk again as the one that was stored', () => {
  let same = 0
  for (const record of scenes) for (const place of places[record.scene.id as keyof typeof places]) {
    for (const stored of Object.values(place.routeFrom)) {
      expect(route(stored[0]!, place.at, world)).toEqual(stored)
      same++
    }
  }
  expect(same).toBe(200)
})

it('finds no walk out of a closed box, and does not leave the map from its edge', () => {
  const box = [[4, 4, 5, 9], [8, 4, 9, 9], [4, 4, 9, 5], [4, 8, 9, 9]].map(([a, b, c, d]) =>
    [{ x: a!, y: b! }, { x: c!, y: b! }, { x: c!, y: d! }, { x: a!, y: d! }])
  const small = { madeUp: true, name: 'box', size: { w: 12.5, h: 12.5 }, walls: box, places: [] }
  expect(route({ x: 6.4, y: 6.4 }, { x: 1, y: 1 }, small)).toEqual([])
  const round = route({ x: 0, y: 6 }, { x: 11, y: 6 }, small)
  expect(round.length).toBeGreaterThan(2)
  round.forEach((p, i) => { if (i) expect(hitsWall(round[i - 1]!, p, box)).toBe(false) })
})
