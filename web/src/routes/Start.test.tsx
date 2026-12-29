import { renderToStaticMarkup } from 'react-dom/server' // eslint-disable-line no-restricted-imports -- read the filter row without a browser
import { expect, it, vi } from 'vitest'
import { madeUp } from '../content.ts'
import { examples, practice } from '../local/courtyard.ts'
import { nice } from '../ui/words.ts'
import { ourTurret } from '../us.ts'
import { RoundFilters } from './Start.tsx'

it('offers every playable value on every floor, including the one defence side', () => {
  const maps = [...examples, practice(ourTurret)]
  const playable = maps.flatMap(c => c.habits.filter(h => c.scenes.some(s => s.habitId === h.id)))
  expect(playable.length).toBeGreaterThan(madeUp.habits.length)
  for (const habit of playable) {
    const html = renderToStaticMarkup(<RoundFilters habit={habit} waiting={false} onHabit={vi.fn()} />)
    expect(html.match(/<select /g)).toHaveLength(4)
    expect(html.match(/selected=""/g)).toHaveLength(4)
    for (const h of playable) {
      expect(html).toContain('>' + h.team + '</option>')
      for (const field of ['map', 'side', 'ability'] as const) expect(html).toContain('>' + nice(h[field]) + '</option>')
    }
    for (const [, id] of html.matchAll(/<option value="([^"]+)"/g)) expect(playable.some(h => h.id === id)).toBe(true)
  }
})

it('keeps the most other filters, even when the best match is in the middle', () => {
  const first = madeUp.habits[0]!
  const habits = [first, { ...first, id: 'far', side: 'attack' as const, team: 'Pans', map: 'Hill' },
    { ...first, id: 'near', side: 'attack' as const }, { ...first, id: 'last', side: 'attack' as const, ability: 'Turret' }]
  const content = { ...madeUp, habits, scenes: habits.map(h => ({ ...madeUp.scenes[0]!, habitId: h.id })) }
  const html = renderToStaticMarkup(<RoundFilters content={content} habit={first} waiting={false} onHabit={vi.fn()} />)
  expect(html).toContain('value="near">Attack</option>')
})
