import { renderToStaticMarkup } from 'react-dom/server' // eslint-disable-line no-restricted-imports -- read both sides of the reveal
import { MemoryRouter } from 'react-router'
import { afterEach, expect, test, vi } from 'vitest'
import { OwnPage, Page, scoreGuess } from './Page.tsx'
import { Boxes, RoundTable } from './Rounds.tsx'
import { habitText, ourText } from './Sheet.tsx'
import { habit, shipped, soloFiles } from './testing.ts'
import { seasonOf } from '../source/season.ts'

const id = 'swans-pondside-alarm'

test('a revealed habit shows its own first guess from the page score', () => {
  const data = shipped()
  const swansHabit = data.habits.find(h => h.id === id)!
  const lanterns = data.habits.find(h => h.id === 'lanterns-courtyard-defence-trapwire')!
  const first = scoreGuess({ right: 0, answered: new Map(), shown: new Set() }, swansHabit, 'Still there')
  const score = scoreGuess(first, lanterns, 'Gone')
  expect(scoreGuess(score, swansHabit, 'Gone')).toBe(score)
  expect(scoreGuess(score, data.habits.find(h => h.state === 'unclear')!, 'Gone')).toBe(score)
  const page = (habit: string) => renderToStaticMarkup(
    <MemoryRouter initialEntries={['/habits?later=1&habit=' + habit]}><Page data={data} kept={[score, vi.fn()]} /></MemoryRouter>,
  )
  const swans = page(id)
  expect(swans.includes('Your first guess (Still there) counted.')).toBe(true)
  expect(swans.includes('You called 1 of 2 right.')).toBe(true)
  expect(page(lanterns.id).includes('Your first guess (Gone) counted.')).toBe(true)
  expect(page('geese-pondside-alarm').includes('You called')).toBe(false)
})

test('a guess after its answer was on the screen is not scored', () => {
  const swans = shipped().habits.find(h => h.id === id)!
  const told = { right: 0, answered: new Map(), shown: new Set([id]) }
  expect(scoreGuess(told, swans, 'Gone')).toBe(told)
})

test('how long a note lasted waits for the later matches', () => {
  const data = shipped()
  const h = data.habits.find(item => item.id === id)!
  data.depth!.stale = [{ device: h.ability, weeks: 4, held: 0, watched: 1, from: '2030-01-01', to: '2030-01-02' }]
  const page = (later: string) => renderToStaticMarkup(<MemoryRouter initialEntries={[`/habits?habit=${id}${later}`]}><Page data={data} /></MemoryRouter>)
  expect(page('')).not.toContain('0 of 1 still held')
  expect(page('&later=1')).toContain('0 of 1 still held')
})

test('Us keeps the chosen habits first and opens the rest from a link', () => {
  const data = shipped()
  expect(data.madeUp).toBe(true)
  const page = (query = '') => renderToStaticMarkup(
    <MemoryRouter initialEntries={['/habits?view=us' + query]}><OwnPage data={data} /></MemoryRouter>,
  )
  const nav = page().split('More of our habits')[1]!.split('</nav>')[0]
  expect(nav).toMatch(/Trapwire, Courtyard.*Trapwire, Rooftops.*<summary>All our habits \(2\)<\/summary>.*Cyber cage.*Nanoswarm/)
  expect(page('&habit=teapots-courtyard-attack-nanoswarm').includes('data-ring="23"')).toBe(true)
  expect(page('&own=The+Swans').includes('All our habits')).toBe(false)
})

const render = (query = '', data = shipped()) => renderToStaticMarkup(
  <MemoryRouter initialEntries={['/habits?habit=' + id + query]}><Page data={data} /></MemoryRouter>,
)

afterEach(() => vi.unstubAllGlobals())

const card = { id: 'one', habit: id, madeUp: true, title: '', count: '', line: 'Watch the gate.', saved: '2031-04-02' }

