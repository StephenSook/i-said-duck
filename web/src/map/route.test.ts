import { expect, it } from 'vitest'
import places from '../../../content/made-up/places.json'
import scenes from '../../../content/made-up/scenes.json'
import world from '../../../content/made-up/world.json'
import { hitsWall, inWorld, insideWall } from './route.ts'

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
  expect(walked).toBe(100)
})
