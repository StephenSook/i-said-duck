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
