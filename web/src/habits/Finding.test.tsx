import type { Habit } from '@duck/contracts'
import { renderToStaticMarkup } from 'react-dom/server' // eslint-disable-line no-restricted-imports -- React's test renderer
import { MemoryRouter } from 'react-router'
import { expect, test } from 'vitest'
import { Finding } from './Finding.tsx'
import { Page } from './Page.tsx'
import { firstNote, oldNotes } from './say.ts'
import { habitText } from './Sheet.tsx'
import { habit, shipped } from './testing.ts'

const old = (later: [number, number], more: Partial<Habit> = {}) => habit([[12, 20], [12, 20]], [later], { id: 'old', state: 'dead', ...more })
const words = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').replaceAll(' .', '.')
function season(h: Habit, madeUp = true) {
  const data = { ...shipped(), madeUp, oldNotes: [{ keptBy: 'Pans', habitId: h.id }], depth: undefined }
  // One team has one habit for a map, side and ability.
  data.habits = [...data.habits.filter(x => x.team !== h.team), h]
  data.habitMadeUp = { ...data.habitMadeUp, [h.id]: madeUp }
  return data
}
const card = (h: Habit) => {
  const data = season(h)
  return words(renderToStaticMarkup(<Finding note={oldNotes(data)[0]!} data={data}>Open</Finding>))
}
const map = (h: Habit, madeUp: boolean, query = '') => words(renderToStaticMarkup(
  <MemoryRouter initialEntries={['/habits' + query]}><Page data={season(h, madeUp)} /></MemoryRouter>).split('aria-label="The habit"')[1]!.split('</section>')[0]!)

test('the finding has both counts, the dates and where they went', () => {
  const say = card(old([1, 20]))
  expect(say).toMatch(/For Pans Made up An old note on Teapots would be out of date\./)
  expect(say).toMatch(/They set the turret from near .+ in 24 of 40 rounds, then in 1 of 20\. Later they set it more near .+, in 19 of 20 rounds\. Check there first\./)
  expect(say).toMatch(/Courtyard, defence\. Mar 1 to Mar 2, 2031, 2 matches\. Then Mar 3, 2031, 1 match\./)
})

test('it names no new spot when they did not go to one, or when the habit still holds', () => {
  const spread = old([1, 20])
  spread.boxes.filter(b => b.part === 'later' && !b.hit).forEach((b, i) => { b.stood = { x: 4 + 12 * (i % 5), y: 4 + 12 * Math.floor(i / 5) } })
  for (const h of [spread, old([1, 20], { state: 'unclear' }), old([12, 20], { state: 'alive' }), old([0, 4])]) {
    expect(card(h)).toContain('An old note on Teapots')
    expect(card(h)).not.toContain('Check there first')
  }
})

test('real matches open on the finding with both counts, and made-up ones open on practice', () => {
  const real = map(old([1, 20]), false)
  expect(real).toMatch(/For Pans.*Teapots set the turret.*24 of 40.*1 of 20.*Mostly gone\..*Later they set it more near/)
  for (const other of [map(old([1, 20]), true), map(old([1, 20]), false, '?team=Lanterns&map=courtyard&side=defence&ability=trapwire')]) {
    expect(other).not.toContain('For Pans')
    expect(other).not.toContain('Teapots set the turret')
  }
  expect(map(old([1, 20]), true)).toContain('Practise this')
})

test('a finding with a round to play stays closed, so the page gives nothing away', () => {
  const data = { ...season(old([1, 20]), false), ready: ['old'] }
  const html = words(renderToStaticMarkup(<MemoryRouter initialEntries={['/habits']}><Page data={data} /></MemoryRouter>).split('aria-label="The habit"')[1]!.split('</section>')[0]!)
  expect(html).toContain('Teapots set the turret')
  expect(html).not.toMatch(/1 of 20|Mostly gone/)
})

test('a season with many nearby uses shows the most common ones first and offers the rest', () => {
  const data = shipped()
  const h = data.habits.find(x => data.answers.some(a => a.habitId === x.id))!
  const one = data.answers.find(a => a.habitId === h.id)!
  data.answers = Array.from({ length: 30 }, (_, i) => ({ ...one, count: { ...one.count, hits: 1 + i, rounds: 100 } }))
  const html = renderToStaticMarkup(<MemoryRouter initialEntries={['/habits?habit=' + h.id]}><Page data={data} /></MemoryRouter>).split('id="hb-answers"')[1]!.split('</section>')[0]!
  expect(html.match(/class="hb-letter"/g)).toHaveLength(8)
  expect(html).toContain('Show all 30 rows')
  expect(html.indexOf('30 of 100')).toBeLessThan(html.indexOf('29 of 100'))
  expect(html).not.toContain('22 of 100')
})

test('the finding says how long its rounds take to watch, and only when that was measured', () => {
  const data = season(old([1, 20]))
  const say = (watch?: { early: number; later: number }) => {
    const depth = { checks: { old: { moreThanChance: true, small: 'dead', large: 'dead', earlier: 'dead', ...(watch && { watch }) } } }
    return words(renderToStaticMarkup(<Finding note={oldNotes(data)[0]!} data={{ ...data, depth }}>Open</Finding>))
  }
  expect(say({ early: 3600, later: 1500 })).toContain('Watching all 60 rounds takes 1 h 25 min.')
  expect(say()).not.toContain('Watching')
})

test('a note on a habit that can still be guessed is told nowhere, and the next note takes its place', () => {
  const data = season(old([1, 20]), false)
  const other = data.habits.find(h => h.state === 'dead' && h.id !== 'old')!
  data.oldNotes = [{ keptBy: 'Pans', habitId: 'old' }, { keptBy: 'Pans', habitId: other.id }]
  expect(firstNote({ ...data, ready: ['old'] })?.habit.id).toBe(other.id)
  const page = words(renderToStaticMarkup(<MemoryRouter initialEntries={['/habits?team=Geese&map=pondside&side=defence&ability=alarmbot']}><Page data={{ ...data, ready: ['old'] }} /></MemoryRouter>))
  expect(page).not.toContain('An old note on Teapots')
})

test('with dates off the finding still says what they did', () => {
  const data = season(old([1, 20]))
  data.permissions = { dates: false, opponents: true, singleRounds: true, roundPairs: false }
  const h = data.habits.find(x => x.id === 'old')!
  Object.assign(h, {
    early: { ...h.early, from: null, to: null },
    later: { ...h.later, from: null, to: null },
  })
  const html = words(renderToStaticMarkup(<Finding note={oldNotes(data)[0]!} data={data}>Open</Finding>))
  expect(html).toMatch(/They set the turret from near [^.]+\./)
  expect(html).not.toMatch(/Check there first|null/)
})

test('a copied habit keeps its later matches until they are open', () => {
  const data = season(old([1, 20]))
  const h = data.habits.find(x => x.id === 'old')!
  expect(habitText(h, data)).toMatch(/Later: 1 of 20[^]*Mostly gone/)
  expect(habitText(h, data, false)).not.toMatch(/Later|1 of 20|gone|Watch/)
})
