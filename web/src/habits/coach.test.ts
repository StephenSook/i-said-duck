import { expect, test } from 'vitest'
import { matchNote, watchFirst } from './coach.ts'
import { box, shipped } from './testing.ts'

test('whole phrases match in any order and two teams stay unresolved', () => {
  const data = shipped()
  expect(matchNote('Bakery door! Lanterns COURTYARD attack Trapwire quackword', data, 'Pondside')).toEqual({
    picks: { place: 'Bakery door', team: 'Lanterns', map: 'courtyard', side: 'attack', ability: 'trapwire' },
    left: ['quackword'],
  })
  expect(matchNote('Geese or Swans? Alarm-box low corner attackers', data, 'Pondside')).toEqual({
    picks: { ability: 'Alarm box', place: 'Low corner' }, left: ['Geese', 'or', 'Swans', 'attackers'],
  })
})

test('pick the closest hit, a miss, another opponent and the newest remaining round once', () => {
  const rows = Array.from({ length: 8 }, (_, i) => ({
    ...box({ roundNumber: i + 1, opponent: i === 2 ? 'Teapots' : 'Mugs', stood: { x: i, y: 1 } }),
    there: i !== 1, hit: i !== 1,
  }))
  expect(watchFirst(rows, { x: 0, y: 1 }).map(r => r.box.roundNumber)).toEqual([1, 2, 3, 8])
  expect(watchFirst(rows.slice(0, 1), { x: 0, y: 1 })).toHaveLength(1)
})

test('the miss comes from the same match as the first pick when that match has one', () => {
  const at = (roundNumber: number, date: string, hit: boolean, x: number) =>
    ({ ...box({ roundNumber, date, match: date, opponent: 'Mugs', stood: { x, y: 1 } }), there: hit, hit })
  const old = [at(4, '2026-01-02', true, 0), at(6, '2026-01-02', false, 9)]
  const later = [at(9, '2026-01-20', false, 9), at(3, '2026-01-20', true, 5)]
  const two = (rows: typeof old) => watchFirst(rows, { x: 0, y: 1 }).slice(0, 2).map(r => [r.box.date, r.box.roundNumber, r.why])
  expect(two([...old, ...later])).toEqual([
    ['2026-01-02', 4, 'Closest to the centre'], ['2026-01-02', 6, 'Miss, same match'],
  ])
  expect(two([old[0]!, ...later])[1]).toEqual(['2026-01-20', 9, 'Miss'])
  // The same two teams, twice on one day.
  expect(two([old[0]!, { ...old[1]!, match: 'the second' }])[1]).toEqual(['2026-01-02', 6, 'Miss'])
})
