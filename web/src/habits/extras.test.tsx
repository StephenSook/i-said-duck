import { renderToStaticMarkup } from 'react-dom/server' // eslint-disable-line no-restricted-imports -- read the map before and after the reveal
import { MemoryRouter } from 'react-router'
import { expect, test } from 'vitest'
import { OwnPage, Page } from './Page.tsx'
import { sheetNote } from './coach.ts'
import { find, nearest, read } from './count.ts'
import { splitRounds } from './own.ts'
import { LATER_ROUNDS } from './rule.ts'
import { habit, shipped } from './testing.ts'

const swans = 'habit=swans-pondside-alarm'
const render = (query: string, data = shipped()) => renderToStaticMarkup(
  <MemoryRouter initialEntries={['/habits?' + query]}>
    {query.includes('view=us') ? <OwnPage data={data} /> : <Page data={data} />}
  </MemoryRouter>,
)

test('every match date splits all our hits and rounds, including that day on the second side', () => {
  const data = shipped()
  expect(data.madeUp).toBe(true)
  expect(data.habits.length).toBeGreaterThan(0)
  for (const h of data.habits) {
    expect(h.boxes.length).toBeGreaterThan(0)
    for (const date of new Set(h.boxes.map(b => b.date!))) {
      const { before, since } = splitRounds(h.boxes, date)
      expect(before.rounds + since.rounds).toBe(h.early.rounds + h.later.rounds)
      expect(before.hits + since.hits).toBe(h.early.hits + h.later.hits)
      expect(before.to < date).toBe(true)
      expect(since.from).toBe(date)
    }
  }
})

test('Us warns only below the round limit on either side, including an empty first group', () => {
  const show = (first: number, last: number, day = '02') => {
    const h = habit([[2, first]], [[1, last]])
    const data = { ...shipped(), habits: [h], ownTeam: h.team }
    return render('view=us&since=2031-03-' + day, data).split('Did we change?</summary>')[1]?.split('</details>')[0]
  }
  const n = LATER_ROUNDS
  expect(show(n, n)).toContain(`2 of ${n} rounds before Mar 2, 2031. 1 of ${n} rounds since.`)
  expect(show(n, n)).not.toContain('Too few rounds to tell.')
  expect(show(n - 1, n)).toContain('Too few rounds to tell.')
  expect(show(n, n - 1)).toContain('Too few rounds to tell.')
  expect(show(n, n, '01')).toContain(`No rounds to count before Mar 1, 2031. 3 of ${n * 2} rounds since. Too few rounds to tell.`)
})

test('only Us offers the split, with visible dates and complete boxes and a strict date in the link', () => {
  const data = shipped()
  const query = 'view=us&own=The+Swans&' + swans + '&since='
  const valid = query + '2030-05-10'
  expect(render(valid, data)).toMatch(/<details[^>]* open=""><summary>Did we change\?<\/summary>.*rounds before May 10, 2030\./)
  for (const bad of ['2030-05-11', '2030-02-30', '2030-5-10', '2030-05-10x', '2030-05-10&since=2030-05-10']) {
    const html = render(query + bad, data)
    expect(html).toContain('<details class="hb-fold"><summary>Did we change?')
    expect(html).not.toContain('rounds since.')
  }
  const closed = render(swans + '&since=2030-05-10', data)
  expect(closed).toContain('Open the later')
  expect(closed).not.toMatch(/Did we change|data-later=/)
  for (const key of ['dates', 'singleRounds']) {
    const permissions = { dates: true, singleRounds: true, opponents: true, roundPairs: true, [key]: false }
    expect(render(valid, { ...data, permissions })).not.toContain('Did we change?')
  }
  data.habits.find(h => h.team === 'The Swans')!.boxes[0]!.date = null
  expect(render(valid, data)).not.toContain('Did we change?')
})

test('Us opens the same second spot counts as Them', () => {
  const own = render('view=us&own=The+Swans')
  const second = (page: string) => page.split('If not here, then where?</summary>')[1]?.split('</details>')[0]
  expect(second(own)).toContain('Near Top stairs, 5 of 20 rounds, May 10 to Jun 10, 2030')
  expect(second(own)).toEqual(second(render(swans + '&later=1')))
})

