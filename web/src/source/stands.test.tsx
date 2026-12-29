import { renderToStaticMarkup } from 'react-dom/server' // eslint-disable-line no-restricted-imports -- check the words without a browser
import { MemoryRouter } from 'react-router'
import { expect, test } from 'vitest'
import Both from '../habits/Both.tsx'
import { Page } from '../habits/Page.tsx'
import { plantStand, soloFiles } from '../habits/testing.ts'
import { seasonOf } from './season.ts'

const url = '/habits?team=Acorns&map=courtyard&side=attack&ability=recon-bolt'
function planted() {
  const docs = soloFiles(false)
  const stand = plantStand(docs.tried)
  return { docs, stand }
}

test('the saved season gives the number of cases even with no repeat', () => {
  const { data } = seasonOf(soloFiles(false))
  const markup = renderToStaticMarkup(<MemoryRouter initialEntries={[url]}><Page data={data} /></MemoryRouter>)
  expect(markup).toContain('No standing spot repeats often enough.')
  expect(markup).toContain(`We tried ${data.depth!.standTries!.attack} cases on attack across all teams.`)
  expect(markup).not.toContain('data-stand')
})

test('a standing spot has its own mark and no later count until opened', () => {
  const { docs, stand } = planted()
  stand.small = 'not a habit'
  const { data } = seasonOf(docs)
  const render = (suffix: string) => renderToStaticMarkup(<MemoryRouter initialEntries={[url + suffix]}><Page data={data} /></MemoryRouter>)
  const first = render('')
  expect(first).toContain('data-stand')
  expect(first).toContain('This is where they stand. We do not know where it lands.')
  expect(first).toContain('Stands here to use it')
  expect(first).toContain('3 of 48 rounds, Mar 1 to Mar 4, 2031')
  expect(first).toContain('data-early="24/48"')
  expect(first).not.toMatch(/data-ring|data-later|Practise this|Clear the box/)
  expect(first).not.toContain('The answer changes at 2 metres.')
  const later = render('&later=1')
  expect(later).toContain('data-later="1/12"')
  expect(later).toContain('The answer changes at 2 metres.')
})

test('both teams links to the standing spot instead of denying it', () => {
  const { data } = seasonOf(planted().docs)
  const markup = renderToStaticMarkup(<MemoryRouter initialEntries={[url + '&view=both&own=Teapots']}><Both data={data} /></MemoryRouter>)
  expect(markup).toContain('Show where they stand')
})

test('older files still work and a bad standing spot stops the load', () => {
  const { docs, stand } = planted()
  const depth = docs.tried.depth!
  depth.standTries!.attack = 1
  expect(() => seasonOf(docs)).toThrow()
  Reflect.deleteProperty(depth, 'stands')
  Reflect.deleteProperty(depth, 'standTries')
  expect(() => seasonOf(docs)).not.toThrow()
  Object.assign(depth, { standTries: { attack: 100, defence: 0 }, stands: [stand] })
  expect(() => seasonOf(docs)).not.toThrow()
  for (const change of [{ extra: true }, { ability: 'turret' }, { at: { x: 999, y: 0 } }, { agent: 'jett' },
    { early: { ...stand.early, hits: 1 } }, { others: { ...stand.others, hits: 14 } },
    { later: { ...stand.later, from: '', to: '' } }, { state: 'alive' }]) {
    Object.assign(depth, { stands: [{ ...stand, ...change }] })
    expect(() => seasonOf(docs)).toThrow()
  }
})
