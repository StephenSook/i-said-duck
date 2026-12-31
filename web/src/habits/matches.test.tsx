import { renderToStaticMarkup } from 'react-dom/server' // eslint-disable-line no-restricted-imports -- read the open parts of the page
import { MemoryRouter } from 'react-router'
import { expect, test } from 'vitest'
import { Page } from './Page.tsx'
import { Elsewhere } from './Questions.tsx'
import { Also } from './Rounds.tsx'
import { box, habit, shipped } from './testing.ts'

test('the strip counts the open matches by date, then keeps the newest eight', () => {
  const h = habit([[8, 12], [7, 13], [9, 12], [6, 13]], [[1, 10], [2, 10], [3, 10], [4, 10], [5, 10]], { id: 'sample' })
  h.boxes.reverse()
  const data = { ...shipped(), madeUp: true, habits: [h], habitMadeUp: { sample: true }, lastMatch: undefined }
  const strip = (query = '') => renderToStaticMarkup(
    <MemoryRouter initialEntries={['/habits?habit=sample' + query]}><Page data={data} /></MemoryRouter>,
  ).split('aria-label="By match"')[1]?.split('</section>')[0] ?? ''
  const marks = (query = '') => [...strip(query).matchAll(/>(\d+\/\d+)</g)].map(m => m[1])
  expect(marks()).toEqual(['8/12', '7/13', '9/12', '6/13'])
  expect(strip()).toContain('Mar 1, 2031')
  expect(strip()).not.toMatch(/Mar 5|Later|Newest/)
  expect(marks('&later=1')).toEqual(['7/13', '9/12', '6/13', '1/10', '2/10', '3/10', '4/10', '5/10'])
  expect(strip('&later=1')).toMatch(/Newest 8 matches.*Later/)
  data.permissions = { dates: true, singleRounds: false, opponents: true, roundPairs: false }
  expect(strip()).toBe('')
})

test('a hit in the same round needs all seven facts, never the local match label', () => {
  const h = habit([[1, 2]])
  const other = habit([[1, 2]], [], { id: 'other', ability: 'alarmbot', boxes: [box({ match: 'M9' })] })
  const data = { ...shipped(), madeUp: true, habits: [h, other], lastMatch: undefined }
  const links = (later = false) => renderToStaticMarkup(<MemoryRouter>
    <Also habit={h} box={h.boxes[0]!} data={data} later={later} />
  </MemoryRouter>)
  expect(links()).toMatch(/In this round they also did:.*href="\/habits\?habit=other"/)
  expect(links().match(/href=/g)).toHaveLength(1)
  // The same teams met twice on this map that day, so round 1 can be either match.
  other.boxes.push(box({ match: 'M10' }))
  expect(links()).toBe('')
  other.boxes.pop()
  for (const change of [{ team: 'Mugs' }, { side: 'attack' }, { map: 'rooftops' }]) {
    const copy = { ...other }
    Object.assign(other, change)
    expect(links()).toBe('')
    Object.assign(other, copy)
  }
  for (const change of [{ hit: false }, { date: '2031-03-02' }, { opponent: 'Pans' }, { roundNumber: 2 },
    // Two matches in one day, one in each habit. Only the lineup tells them apart.
    { comp: ['cypher', 'sova'] }, { comp: [] }]) {
    other.boxes = [box(change)]
    expect(links()).toBe('')
  }
  other.boxes = [box({ part: 'later' })]
  expect(links()).toBe('')
  expect(links(true)).toContain('habit=other')
  h.boxes = other.boxes = [box({ opponent: null })]
  expect(links(true)).toBe('')
})

test('a gap just under two standard errors gets a warning, a wider one does not', () => {
  const data = shipped()
  const h = data.habits.find(h => h.id === 'lanterns-courtyard-defence-trapwire')!
  const after = data.depth!.checks![h.id]!.after!
  const count = (hits: number, rounds = 20) => ({ ...h.early, rounds, hits })
  const answer = () => renderToStaticMarkup(<Elsewhere habit={h} data={data} later={false} />)
    .split('lost round too?</summary>')[1]!.split('</details>')[0]!
  after.lost.early = count(7)
  after.won.early = count(13)
  expect(answer()).toContain('A gap this small can be chance.')
  after.won.early = count(14)
  expect(answer()).toContain('After a won round: 14 of 20 rounds')
  expect(answer()).not.toContain('can be chance')
  after.lost.early = count(5, 9)
  expect(answer().replace(/<[^>]+>/g, '')).toBe('Too few rounds to say.')
})
