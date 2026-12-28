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
