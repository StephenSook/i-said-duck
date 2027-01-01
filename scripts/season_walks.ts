// Local stdin only. Use the same metre grid as routes.ts and the site's full reader before writing.
import { readFileSync } from 'node:fs'
import type { Place, Seat } from '@duck/contracts'
import { hitsWall, insideWall, inWorld, route } from '../web/src/map/route.ts'
import { brokenFiles, type Documents } from '../web/src/source/fields.ts'
import { limit, names } from '../web/src/source/read.ts'
import { ExampleError } from '../web/src/source/examples.ts'
import { clipStem } from '../web/src/source/clips.ts'
import { indexClips, Refusal } from './pack_season.ts'
import { practiceBalance } from './practice_balance.ts'
import { seasonOf } from '../web/src/source/season.ts'

function prepare({ clips, ...d }: Documents & { clips?: unknown }) {
  const bad = brokenFiles(d)
  if (bad.length) return 'Check the fields in ' + names[bad[0]!] + '.json.'
  const worlds = [d.world, ...d.maps.maps]
  for (const world of worlds) {
    if (world.walls.flat().some(p => !inWorld(p, world))) return 'A wall is outside the map.'
    for (const p of [...world.places.map(a => a.at), ...Object.values(world.starts!)]) {
      if (!inWorld(p, world)) return 'A place, doorway or start is outside the map.'
      if (world.walls.some(w => insideWall(p, w))) return 'Move the place, doorway or start out of the wall.'
    }
  }
  for (const { scene } of d.scenes) {
    const world = worlds.find(w => w.name === scene.map)
    if (!world) return 'A round names a missing map.'
    const walks: Place[] = []
    for (const place of world.places) {
      const routeFrom = {} as Record<Seat, Place['routeFrom'][Seat]>
      for (const { seat, x, y } of scene.players) {
        if (!seat) continue
        const start = { x, y }
        if (!inWorld(start, world)) return 'A seat is outside the map.'
        if (world.walls.some(w => insideWall(start, w))) return 'A wall covers a seat.'
        const path = hitsWall(start, place.at, world.walls) ? route(start, place.at, world) : [start, place.at]
        if (!path.length || path.some((p, i) => i && hitsWall(path[i - 1]!, p, world.walls))) {
          return 'A walk is blocked by a wall, so check the gaps at doorways.'
        }
        routeFrom[seat] = path
      }
      walks.push({ ...place, routeFrom })
    }
    d.places.places[scene.id] = walks
  }
  const season = seasonOf(d, true)
  if (d.scenes.length) {
    const { singlePlan } = practiceBalance(season.examples)
    if (singlePlan) return singlePlan
  }
  const files: Record<string, string> = {}
  if (clips !== undefined) {
    d.season.clipIndex = indexClips(clips, season)
    const text = JSON.stringify(clips) + '\n'
    if (Buffer.byteLength(text) > limit) return 'Reduce the size of season/clips.json.'
    files[clipStem + '.json'] = text
  }
  for (const key of Object.keys(names) as (keyof Documents)[]) {
    const text = JSON.stringify(d[key]) + '\n'
    if (Buffer.byteLength(text) > limit) return 'Reduce the size of ' + names[key] + '.json.'
    files[names[key] + '.json'] = text
  }
  return files
}

try {
  process.stdout.write(JSON.stringify(prepare(JSON.parse(readFileSync(0, 'utf8')) as Documents)))
} catch (error) {
  process.stdout.write(JSON.stringify(error instanceof ExampleError || error instanceof Refusal ? error.message : 'The season files disagree on counts, map points or pairs.'))
}
