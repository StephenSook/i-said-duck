// It lives here because the website may never load the room's rounds.
import type { SceneRecord } from '@duck/contracts'
import { expect, it } from 'vitest'
import live from '../server/rounds/made-up.json' with { type: 'json' }
import { placesFor, world } from '../web/src/ground.ts'
import { hitsWall } from '../web/src/map/route.ts'

const { scenes } = live as unknown as { scenes: SceneRecord[] }

it('every live round has a walk from each seat to every place, for people who do not draw', () => {
  expect(scenes.length).toBeGreaterThan(1)
  for (const { scene } of scenes) {
    const places = placesFor(scene)!
    expect(places.map((p) => p.name)).toEqual(world.places.map((p) => p.name).toSorted((a, b) => a.localeCompare(b)))
    for (const player of scene.players) if (player.seat) for (const { at, routeFrom } of places) {
      const path = routeFrom[player.seat]
      expect(path[0]).toEqual({ x: player.x, y: player.y })
      expect(path.at(-1)).toEqual(at)
      expect(path.slice(1).some((p, i) => hitsWall(path[i]!, p, world.walls))).toBe(false)
    }
  }
})
it('a round on another map has no walks', () => {
  expect(placesFor({ ...scenes[0]!.scene, id: 'elsewhere', map: 'Another map' })).toBeNull()
})
