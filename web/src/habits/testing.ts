// The shipped made-up files, read from disk for the tests.
import { readFileSync } from 'node:fs'
import { join, type Files } from './join.ts'
import recounts from './recounts.json' with { type: 'json' }

export { box, habit } from './fake.ts'

const read = (name: string) => JSON.parse(readFileSync(new URL(`../../../content/made-up/${name}.json`, import.meta.url), 'utf8'))
export const files = (): Files => ({
  pond: { madeUp: read('habits').madeUp, habits: read('habits').habits, world: read('world'), scenes: read('scenes') },
  season: read('season/habits'), answers: read('answers'), weapons: read('weapons'), tried: read('tried'), maps: read('maps'),
})
export const shipped = () => join(files(), recounts)

/** Nine made-up files, including the original one-map format. */
export function soloFiles(two: boolean) {
  const { pond, maps, ...rest } = files()
  const scenes = read('scenes') as import('../content.ts').PracticeRecord[]
  const places = read('places') as import('../content.ts').Content['places']
  if (two) {
    const roof = read('season/rooftops')
    scenes.push(...roof.scenes)
    Object.assign(places, roof.places)
  }
  const examples = [...pond.habits, ...rest.season.habits]
    .filter(h => scenes.some(r => r.habitId === h.id))
    .map(({ map, id, early, later, others }) => structuredClone({ map, habitId: id, early, later, others }))
  return { ...rest, world: pond.world, scenes, places: { madeUp: true, places }, habits: { madeUp: true, habits: pond.habits },
    maps: two ? { ...maps, examples } : maps }
}
