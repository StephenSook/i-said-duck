import { readFileSync } from 'node:fs'
import { renderToStaticMarkup } from 'react-dom/server' // eslint-disable-line no-restricted-imports -- render the page without a browser
import { MemoryRouter } from 'react-router'
import { expect, test } from 'vitest'
import { OwnPage, Page } from './Page.tsx'
import { find, read } from './count.ts'
import { boxLine } from './say.ts'
import { habit as fakeHabit, shipped } from './testing.ts'

const data = shipped()
const render = (query: string, source = data) => renderToStaticMarkup(
  <MemoryRouter initialEntries={['/habits?' + query]}><Page data={source} /></MemoryRouter>,
)
const geese = 'habit=geese-pondside-alarm'
const eventSeason = (eventCount: number) => {
  const h = fakeHabit(Array.from({ length: 8 }, (): [number, number] => [1, 1]), [[1, 1], [1, 1], [1, 1]])
  const dates = ['2025-01-31', '2025-02-28', '2025-03-31', '2025-04-30', '2025-05-31', '2025-06-30', '2025-07-31', '2025-08-02']
  h.id = `events-${eventCount}`
  for (const b of h.boxes) {
    const match = Number(b.match.slice(1))
    if (b.part === 'early') {
      b.date = dates[match - 1]!
      b.event = `First event ${(match - 1) % eventCount + 1}`
      b.patch = '0.1'
    } else {
      b.date = `2025-09-0${match - 8}`
      b.event = `Later event ${match - 8}`
      b.patch = '0.2'
    }
  }
  const source = shipped()
  source.habits = [h]
  source.habitMadeUp[h.id] = true
  return { h, source }
}
const countWords = (query: string, source: ReturnType<typeof shipped>) =>
  render(query, source).split('class="hb-counts"')[1]!.split('class="hb-state"')[0]!

test('the first count under Us names its patches beside its dates', () => {
  const own = renderToStaticMarkup(<MemoryRouter initialEntries={['/habits?view=us&own=The+Geese&' + geese]}><OwnPage data={data} /></MemoryRouter>)
  const first = own.split('class="hb-who"')[1]!.split('</p>')[0]!
  expect(first).toContain('Jan 10 to Apr 10, 2030')
  expect(first).toContain('2 patches, 0.1 to 0.2')
})

test('each column names its part of the season when both counts are open', () => {
  expect(data.madeUp).toBe(true)
  const counts = render(geese + '&later=1').split('class="hb-counts"')[1]!.split('class="hb-state"')[0]!
  const [first, later] = counts.split('data-later')
  expect(first).toContain('>First<')
  expect(later).toContain('>Later<')
})

test('filters explain game terms and a zero count still names the rounds', () => {
  const page = render(geese + '&patch=0.1&when=after')
  expect(page).toContain('Before the start')
  expect(page).toContain('Patch (game version)')
  expect(page).toContain('Agent (character)')
  expect(page).toMatch(/class="hb-words".*Jan 10 to Feb 10, 2030, 2 matches\. Made-up Cup\. Patch 0\.1/)
})

test('each count names the events and distinct patches of its own rounds, including misses', () => {
  const sample = shipped()
  expect(sample.madeUp).toBe(true)
  const h = sample.habits.find(h => h.id === 'geese-pondside-alarm')!
  h.byEye = { watched: 1, confirmed: 1 }
  for (const b of h.boxes) {
    if (b.part === 'early') b.event = b.patch === '0.1' ? 'Winter Cup' : 'Spring Cup'
    else {
      b.event = b.hit ? 'Summer Cup' : 'Finals'
      b.patch = b.hit ? '0.9' : '0.10'
    }
  }
  h.boxes.reverse()
  const counts = (query: string) => render(geese + query, sample).split('class="hb-counts"')[1]!.split('class="hb-state"')[0]!
  expect(counts('')).not.toMatch(/Summer Cup|Finals|0\.10/)
  const [early, later] = counts('&later=1').split('data-later')
  expect(early).toMatch(/Jan 10 to Apr 10, 2030.*Winter Cup, Spring Cup.*2 patches, 0\.1 to 0\.2/)
  expect(early).not.toContain('Summer Cup')
  expect(later).toMatch(/May 10 to Jun 10, 2030.*Summer Cup.*2 patches, 0\.9 to 0\.10/)
  expect(later).toContain('Finals')
  const check = render(geese + '&later=1', sample).split('watched by eye.')[1]!.split('</li>')[0]
  expect(check).toMatch(/Jan 10 to Jun 10, 2030, 6 matches.*4 patches, 0\.1, 0\.2, 0\.9, 0\.10/)
  const caption = render(geese + '&later=1&table=1', sample).split('<caption>')[1]!.split('</caption>')[0]
  expect(caption).toContain('Jan 10 to Apr 10, 2030, 4 matches. Winter Cup, Spring Cup. 2 patches, 0.1 to 0.2.')
  expect(caption).toContain('May 10 to Jun 10, 2030, 2 matches.')
  expect(caption).toContain('Finals')
  const filtered = counts('&later=1&on=later&patch=0.1')
  expect(filtered).toMatch(/14 of 25.*Jan 10 to Feb 10, 2030.*Winter Cup.*Patch 0\.1/)
  expect(filtered).toContain('No later rounds fit these filters.')
  expect(filtered).not.toMatch(/Spring Cup|Summer Cup|Finals|patches|May 10/)
  expect(render(geese + '&later=1&on=later&patch=0.1', sample)).toContain('data-ring="14"')
})

