import { renderToStaticMarkup } from 'react-dom/server' // eslint-disable-line no-restricted-imports -- exercise the habit page without a browser
import { MemoryRouter } from 'react-router'
import { expect, test, vi } from 'vitest'
import { habitText } from './Sheet.tsx'
import { totalPeriod } from './say.ts'
import { Page } from './Page.tsx'
import { habit, shipped } from './testing.ts'

const render = (query: string, data = shipped()) => renderToStaticMarkup(
  <MemoryRouter initialEntries={['/habits?' + query]}><Page data={data} /></MemoryRouter>,
).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ')

test('only a clean change between whole matches names the last and first opponents', () => {
  const data = shipped()
  const query = 'habit=lanterns-courtyard-defence-trapwire'
  expect(render(query, data)).not.toContain('Last match with it')
  const page = render(query + '&later=1', data)
  expect(page).toContain('Last match with it: Mar 4, 2031, Mugs')
  expect(page).toContain('First match without it: Mar 5, 2031, Teapots')
  expect(render(query + '&later=1&patch=0.1', data)).not.toContain('Last match with it')
  for (const [hits, changes] of [[[5, 3, 0, 0], true], [[5, 0, 3, 0], false], [[5, 3, 0, 1], false]] as const) {
    const h = habit([[hits[0], 8], [hits[1], 8]], [[hits[2], 8], [hits[3], 8]], { state: 'unclear' })
    h.boxes.reverse()
    data.habits = [h]
    data.lastMatch = undefined
    expect(render('habit=' + h.id + '&later=1', data).includes('First match without it')).toBe(changes)
    for (const b of h.boxes) b.date = null
    expect(render('habit=' + h.id + '&later=1', data)).not.toContain('Last match with it')
  }
})

test('the newest miss follows the open rounds and the video question changes when the habit stops', () => {
  const data = shipped()
  const h = habit([[2, 3], [1, 4]], [[0, 6]], { state: 'dead' })
  data.habits = [h]
  data.lastMatch = undefined
  const query = 'habit=' + h.id
  const early = render(query, data)
  expect(early).toContain('Without it Mar 2, 2031, Mugs, Courtyard, Round 4')
  expect(early).not.toContain('Mar 3, 2031, Mugs, Courtyard')
  expect(early).toContain('Is the turret down')
  const later = render(query + '&later=1', data)
  expect(later).toContain('Without it Mar 3, 2031, Mugs, Courtyard, Round 6')
  expect(later).toContain('Where did Killjoy set the turret instead, if anywhere?')
})

test('other teams, weapon totals and answers give map context for their own dates', () => {
  const page = render('habit=lanterns-courtyard-defence-trapwire&later=1')
  // The same event and patches already stand beside the habit's own count, so they are not said twice.
  expect(page).toMatch(/Other teams: 18 of 240 rounds, Mar 1 to Mar 4, 2031, 12 matches\. With/)
  const other = shipped()
  const same = other.habits.find(h => h.id === 'lanterns-courtyard-defence-trapwire')!
  other.habits.push({ ...same, id: 'another', boxes: same.boxes.map(b => ({ ...b, event: 'Another cup' })) })
  expect(render('habit=lanterns-courtyard-defence-trapwire&later=1', other)).toMatch(/12 matches\. On this map: [^.]*Another cup/)
  // Rows that share their dates say them once. The events wait behind a press, so a real season does not bury the counts.
  expect(page.match(/Mar 1 to Mar 5, 2031, 8 matches\./g)).toHaveLength(1)
  expect(page).toMatch(/Events on this map Made-up Cup\. 2 patches/)
  const gun = render('team=The+Geese&map=Pondside&side=defence&ability=Operator')
  expect(gun).toMatch(/28 of 70 rounds Jan 10 to Jun 10, 2030, 6 matches\. [^.]*Made-up Cup\. 2 patches/)
})

test('when the season supplies an answer to an attack habit it names the defending side', () => {
  const data = shipped()
  const h = data.habits[0]!
  h.side = 'attack'
  const page = render('habit=' + h.id, data)
  expect(page).toContain('What defenders used nearby')
  expect(page).toContain('All defending teams')
})

