import { readFileSync } from 'node:fs'
import { renderToStaticMarkup } from 'react-dom/server' // eslint-disable-line no-restricted-imports -- render the page without a browser
import { MemoryRouter } from 'react-router'
import { expect, test } from 'vitest'
import { Page } from './Page.tsx'
import { find, read } from './count.ts'
import { boxLine } from './say.ts'
import { shipped } from './testing.ts'

const data = shipped()
const render = (query: string) => renderToStaticMarkup(
  <MemoryRouter initialEntries={['/habits?' + query]}><Page data={data} /></MemoryRouter>,
)
const geese = 'habit=geese-pondside-alarm'

test('the two maps explain their different counts after a patch filter', () => {
  const page = render(geese + '&patch=0.1')
  expect(page).toContain('data-early="14/25"')
  expect(page.match(/data-ring="\d+"/g)).toEqual(['data-ring="14"', 'data-ring="30"'])
  expect(page).toContain('All first matches: 30 of 50 rounds, Jan 10 to Apr 10, 2030, 4 matches.')
})

test('a No box names the actual time if it happened at another time', () => {
  const seen = find(read(new URLSearchParams(geese + '&when=buy'), data), data)
  if (seen.kind !== 'habit') throw new Error('Expected the Geese habit')
  const round = seen.boxes.find(b => b.part === 'early' && b.there && b.window === 's0to20')!
  expect(round.hit).toBe(false)
  expect(boxLine(round, seen.habit.map, data).more[0]).toBe('They did it here at another time, 0 to 20 seconds in.')
})

test.each(['Operator', 'Odin'])('%s totals explain why there is no round list', weapon => {
  const view = data.weapons.find(w => w.weapon === weapon)!
  expect(render(new URLSearchParams({ team: view.team, map: view.map, side: view.side, ability: weapon }).toString()))
    .toMatch(/The counts<\/h2>[\s\S]*Only totals are available for this weapon\./)
})

test('the judge guide describes the two kinds of evidence', () => {
  expect(readFileSync('JUDGES.md', 'utf8')).toContain(
    'Ability habits show their rounds, dates and matches. Operator and Odin show totals.',
  )
})

test('the certainty note names its scope when the patch count changes', () => {
  expect(render(geese + '&patch=0.1')).toContain('This uses all first and later matches.')
})

test('switching to the later map still identifies the first-match answer map', () => {
  const page = render(geese + '&later=1&on=later')
  expect(page).toMatch(/Pondside, later matches/)
  expect(page).toContain('All first matches: 30 of 50 rounds, Jan 10 to Apr 10, 2030, 4 matches.')
})