test('three events use a short line, while two keep the old text', () => {
  const { h, source } = eventSeason(3)
  const early = countWords(`habit=${h.id}`, source)
  expect(early).toContain('Jan 31 to Aug 2, 2025, 8 matches. 3 events, 1 patch. Last seen Aug 2, 2025')
  expect(early.match(/<summary[^>]*>Events and patches<\/summary>/g)).toHaveLength(1)
  expect(early).toContain('summary class="min-h-12 cursor-pointer py-3 font-bold">Events and patches</summary>')
  const opened = countWords(`habit=${h.id}&later=1`, source)
  expect(opened).toContain('Sep 1 to Sep 3, 2025, 3 matches. 3 events, 1 patch. Last seen Sep 3, 2025')

  const two = eventSeason(2)
  const twoWords = countWords(`habit=${two.h.id}`, two.source)
  expect(twoWords).toContain(
    'Jan 31 to Aug 2, 2025, 8 matches. First event 1, First event 2. Patch 0.1. Last seen Aug 2, 2025',
  )
  expect(twoWords).not.toContain('Events and patches')
})

test('later event names wait until the later matches are open', () => {
  const { h, source } = eventSeason(3)
  const closed = countWords(`habit=${h.id}`, source)
  expect(closed).toContain('First matches: Jan 31 to Aug 2, 2025, 8 matches.')
  expect(closed).not.toContain('Later event 1')
  const opened = countWords(`habit=${h.id}&later=1`, source)
  expect(opened).toContain('Later matches: Sep 1 to Sep 3, 2025, 3 matches.')
  expect(opened).toContain('Later event 1, Later event 2, Later event 3')
})

test('a filter counts only the rounds it keeps in the short line and names', () => {
  const { h, source } = eventSeason(5)
  for (const b of h.boxes) if (b.part === 'early') b.patch = Number(b.match.slice(1)) <= 3 ? '0.1' : '0.2'
  const filtered = countWords(`habit=${h.id}&patch=0.1`, source)
  expect(filtered).toContain('data-early="3/3"')
  expect(filtered).toContain('Jan 31 to Mar 31, 2025, 3 matches. 3 events, 1 patch. Last seen Mar 31, 2025')
  expect(filtered).toContain('First matches: Jan 31 to Mar 31, 2025, 3 matches. First event 1, First event 2, First event 3.')
  expect(countWords(`habit=${h.id}`, source)).toContain('8 matches. 5 events, 2 patches. Last seen')
  expect(filtered).not.toContain('First event 4')
  expect(filtered).not.toContain('First event 5')
})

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
  expect(render(geese + '&patch=0.1')).toContain('This uses all first matches.')
  expect(render(geese + '&patch=0.1&later=1')).toContain('This uses all first and later matches.')
})

test('switching to the later map still identifies the first-match answer map', () => {
  const page = render(geese + '&later=1&on=later')
  expect(page).toMatch(/Pondside, later matches/)
  expect(page).toContain('All first matches: 30 of 50 rounds, Jan 10 to Apr 10, 2030, 4 matches.')
})

test('the guide describes both time choices and the combined map', () => {
  const guide = readFileSync('JUDGES.md', 'utf8')
  const page = render('team=Teapots&map=courtyard&side=defence&ability=Operator')
  expect(page.match(/class="hb-map"/g)).toHaveLength(1)
  expect(page).toMatch(/0 to 20 s<\/button>.*20 to 40 s<\/button>.*Both<\/button>/)
  expect(page).toContain('Moved in seconds 0 to 20')
  expect(page).toContain('Moved in seconds 20 to 40')
  expect(guide).toContain('early and later positions separately or together')
  expect(guide).toContain('A pickup looks like a buy.')
  expect(guide).toContain('What attackers used nearby')
  expect(readFileSync('AI_SHOWCASE.md', 'utf8')).toContain('What attackers used nearby')
  expect(guide).toContain('for how often we used the same spot.')
})

test('a team note is not said twice, stays when a filter leaves rounds out, and counts three events', () => {
  const { h, source } = eventSeason(3)
  const other = { ...h, id: 'other', ability: 'alarmbot', boxes: h.boxes.map(b => ({ ...b })) }
  source.habits = [h, other]
  source.habitMadeUp[other.id] = true
  source.ready = []
  source.oldNotes = [{ keptBy: 'Pans', habitId: h.id }]
  const note = (query: string) => render(query, source).split(`aria-label="For Pans about ${h.team}"`)[1]?.split('</section>')[0]
  expect(note(`habit=${h.id}&later=1`)).toBeUndefined()
  expect(note(`habit=${h.id}&patch=missing`)).toBeUndefined()
  expect(note(`habit=${h.id}&patch=missing&later=1`)).toContain('An old note on')
  expect(note(`habit=${h.id}&patch=0.1&later=1`)).toContain('An old note on')
  const beside = note(`habit=${other.id}&later=1`)
  expect(beside).toContain('8 matches. 3 events, 1 patch.')
  expect(beside).not.toContain('First event 1')
  expect(beside).toContain('Show it on the map')
})