test('one opponent and map, three live habits by lower bound, then only the gone ones', () => {
  const data = shipped()
  data.lastMatch = undefined
  data.habits = ['turret', 'trapwire', 'spycam', 'alarmbot', 'shear', 'trademark'].map((ability, i) =>
    habit([[9, 15], [8, 15]], [[i === 4 ? 0 : 6, 12]], { id: ability, ability, range: [i / 10, 0.9],
      state: i === 4 ? 'dead' : i === 5 ? 'unclear' : 'alive' }))
  data.habits.push({ ...data.habits[3]!, id: 'other', team: 'Other', range: [0.8, 1] },
    { ...data.habits[3]!, id: 'away', map: 'rooftops', range: [0.7, 1] })
  data.habitMadeUp = Object.fromEntries(data.habits.map(h => [h.id, true]))
  const sheet = render('habit=turret&sheet=1', data).split('Back to map').at(-1)!
  expect(sheet.match(/Who checks it:/g)).toHaveLength(3)
  expect(sheet).toContain('Only what they do at least twice as often as other teams.')
  expect(sheet).toMatch(/alarmbot.*spycam.*trapwire.*Stop planning for these.*shear/)
  expect(sheet).not.toMatch(/turret|trademark|Other set|Rooftops/)
  const fewer = render('habit=turret&sheet=1&keep=alarmbot&keep=trapwire', data).split('Back to map').at(-1)!
  expect(fewer.match(/Who checks it:/g)).toHaveLength(2)
  expect(fewer).not.toMatch(/turret|Stop planning/)
  expect(fewer).toMatch(/alarmbot.*trapwire.*Left out.*spycam.*Put back.*shear.*Put back/)
  const blank = render('habit=turret&sheet=1&keep=', data).split('Back to map').at(-1)!
  expect(blank.match(/Put back/g)).toHaveLength(4)
  expect(blank).not.toMatch(/Who checks it|Stop planning|Leave out/)
  const none = render('team=Other&map=rooftops&sheet=1', data).split('Back to map').at(-1)!
  expect(none).toContain('No habits to list')
  expect(none).not.toContain('twice as often')
})

test('the sheet uses the first spot rule and the newest card saved for this habit', () => {
  const data = shipped()
  const id = 'geese-pondside-alarm'
  const h = data.habits.find(h => h.id === id)!
  const sheet = () => render('habit=' + id + '&sheet=1', data).split('Back to map').at(-1)!
  expect(sheet()).toContain('If not here: near Back yard, 7 of 50 rounds, Jan 10 to Apr 10, 2030.')
  expect(sheet()).not.toContain('Our words:')
  const card = { madeUp: true, habit: id, title: '', count: '' }
  vi.stubGlobal('localStorage', { getItem: () => JSON.stringify([
    { ...card, id: 'new', saved: '2031-04-02', line: 'Watch the gate.' },
    { ...card, id: 'old', saved: '2031-04-01', line: 'Old words.' },
    { ...card, id: 'other', saved: '2031-04-03', habit: 'other', line: 'Other words.' },
  ]) })
  try {
    expect(sheet()).toContain('Our words: Watch the gate. (2 cards saved)')
    expect(sheet()).not.toMatch(/Old words|Other words/)
    expect(render('habit=' + id, data)).not.toContain('Watch the gate.')
  } finally { vi.unstubAllGlobals() }
  h.early.series = 1
  expect(sheet()).not.toContain('If not here:')
  h.early.series = 4
  data.permissions = { dates: true, singleRounds: false, opponents: true, roundPairs: false }
  expect(sheet()).toContain('If not here:')
  data.depth!.next![id]!.early!.hits = 1
  expect(sheet()).not.toContain('If not here:')
  data.depth!.next![id]!.early!.hits = 7
  data.permissions = { dates: false, singleRounds: true, opponents: true, roundPairs: false }
  expect(sheet()).not.toContain('If not here:')
})

test('copy has the two counts, comparison and three findable rounds in plain text', () => {
  const data = shipped()
  expect(data.madeUp).toBe(true)
  const h = data.habits.find(h => h.id === 'geese-pondside-alarm')!
  const chat = habitText(h, data)
  expect(chat).toContain('The Geese set the alarm box from near the corner.')
  expect(chat).toContain('Made-up season')
  expect(chat).toContain('30 of 50 rounds, Jan 10 to Apr 10, 2030, 4 matches. Made-up Cup. 2 patches, 0.1 to 0.2')
  expect(chat).toContain('12 of 20 rounds, May 10 to Jun 10, 2030, 2 matches. Made-up Cup. Patch 0.2')
  expect(chat).toContain('Other teams: 20 of 400 rounds, Jan 10 to May 4, 2030, 40 matches')
  expect(chat.match(/Round \d+/g)).toHaveLength(3)
  expect(chat).not.toMatch(/<|>|they will|expect|counter|scouting tool/i)
  for (const b of h.boxes) b.opponent = null
  expect(habitText(h, data)).not.toMatch(/Watch:|Round \d+|null/)
})

test('a total with its own event and patch takes priority over map context', () => {
  const data = shipped()
  const h = data.habits[0]!
  const count = { ...h.others, event: 'Made-up Finals', patch: '0.8' }
  expect(totalPeriod(count, h.map, data)).toBe('Jan 10 to May 4, 2030, 40 matches. Made-up Finals. Patch 0.8')
  expect(totalPeriod(h.others, 'elsewhere', data)).toBe('Jan 10 to May 4, 2030, 40 matches')
})
