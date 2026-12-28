import { renderToStaticMarkup } from 'react-dom/server' // eslint-disable-line no-restricted-imports -- test both pages without a browser
import { MemoryRouter } from 'react-router'
import { expect, test } from 'vitest'
import { OwnPage, Page } from './Page.tsx'
import { files, habit, shipped } from './testing.ts'
import { join } from './join.ts'
import { ourHabits } from './own.ts'
import { sure } from './say.ts'

const geese = 'habit=geese-pondside-alarm'
const render = (query: string, data = shipped()) => renderToStaticMarkup(
  <MemoryRouter initialEntries={['/habits?' + query]}>
    {query.includes('view=us') ? <OwnPage data={data} /> : <Page data={data} />}
  </MemoryRouter>,
)
const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')

test('the count explains the agent and the late cutoff, with exclusions split by period', () => {
  const first = render('habit=mugs-rooftops-defence-spycam')
  expect(text(first)).toContain('with Cypher lasting at least 55 seconds')
  expect(text(first)).toContain('4 ended too soon')
  expect(text(first)).not.toContain('1 ended too soon')
  expect(text(render('habit=mugs-rooftops-defence-spycam&later=1'))).toContain('1 ended too soon')
  expect(text(render(geese + '&patch=0.1'))).toContain('25 left out by filters')
})

test('a filtered last hit is independent of order, the last miss and the later matches', () => {
  const data = shipped()
  const h = habit([[8, 15], [7, 15], [0, 15]], [[0, 12]], { state: 'dead', id: 'old' })
  for (const b of h.boxes) if (b.match === 'M2') b.window = 'after'
  h.boxes.reverse()
  data.habits = [h]
  data.habitMadeUp.old = true
  const page = render('habit=old&when=buy&later=1', data)
  expect(text(page.split('data-early=')[1]!.split('data-later=')[0]!)).toContain('Last seen Mar 1, 2031')
  expect(text(page.split('data-later=')[1]!.split('class="hb-state"')[0]!)).toContain('Not seen in later matches')
  expect(text(render('habit=old', data))).toContain('Last seen Mar 2, 2031')
  expect(text(render('habit=old', data))).not.toContain('Not seen in later matches')
})

test('later information stays shut, including answer rows, notes, roster and later-only filters', () => {
  const data = shipped()
  const h = data.habits.find(h => h.id === 'geese-pondside-alarm')!
  for (const b of h.boxes) if (b.part === 'later') b.patch = '9.9'
  const first = render(geese, data)
  expect(first).not.toMatch(/Jun 10, 2030|14 of 42|Patch 9\.9|same five players|out of date|watched by eye/)
  const open = text(render(geese + '&later=1', data))
  expect(open).toMatch(/The Geese.*All first matches: 30 of 50 rounds, Jan 10 to Apr 10, 2030/)
  expect(open).toMatch(/All attacking teams.*14 of 42 rounds with Scout.*3 teams.*Jan 10 to Jun 10, 2030/)
  expect(open).toMatch(/14 of 42 rounds with Scout[^]*Last date unknown/)
  expect(open).toContain('One round can be in more than one row')
})

test('the detailed table starts at the latest round and leaves the source alone', () => {
  const data = shipped()
  const h = data.habits.find(h => h.id === 'geese-pondside-alarm')!
  const before = structuredClone(h.boxes)
  const table = render(geese + '&table=1&later=1', data)
  expect(text(table)).toContain('newest first')
  expect(text(table.split('<tbody>')[1]!.split('</tr>')[0]!)).toMatch(/Jun 10, 2030 Round 22 /)
  expect(h.boxes).toEqual(before)
})

test('a live habit beats a stronger old one, and the old one says when it last happened', () => {
  const old = habit([[15, 15], [15, 15]], [[0, 10]], { id: 'old', ability: 'alarmbot', state: 'dead', range: [0.8, 1] })
  const live = habit([[9, 15], [7, 15]], [[6, 10]])
  const data = { ...shipped(), habits: [old, live], habitMadeUp: { old: true, [live.id]: true } }
  expect(ourHabits(data)).toEqual([live, old])
  const page = text(render('view=us&habit=old', data))
  expect(page).toContain('Strongest early habit')
  expect(page).not.toContain('We rarely do now')
  expect(page).toMatch(/Strongest early habit.*Mar 1 to Mar 2, 2031.*Last seen Mar 2, 2031.*Not seen in later matches/)
  expect(page).toContain('Not seen in later matches')
  expect(page).not.toContain('Easiest to read')
  expect(text(render('view=us&own=The+Swans'))).toContain('Last seen May 10, 2030')
})

test('the range describes the past and carries its evidence', () => {
  expect(sure(habit([[15, 30]]), false)[0]).toMatch(/did this in 40% to 60% of rounds in the first matches.*15 of 30 rounds, Mar 1, 2031/)
})

test('a practice estimate is marked after opening the later matches', () => {
  const raw = files()
  const scene = { habitId: 'geese-pondside-alarm', pickedBecause: 'Entry time estimated.' }
  raw.pond.scenes = [scene]
  const data = join(raw)
  expect(text(render(geese, data))).not.toContain('Practice includes an estimated entry time')
  expect(text(render(geese + '&later=1', data))).toContain('Practice includes an estimated entry time')
})

test('two stopped habits cannot both be the strongest', () => {
  const first = habit([[15, 15], [15, 15]], [[0, 12]], { state: 'dead', range: [0.8, 1] })
  const next = habit([[8, 15], [9, 15]], [[0, 12]], { state: 'dead', id: 'next', ability: 'alarmbot' })
  const data = { ...shipped(), habits: [first, next], habitMadeUp: { [first.id]: true, next: true } }
  expect(text(render('view=us&habit=next', data))).not.toContain('Strongest early habit')
})

test('the pooled answer identifies the eligible teams separately from those who used it', () => {
  const answers = render('habit=teapots-courtyard-defence-turret&later=1').split('<ol class="m-0 grid')[1]!.split('</ol>')[0]!
  expect(text(answers)).toMatch(/All attacking teams.*\d+ teams counted.*Used by 2 teams.*Last seen.*Teams counted/)
})

test('a season without its own totals never borrows exclusions by habit id', () => {
  const data = { ...shipped(), recounts: undefined }
  const page = text(render('habit=mugs-rooftops-defence-spycam&later=1', data))
  expect(page).toContain('with Cypher')
  expect(page).toContain('Left-out totals unavailable')
  expect(page).not.toMatch(/4 ended too soon|55 seconds|Teams counted/)
})

test('an empty first period says nothing about whether a later filter matches', () => {
  const data = shipped()
  const h = data.habits.find(h => h.id === 'geese-pondside-alarm')!
  for (const b of h.boxes) if (b.part === 'later') b.patch = '9.9'
  const closed = render(geese + '&patch=9.9', data)
  for (const b of h.boxes) if (b.part === 'later') b.patch = '9.8'
  expect(render(geese + '&patch=9.9', data)).toBe(closed)
  expect(text(closed)).toContain('No first rounds fit these filters')
  expect(text(closed)).toContain('Open the later matches')
})

test('checking a saved note opens the later count before giving a verdict', () => {
  expect(render(geese)).toContain('Open later matches to check this note')
  expect(render(geese + '&later=1')).toContain('Check this note')
})
