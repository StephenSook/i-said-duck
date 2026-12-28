import { renderToStaticMarkup } from 'react-dom/server' // eslint-disable-line no-restricted-imports -- React's HTML writer
import { MemoryRouter } from 'react-router'
import { expect, it, vi } from 'vitest'
import { countPlans, resultTitle, summary } from '../reveal/say.ts'
import { after, before, world } from './example.ts'
import Story from './Story.tsx'

vi.mock('../ui/motion.ts', () => ({ useStill: () => true, useOnline: () => true }))
vi.mock('../ui/loops.ts', () => ({ usePaused: () => true, watchIdle: () => {} }))

it('changes only seat 2 and keeps the other four destinations', () => {
  expect(before.scene.madeUp && after.scene.madeUp).toBe(true)
  expect(after.scene.id).not.toBe(before.scene.id)
  expect(before.wording.replace('Somebody', 'Seat 2,')).toBe(after.wording)
  expect(after.wording).toBe('Seat 2, clear the alarm box with a drone before we go in.')
  expect(before.reading.groups).toHaveLength(5)
  expect(after.reading.groups).toHaveLength(5)
  expect(after.goals).toEqual([{ who: 'one', how: 'clear-with-ability', grade: 'best' }])
  expect(after.reading).toMatchObject({ sure: false, seats: [2, 3, 4, 5], usedAbility: [2], goalsMet: [true] })
  expect(after.reading.arrivals.filter(a => a.cleared).map(a => a.seat)).toEqual([2])
  expect(after.reading.arrivals.find(a => a.seat === 2)?.at).toBeLessThan(after.entryAt)
  expect(after.answers.map(a => a.stamp?.ability ?? null)).toEqual([null, 'Drone', null, null, null])
  const names = after.answers.map(a => {
    const end = a.path.at(-1)!
    return world.places.find(p => p.at.x === end.x && p.at.y === end.y)?.name
  })
  expect(names).toEqual(['Back yard', 'The corner', 'Low road', 'Garden', 'Middle gap'])
})

it('names the coach\'s choice without scoring a close call', () => {
  vi.stubGlobal('document', { hidden: false })
  vi.stubGlobal('matchMedia', () => ({ matches: false }))
  try {
    const html = renderToStaticMarkup(<MemoryRouter><Story /></MemoryRouter>)
    const pictures = html.split('<ul class="screens">')[1]!.split('</ul>')[0]!
    expect(pictures).toContain(summary(before))
    expect(pictures).toContain(summary(after))
    const text = pictures.replace(/<[^>]*>/g, '')
    expect(text).toContain(countPlans(after.reading))
    expect(resultTitle(after)).toBe('5 arrows, 5 plans.')
    expect(pictures).toContain('Seat 2 goes to the corner with a drone.')
    expect(text).toContain('The coach gave Seat 2 the job.')
    expect(pictures).toContain('Too close to call.')
    expect(pictures).toContain(after.wording)
    expect(text).toContain('The other four kept their routes.')
    expect(pictures.match(/data-arrow=/g)).toHaveLength(5)
  } finally {
    vi.unstubAllGlobals()
  }
})
