import { renderToStaticMarkup } from 'react-dom/server' // eslint-disable-line no-restricted-imports -- read the map without a browser
import { MemoryRouter } from 'react-router'
import { expect, test } from 'vitest'
import { Page } from '../habits/Page.tsx'
import { LandingChecks } from '../habits/LandingChecks.tsx'
import { soloFiles } from '../habits/testing.ts'
import { rate, span, when } from '../habits/say.ts'
import { brokenFiles } from './fields.ts'
import { seasonOf } from './season.ts'

const path = '/habits?habit=anchors-courtyard-defence-nanoswarm&landing=1'
test('the method shows every result, the limits and the dates', () => {
  const { data } = seasonOf(soloFiles(false))
  const html = renderToStaticMarkup(<LandingChecks data={data} />)
  expect(html.match(/scope="row"/g)).toHaveLength(11)
  expect(html).toContain('Too few throws')
  expect(html).toContain('nearest place somebody walked')
  expect(html).toContain('Smokes, traps and flashes')
  expect(html).toContain('Made-up throws')
  const t = data.landings!.tests.find(t => t.passed)!
  expect(html).toContain(`${t.held} of ${t.casts}`)
  expect(html).toContain(span(t))
  expect(renderToStaticMarkup(<LandingChecks data={{ madeUp: true }} />)).toBe('')
})

function page(url: string, files = soloFiles(false)) {
  return renderToStaticMarkup(<MemoryRouter initialEntries={[url]}><Page data={seasonOf(files).data} /></MemoryRouter>)
}

test('only a checked throw after the guess gets an estimate', () => {
  const docs = soloFiles(false)
  const tests = docs.season.landings!.tests
  expect(tests).toHaveLength(11)
  const t = tests.find(t => t.ability === 'nanoswarm')!
  expect(t.passed).toBe(true)
  const first = page(path)
  expect(first).not.toMatch(/data-landing|Where it lands/)
  const shown = page(path + '&later=1')
  expect(shown).toContain('Where it lands')
  expect(shown).toContain('data-landing')
  expect(shown).toMatch(/aria-label="[^"]*Near [^"]*of [^"]*our estimate\./)
  expect(shown).toContain('stroke-dasharray')
  expect(shown).toContain(`r="${t.ring}"`)
  expect(page(path + '&later=1&patch=0.1')).not.toMatch(/data-landing|Where it lands/)
  expect(page(path + '&later=1&on=later')).not.toMatch(/data-landing|Where it lands/)
  const [top, ...rest] = docs.season.landings!.looks.find(l => l.team === 'Anchors' && l.ability === 'nanoswarm' && l.side === 'defence' && l.part === 'early')!.places
  const line = shown.split('Throws probably came down near ')[1]!.split('</p>')[0]!
  expect(line).toContain(` in ${rate(top!.count)}`)
  for (const p of rest) expect(line).toContain(` in ${p.count.hits}`)
  expect(line).toContain(when(top!.count))
  expect(shown).toContain(`Our estimate. The ring held ${t.held} of ${t.casts} newer throws that hurt somebody, ${span(t)}.`)
  expect(shown).not.toContain('will land')
  expect(page('/habits?team=Lanterns&map=courtyard&side=attack&ability=shock-bolt&landing=1&later=1')).not.toMatch(/data-landing|Where it lands/)
  delete docs.season.landings
  expect(page(path + '&later=1', docs)).not.toMatch(/data-landing|Where it lands/)
})

test('reject private fields, failed tests, impossible counts and points outside the map', () => {
  const docs = soloFiles(false)
  const l = docs.season.landings!
  const look = l.looks[0]!
  const place = look.places[0]!
  const t = l.tests.find(t => t.ability === look.ability)!
  expect(brokenFiles(docs)).toEqual([])
  for (const change of [{ player: 'private' }, { at: { x: 2.5, y: 0 } }]) {
    look.places[0] = { ...place, ...change }
    expect(brokenFiles(docs)).toEqual(['season'])
    look.places[0] = place
  }
  for (const [target, change] of [[look, { team: 'Unknown' }], [look, { map: 'Missing' }],
    [place, { at: { x: 999, y: 1 } }], [place.count, { hits: 2 }], [place.count, { rounds: 999 }],
    [t, { passed: false, reason: 'aim' }], [t, { from: '' }], [t, { held: 0 }], [t, { ring: 16 }],
    [l.answers[0]!, { habitId: 'unknown' }], [l.answers[0]!, { throws: 2 }], [l.answers[0]!, { hits: 2 }], [l.answers[0]!, { hits: 99999 }]] as const) {
    const copy = { ...target }
    Object.assign(target, change)
    expect(() => seasonOf(docs)).toThrow()
    Object.assign(target, copy)
    expect(() => seasonOf(docs)).not.toThrow()
  }
})