test('the count links to the saved list in Coach room and stays off the sheet', () => {
  vi.stubGlobal('localStorage', { getItem: (key: string) => key === 'duck-coach-cards' ? JSON.stringify([card]) : null })
  const link = render().match(/<a [^>]*print:hidden[^>]*href="([^"]+)"[^>]*>1 card saved in this browser<\/a>/)
  expect(link?.[1]).toBe('/coach#saved-cards')
  const sheet = render('&sheet=1').split('Back to map')
  expect(sheet).toHaveLength(2)
  expect(sheet[1]).not.toContain('saved in this browser')
})

test('only the number of cards for this habit and source appears before and after the guess', () => {
  const data = shipped()
  const other = { ...card, id: 'other', habit: 'another' }
  const marked = { ...card, id: 'two', mark: 'Saw it', marked: card.saved, job: 'Partly' }
  let rows = JSON.stringify([card])
  vi.stubGlobal('localStorage', { getItem: () => rows })
  const links = () => render('', data).match(/\d+ cards? saved in this browser/g) ?? []
  expect(links()).toEqual(['1 card saved in this browser'])
  rows = JSON.stringify([card, marked, { ...card, id: 'three' }, other, { ...card, id: 'match', madeUp: false }])
  for (const query of ['', '&later=1']) {
    const html = render(query, data)
    expect(html.match(/\d+ cards? saved in this browser/g)).toEqual(['3 cards saved in this browser'])
    expect(html).not.toMatch(/Watch the gate|Saw it|partly done|After the match/)
  }
  data.habitMadeUp[id] = false
  expect(links()).toEqual(['1 card saved in this browser'])
  rows = JSON.stringify([card])
  expect(links()).toEqual([])
  data.habitMadeUp[id] = true
  rows = JSON.stringify([other])
  expect(links()).toEqual([])
})

