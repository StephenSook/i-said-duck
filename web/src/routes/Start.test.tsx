import { renderToStaticMarkup } from 'react-dom/server' // eslint-disable-line no-restricted-imports -- read the filter row without a browser
import { expect, it, vi } from 'vitest'
import { madeUp } from '../content.ts'
import { nice } from '../habits/say.ts'
import { RoundFilters } from './Start.tsx'

it('shows only playable rounds and keeps the fixed values as text', () => {
  const playable = madeUp.habits.filter(h => madeUp.scenes.some(s => s.habitId === h.id))
  expect(playable.length).toBeGreaterThan(1)
  for (const habit of playable) {
    const html = renderToStaticMarkup(<RoundFilters habit={habit} waiting={false} onHabit={vi.fn()} />)
    expect(html.match(/<select /g)).toHaveLength(1)
    expect(html).toContain('>' + habit.team + '</option>')
    for (const field of ['map', 'side', 'ability'] as const) expect(html).toContain('>' + nice(habit[field]) + '</span>')
    for (const h of madeUp.habits) expect(html.includes(`value="${h.id}"`)).toBe(playable.includes(h))
  }
})