test('both bars use all first rounds, with the two dated counts in text', () => {
  const data = shipped()
  for (const query of ['habit=geese-pondside-alarm&patch=0.1', 'view=us&own=The+Geese']) {
    const html = render(query, data)
    const bars = html.split('class="hb-rates"')[1]?.split('</div>')[0] ?? ''
    expect(bars).toContain('30 of 50 rounds, Jan 10 to Apr 10, 2030')
    expect(bars).toContain('20 of 400 rounds, Jan 10 to May 4, 2030')
    expect(bars.match(/aria-hidden="true"/g)).toHaveLength(2)
    expect(bars.match(/width:calc\([^)]*\)/g)).toEqual(['width:calc(100% * 30 / 50)', 'width:calc(100% * 20 / 400)'])
  }
  data.habits.find(h => h.team === 'The Swans')!.others.from = ''
  expect(render(swans, data).includes('hb-rates')).toBe(false)
})

test('only a matching new spot gets a line, a second spot alone does not', () => {
  const data = shipped()
  const h = data.habits.find(h => h.team === 'Lanterns')!
  const first = 'habit=' + h.id
  const later = first + '&later=1&on=later'
  const lines = (query: string) => render(query, data).match(/<line [^>]*stroke-dasharray[^>]*>/g) ?? []
  expect(data.madeUp).toBe(true)
  expect(lines(later)).toEqual([])
  const fresh = data.depth!.newSpots![0]!
  fresh.team = h.team
  expect(lines(later)).toEqual([])
  fresh.ability = h.ability
  expect(lines(later)).toHaveLength(1)
  expect(lines(later)[0]).toContain(`x2="${fresh.at.x}" y2="${fresh.at.y}"`)
  for (const query of [first, first + '&later=1', later + '&patch=0.2']) expect(lines(query)).toEqual([])
  h.state = 'alive'
  expect(lines(later)).toEqual([])
  h.state = 'dead'
  delete data.depth
  expect(lines(later)).toEqual([])
})

test('two rounds apart counts as close, three does not, and filters never inherit a whole-season tie', () => {
  const h = habit([[10, 20], [10, 20]], [[5, 10]])
  const second = { hits: 18, at: { x: 94, y: 20 } }
  const row = { early: second, later: null, lower: 0, compared: 0, excluded: 0 }
  const data = { ...shipped(), madeUp: true, habits: [h], depth: { next: { [h.id]: row } } }
  const query = 'habit=' + h.id
  for (const view of [query, 'view=us&own=Teapots']) {
    const line = render(view, data).split('</h2>')[1]?.split('</p>')[0] ?? ''
    expect(line).toMatch(/Almost even.*Long hedge.*20.*Bike rack.*18.*40 rounds.*Mar 1 to Mar 2, 2031/)
  }
  expect(render(query + '&patch=0.1', data).includes('Almost even')).toBe(false)
  second.hits = 17
  expect(render(query, data).includes('Almost even')).toBe(false)
})

test('an empty choice offers a named change for this team, and a team with no habit still has a way out', () => {
  const query = 'team=Teapots&map=rooftops&side=defence&ability=turret'
  expect(render(query).includes('Switch to Courtyard</button>')).toBe(true)
  expect(render('team=Teapots&map=courtyard&side=defence&ability=trapwire').includes('Switch to Attack</button>')).toBe(true)
  expect(render('team=Acorns&map=courtyard&side=defence&ability=trademark')).toContain('Show the strongest habit</button>')
})

test('keep filters that still fit and give a working way out', () => {
  const data = shipped()
  const look = read(new URLSearchParams(swans + '&patch=0.1&weapon=missing'), data)
  expect(find(look, data).kind).toBe('empty')
  const next = nearest(look, data)!
  expect(find(next.look, data).kind).toBe('habit')
  expect(next.look).toEqual({ ...look, weapon: '' })
  expect(nearest({ ...look, team: 'Acorns' }, data)).toBeUndefined()
})

test('a sheet line must name one team, map, side and ability, with no unknown place', () => {
  const data = shipped()
  const line = 'Geese Pondside defence Alarm box'
  expect(sheetNote(line + ' near The corner', data)).toEqual({
    team: 'The Geese', map: 'Pondside', side: 'defence', ability: 'Alarm box', place: 'The corner',
  })
  for (const text of ['Swans ' + line, line + ' near Nowhere', 'Geese Alarm box', 'Pondside defence Turret', '???'])
    expect(sheetNote(text, data)).toBeNull()
})
