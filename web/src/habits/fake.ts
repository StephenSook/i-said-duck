// Small made-up habits for the tests.
import type { Habit, RoundBox } from '@duck/contracts'

const day = (n: number) => new Date(Date.UTC(2031, 2, 1 + n)).toISOString().slice(0, 10)

export const box = (more: Partial<RoundBox> = {}): RoundBox => ({
  hit: true, part: 'early', match: 'M1', date: day(0), roundNumber: 1, stood: { x: 10, y: 10 }, event: 'Made-up Cup',
  patch: '0.1', opponent: 'Mugs', agent: 'killjoy', weapon: 'vandal', comp: ['cypher', 'killjoy'], window: 'buy', ...more,
})

/** `early` and `later` are [hits, rounds] for each match. */
export function habit(early: [number, number][], later: [number, number][] = [], more: Partial<Habit> = {}): Habit {
  const boxes = [...early, ...later].flatMap(([hits, rounds], m) => Array.from({ length: rounds }, (_, n) => box({
    hit: n < hits, part: m < early.length ? 'early' : 'later', match: `M${m + 1}`, date: day(m), roundNumber: n + 1,
    stood: n < hits ? { x: 10, y: 10 } : { x: 40, y: 40 },
  })))
  const sum = (list: [number, number][], from: number) => ({
    hits: list.reduce((s, p) => s + p[0], 0), rounds: list.reduce((s, p) => s + p[1], 0), series: list.length,
    from: list.length ? day(from) : '', to: list.length ? day(from + list.length - 1) : '',
  })
  return {
    id: 'teapots-courtyard-defence-turret', team: 'Teapots', map: 'courtyard', side: 'defence', agent: 'killjoy', ability: 'turret',
    patch: '0.1', early: sum(early, 0), later: sum(later, early.length), spot: [{ x: 7, y: 10 }, { x: 10, y: 13 }, { x: 13, y: 10 }, { x: 10, y: 7 }],
    spotLevel: 0, cells: [{ x: 10, y: 10, level: 0, count: sum(early, 0).hits }], others: { hits: 11, rounds: 240, series: 12, from: day(0), to: day(3) },
    range: [0.4, 0.6], boxes, timing: { buy: sum(early, 0).hits, s0to20: 0, s20to40: 0, after: 0 }, state: 'alive', thin: false, quality: '5hz',
    roster: 'same-five', byEye: { confirmed: 0, watched: 0 }, ...more,
  }
}

export function bothTeams() {
  const them = habit([[9, 20], [10, 20]], [[5, 10]])
  const us = habit([[7, 12], [5, 12], [6, 12]], [[6, 12]], {
    id: 'pans-attack', team: 'Pans', side: 'attack', ability: 'nanoswarm',
    spot: them.spot.map(p => ({ ...p, x: p.x + 6 })),
  })
  for (const b of us.boxes) if (b.hit) b.stood = { x: 16, y: 10 }
  return { madeUp: true, ownTeam: us.team, habits: [them, us] }
}
