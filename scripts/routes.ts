// Writes content/made-up/places.json: the stored walk from every seat to every named place, for each round.
import { readFileSync, writeFileSync } from 'node:fs'
import type { Place, SceneRecord, Seat } from '@duck/contracts'
import { route, type World } from '../web/src/map/route.ts'

const read = <T>(name: string) => JSON.parse(readFileSync(`content/made-up/${name}.json`, 'utf8')) as T
const world = read<World>('world')
const out: Record<string, Place[]> = {}
for (const { scene } of read<SceneRecord[]>('scenes')) {
  out[scene.id] = world.places.map((place) => ({
    ...place,
    routeFrom: Object.fromEntries(scene.players.filter((p) => p.seat).map((p) => {
      const path = route({ x: p.x, y: p.y }, place.at, world)
      if (path.length < 2) throw new Error(`no walk from seat ${p.seat} to ${place.name} in ${scene.id}`)
      return [p.seat, path]
    })) as Record<Seat, Place['routeFrom'][Seat]>,
  }))
}
writeFileSync('content/made-up/places.json', JSON.stringify(out) + '\n')
console.log(`wrote walks for ${Object.keys(out).length} rounds`)
