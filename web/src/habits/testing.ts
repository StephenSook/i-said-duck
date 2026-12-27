// Small made-up habits for the tests, and the shipped made-up files read from disk.
import type { Habit, RoundBox } from '@duck/contracts'
import { readFileSync } from 'node:fs'
import { join, type Files } from './data.ts'

const DAYS = ['2031-03-01', '2031-03-02', '2031-03-03', '2031-03-04', '2031-03-05', '2031-03-06']

export const box = (more: Partial<RoundBox> = {}): RoundBox => ({
  hit: true, part: 'early', match: 'M1', date: DAYS[0]!, roundNumber: 1, stood: { x: 10, y: 10 }, event: 'Made-up Cup',
  patch: '0.1', opponent: 'Mugs', agent: 'killjoy', weapon: 'vandal', comp: ['cypher', 'killjoy'], window: 'buy', ...more,
})

/** `early` and `later` are [hits, rounds] for each match. */
export function habit(early: [number, number][], later: [number, number][] = [], more: Partial<Habit> = {}): Habit {
  const boxes = [...early, ...later].flatMap(([hits, rounds], m) => Array.from({ length: rounds }, (_, n) => box({
    hit: n < hits, part: m < early.length ? 'early' : 'later', match: `M${m + 1}`, date: DAYS[m] ?? null, roundNumber: n + 1,
    stood: n < hits ? { x: 10, y: 10 } : { x: 40, y: 40 },
  })))
  const sum = (list: [number, number][], from: number) => ({
    hits: list.reduce((s, p) => s + p[0], 0), rounds: list.reduce((s, p) => s + p[1], 0), series: list.length,
    from: DAYS[from] ?? '', to: DAYS[from + list.length - 1] ?? '',
  })
  return {
    id: 'teapots-courtyard-defence-turret', team: 'Teapots', map: 'courtyard', side: 'defence', agent: 'killjoy', ability: 'turret',
    patch: '0.1', early: sum(early, 0), later: sum(later, early.length), spot: [{ x: 7, y: 10 }, { x: 10, y: 13 }, { x: 13, y: 10 }, { x: 10, y: 7 }],
    spotLevel: 0, cells: [{ x: 10, y: 10, level: 0, count: sum(early, 0).hits }], others: { hits: 11, rounds: 240, series: 12, from: DAYS[0]!, to: DAYS[3]! },
    range: [0.4, 0.6], boxes, timing: { buy: sum(early, 0).hits, s0to20: 0, s20to40: 0, after: 0 }, state: 'alive', thin: false, quality: '5hz',
    roster: 'same-five', byEye: { confirmed: 0, watched: 0 }, ...more,
  }
}

const read = (name: string) => JSON.parse(readFileSync(new URL(`../../../content/made-up/${name}.json`, import.meta.url), 'utf8'))
export const files = (): Files => ({
  pond: { habits: read('habits').habits, world: read('world'), scenes: read('scenes') },
  season: read('season/habits'), answers: read('answers'), weapons: read('weapons'), tried: read('tried'), maps: read('maps'),
})
export const shipped = () => join(files())
