import { renderToStaticMarkup } from 'react-dom/server' // eslint-disable-line no-restricted-imports -- React's HTML writer
import { MemoryRouter } from 'react-router'
import { expect, it, vi } from 'vitest'
import { countPlans, goalLine, spotLine, summary } from '../reveal/say.ts'
import { after, before, world } from './example.ts'
import Story from './Story.tsx'

vi.mock('../ui/motion.ts', () => ({ useStill: () => true, useOnline: () => true }))
vi.mock('../ui/loops.ts', () => ({ usePaused: () => true, watchIdle: () => {} }))

it('gives the job to seat 2 and sends the pairs to the marked places', () => {
  expect(before.scene.madeUp && after.scene.madeUp).toBe(true)
  expect(after.scene.id).not.toBe(before.scene.id)
  expect(after.reading.groups.length).toBeLessThan(before.reading.groups.length)
  expect(after.goals).toEqual([{ who: 'one', how: 'clear-with-ability', grade: 'best' }])
  expect(after.reading).toMatchObject({ sure: true, seats: [2], usedAbility: [2], goalsMet: [true] })
  expect(after.reading.arrivals.find(a => a.seat === 2)?.at).toBeLessThan(after.entryAt)
  expect(after.answers.map(a => a.stamp?.ability ?? null)).toEqual([null, 'Drone', null, null, null])
  const names = after.answers.map(a => {
    const end = a.path.at(-1)!
    return world.places.find(p => p.at.x === end.x && p.at.y === end.y)?.name
  })
  expect(names).toEqual(['Long gate', 'The corner', 'Home wall', 'Long gate', 'Home wall'])
})

it('shows a sure second result with fewer plans on the story page', () => {
  vi.stubGlobal('document', { hidden: false })
  vi.stubGlobal('matchMedia', () => ({ matches: false }))
  try {
    const html = renderToStaticMarkup(<MemoryRouter><Story /></MemoryRouter>)
    const pictures = html.split('<ul class="screens">')[1]!.split('</ul>')[0]!
    expect(pictures).toContain(summary(before))
    expect(pictures).toContain(summary(after))
    const text = pictures.replace(/<[^>]*>/g, '')
    expect(text).toContain(countPlans(after.reading))
    expect(text).toContain(spotLine(after))
    expect(pictures).toContain(after.wording)
    expect(pictures).toContain(goalLine(after))
    expect(pictures.match(/data-arrow=/g)).toHaveLength(5)
  } finally {
    vi.unstubAllGlobals()
  }
})
