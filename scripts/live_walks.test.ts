// It lives here because the website may never load the room's rounds.
import type { SceneRecord } from '@duck/contracts'
import { expect, it } from 'vitest'
import { drawingFault } from '../server/src/rules.ts'
import { PLAYED } from '../server/src/rounds.ts'
import { placesFor, world } from '../web/src/ground.ts'
import { touchesWall } from '@duck/contracts/walls'
import { hitsWall } from '../web/src/map/route.ts'

const scenes: SceneRecord[] = PLAYED.scenes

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
it('every honest start of every live round works with the wall rule', () => {
  for (const record of scenes) for (const player of record.scene.players) if (player.seat) {
    const dot = { x: player.x, y: player.y }
    const who = `${record.scene.id}, seat ${player.seat}`
    expect(touchesWall(dot, dot, world.walls), who).toBe(false)
    const drawn = (path: { x: number; y: number }[], hold = false) => drawingFault({ path, leaveAt: 0, stamp: null, endLevel: player.level, ...(hold && { hold }) }, record, [player])
    expect(drawn([dot], true), who).toBeNull()
    for (const { at, routeFrom } of placesFor(record.scene)!) {
      // A long walk may take more than the round has. It must never be refused for a wall or for where it starts.
      expect(drawn(routeFrom[player.seat])?.why ?? 'fine', `${who} to ${at.x},${at.y}`).not.toMatch(/wall|your dot/)
    }
  }
})
it('a round on another map has no walks', () => {
  expect(placesFor({ ...scenes[0]!.scene, id: 'elsewhere', map: 'Another map' })).toBeNull()
})
