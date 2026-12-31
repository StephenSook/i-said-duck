// The shipped made-up files, read from disk for the tests.
import { readFileSync } from 'node:fs'
import type { Stand } from './depth.ts'
import { join, type Files } from './join.ts'
import recounts from './recounts.json' with { type: 'json' }

export { box, habit } from './fake.ts'

const read = (name: string) => JSON.parse(readFileSync(new URL(`../../../content/made-up/${name}.json`, import.meta.url), 'utf8'))
export const files = (): Files => ({
  pond: { madeUp: read('habits').madeUp, habits: read('habits').habits, world: read('world'), scenes: read('scenes') },
  season: read('season/habits'), answers: read('answers'), weapons: read('weapons'), tried: read('tried'), maps: read('maps'),
})
export function plantStand(tried: Files['tried']) {
  const row = tried.tried.find(t => t.team === 'Acorns' && t.map === 'courtyard' && t.side === 'attack' && t.ability === 'recon-bolt')!
  row.tested = true
  row.used.hits = 25
  const { team, map, side, ability, agent } = row
  const early = { ...row.used, hits: 24, rounds: 48, series: 4, to: '2031-03-04' }
  const stand: Stand = {
    team, map, side, ability, agent, early, at: { x: 47, y: 32 },
    later: { ...row.used, hits: 1, rounds: 12, series: 1, from: '2031-03-05' },
    others: { ...early, hits: 3 }, state: 'dead', moreThanChance: true, small: 'dead', large: 'dead', earlier: 'dead',
  }
  tried.depth!.stands = [stand]
  return stand
}

// A one-map upload includes only the recordings for the scenes it ships.
export function pondClips() {
  const film = read('season/clips') as import('../source/clips.ts').Clips
  const scenes = read('scenes') as import('../content.ts').PracticeRecord[]
  if (film.after) film.after = Object.fromEntries(Object.entries(film.after).filter(([id]) => scenes.some(r => r.scene.id === id)))
  return film
}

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