test('empty or unreadable cards leave the habit page alone', () => {
  for (const rows of [null, '[]', '[{}]', '{']) {
    vi.stubGlobal('localStorage', { getItem: () => rows })
    const html = render()
    expect(html).toContain('Practise this')
    expect(html).not.toMatch(/saved in this browser|could not read or save|#saved-cards/)
  }
})

test('copy ends with one link that opens only what the text shows', () => {
  const data = shipped()
  const h = data.habits.find(h => h.id === id)!
  const origin = 'https://example.test:4391'
  for (const open of [false, true]) {
    const text = habitText(h, data, open, origin)
    expect(text.includes('Later:')).toBe(open)
    const url = origin + '/habits?habit=' + id + (open ? '&later=1' : '')
    expect(text.match(/https?:\/\/\S+/g)).toEqual([url])
    expect(text.endsWith('\n' + url)).toBe(true)
  }
})

test('Us asks once and copies the dated counts with space to answer', () => {
  const data = shipped()
  const h = data.habits.find(h => h.id === id)!
  const html = renderToStaticMarkup(<MemoryRouter initialEntries={['/habits?view=us&own=The+Swans']}><OwnPage data={data} /></MemoryRouter>)
  expect(html.match(/What will we change\?/g)).toHaveLength(1)
  expect(html.includes('>Copy</button>')).toBe(true)
  const text = ourText(h, data)
  for (const words of ['Made-up season', '24 of 50 rounds', 'Jan 10 to Apr 10, 2030', '1 of 20 rounds, May 10 to Jun 10, 2030']) {
    expect(html.includes(words), words).toBe(true)
    expect(text).toContain(words)
  }
  expect(text).toMatch(/What will we change\?\n_+$/)
})

test('the early spot and comparison can open before the guess, the outcomes wait', () => {
  const first = render()
  for (const word of ['If not here, then where?', 'It is higher than in', 'Guess</summary>', 'Watch these 4 rounds first, out of 50'])
    expect(first.includes(word), word).toBe(true)
  expect(first).not.toMatch(/looked afterwards|were still there later|What changed|Your guess/)
  const later = render('&later=1')
  expect(later.includes('looked afterwards')).toBe(true)
  expect(later.includes('1 of 3 were still there later')).toBe(true)
  expect(later.match(/data-outcome=/g)).toHaveLength(3)
  expect(later.includes('What changed')).toBe(true)
  expect(later).not.toMatch(/Guess<\/summary>|Your guess/)
})

test('only counts with individual rounds lead to Every round', () => {
  expect(render().match(/href="#hb-rounds"/g)).toHaveLength(1)
  const data = shipped()
  expect(render('&later=1', data).match(/href="#hb-rounds"/g)).toHaveLength(2)
  data.permissions = { dates: true, singleRounds: false, opponents: true, roundPairs: false }
  const page = render('&later=1', data)
  expect(page).toContain('<small>rounds</small>')
  expect(page).not.toMatch(/#hb-rounds|Only the misses|Used anywhere on this map/)
  expect(page).not.toMatch(/, (in the first 20 seconds|20 to 40 seconds in|later than 40 seconds in)/)
})

test('watch picks say when in the round it was set, and only where we saw it', () => {
  const data = shipped()
  const h = data.habits.find(h => h.id === id)!
  const early = h.boxes.filter(b => b.part === 'early')
  const lines = () => [...render('', data).matchAll(/<li><b>([^<]+)<\/b>([^<]*)<\/li>/g)].map(m => m[1] + m[2]!)
  for (const [window, words] of [['s0to20', 'in the first 20 seconds'], ['s20to40', '20 to 40 seconds in'], ['after', 'later than 40 seconds in']] as const) {
    for (const b of early) b.window = window
    const closest = lines().find(l => l.startsWith('Closest'))!, miss = lines().find(l => l.startsWith('Miss'))!
    expect(closest).toMatch(new RegExp(`Round \\d+, ${words}$`))
    expect(miss).toMatch(/Round \d+$/)
  }
  for (const window of ['buy', null] as const) {
    for (const b of early) b.window = window
    expect(lines().find(l => l.startsWith('Closest'))).toMatch(/Round \d+$/)
  }
  for (const b of early) b.window = 's0to20'
  data.permissions = { dates: true, singleRounds: false, opponents: true, roundPairs: false }
  expect(render('', data)).not.toContain('in the first 20 seconds')
})

test('only the open, gone habit counts later uses anywhere, once per round', () => {
  const data = shipped()
  const h = data.habits.find(h => h.id === id)!
  const later = h.boxes.filter(b => b.part === 'later')
  const line = 'Used anywhere on this map: 15 of 20 rounds, May 10 to Jun 10, 2030.'
  expect(render('', data)).not.toContain('Used anywhere')
  expect(render('&later=1', data).includes(line)).toBe(true)
  later.find(b => b.hit)!.stood = null
  expect(render('&later=1', data).includes(line)).toBe(true)
  h.state = 'alive'
  expect(render('&later=1', data)).not.toContain('Used anywhere')
})

test('the picks and miss switch use only the open rounds', () => {
  const h = habit([[1, 1]], [[0, 2]], { id })
  const data = { ...shipped(), madeUp: true, habits: [h], lastMatch: undefined }
  const first = render('', data)
  expect(first.includes('Watch 1 round first, out of 1')).toBe(true)
  expect(first).not.toContain('Only the misses')
  const open = render('&later=1', data)
  expect(open.includes('Watch these 3 rounds first, out of 3')).toBe(true)
  expect(open.match(/Only the misses/g)).toHaveLength(1)
})

test('misses hide hits in both views and leave the count for the whole match', () => {
  const data = shipped()
  const h = habit([[2, 3]])
  const boxes = h.boxes.map(b => ({ ...b, there: b.hit }))
  const props = { data, boxes, map: h.map, misses: true }
  const row = renderToStaticMarkup(<Boxes {...props} habit={h} later={false} />)
  const table = renderToStaticMarkup(<RoundTable {...props} />)
  for (const html of [row, table]) {
    expect(html).toContain('2 of 3 rounds')
    expect(html).toContain('Mar 1, 2031')
  }
  expect(row.match(/class="hb-box"/g)).toHaveLength(1)
  expect(row).toContain('Round 3, no')
  expect(table.match(/<tr data-part=/g)).toHaveLength(1)
  expect(table).toContain('<b>No</b>')
})

test('a season without extra fields still opens and missing permissions hide the new evidence', () => {
  const docs = soloFiles(false)
  delete docs.tried.depth
  const old = seasonOf(docs).data
  expect(render('', old)).toContain('data-seen="habit"')
  const data = shipped()
  data.permissions = { dates: false, singleRounds: false, opponents: false, roundPairs: false }
  expect(render('&later=1', data)).not.toMatch(/looked afterwards|were still there later|higher than in|What changed|rounds? first, out of|Used anywhere/)
})

test('small groups and short periods do not give a verdict', () => {
  const data = shipped()
  const h = data.habits.find(h => h.id === id)!
  data.habits = [h]
  data.lastMatch = undefined
  h.boxes = h.boxes.slice(0, 5)
  h.early = { ...h.early, hits: h.boxes.filter(b => b.hit).length, rounds: h.boxes.length, series: 1 }
  expect(render('', data).includes('Too few rounds')).toBe(true)
  expect(render('&later=1', data).includes('Too few habits')).toBe(true)
})

test('recount surviving and stopped habits from individual rounds without using state', () => {
  const data = shipped()
  expect(data.madeUp).toBe(true)
  const page = render('&later=1', data)
  const stopped = page.split('What changed</summary>')[1]!.split('</details>')[0]!
  const group: string[] = []
  let dead = 0
  for (const h of data.habits) {
    const before = h.boxes.filter(b => b.part === 'early')
    const later = h.boxes.filter(b => b.part === 'later')
    const hits = later.filter(b => b.hit).length
    const rate = hits / later.length
    const held = rate >= Math.max(0.4, 2 * h.others.hits / h.others.rounds)
    if (h.map === 'Pondside' && h.side === 'defence' && ['Alarm box', 'Turret'].includes(h.ability))
      group.push(held ? 'alive' : rate <= 0.1 ? 'dead' : 'unclear')
    if (rate > 0.1) continue
    dead++
    const row = stopped.split('Mostly gone. ' + h.team + ',')[1]!.split('</div>')[0]!
    expect(row).toContain('First, ' + before.filter(b => b.hit).length + ' of ' + before.length)
    expect(row).toContain('Later, ' + hits + ' of ' + later.length)
  }
  expect(dead).toBeGreaterThan(0)
  expect(stopped.match(/Mostly gone\./g)).toHaveLength(dead)
  expect(stopped).toContain('New. Not tested yet. Mugs')
  expect(stopped).toContain('11 of 12 rounds, Mar 5, 2031')
  expect([...page.matchAll(/data-outcome="(\w+)"/g)].map(m => m[1])).toEqual(group)
})

test('older seasons use recorded positions only when rounds and dates can be shown', () => {
  const docs = soloFiles(false)
  delete docs.tried.depth
  const data = seasonOf(docs).data
  expect(render('&later=1', data).includes('If not here, then where?')).toBe(true)
  data.permissions = { dates: true, singleRounds: false, opponents: true, roundPairs: true }
  expect(render('&later=1', data)).not.toMatch(/If not here|rounds? first, out of/)
  data.permissions = { ...data.permissions, singleRounds: true, opponents: false }
  expect(render('&later=1', data)).not.toMatch(/rounds? first, out of/)
})

test('a new spot can be found even when the team had no early habit to open', () => {
  const query = '/habits?team=Mugs&map=courtyard&side=defence&ability=alarmbot'
  const page = renderToStaticMarkup(<MemoryRouter initialEntries={[query]}><Page data={shipped()} /></MemoryRouter>)
  expect(page.includes('What changed')).toBe(true)
  expect(page.includes('New. Not tested yet. Mugs')).toBe(true)
})
