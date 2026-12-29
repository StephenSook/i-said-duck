import { renderToReadableStream } from 'react-dom/server' // eslint-disable-line no-restricted-imports -- wait for the lazy view
import { MemoryRouter } from 'react-router'
import { expect, test, vi } from 'vitest'
import { Habits } from '../routes/Habits.tsx'
import { bothTeams } from './fake.ts'
import { shipped } from './testing.ts'

vi.mock('../ui/Shell.tsx', () => ({ Shell: ({ children }: { children: React.ReactNode }) => children }))
vi.mock('./useHabits.ts', () => ({ useHabits: () => [{ is: 'ready', data }] }))
let data = shipped()
function plant() {
  data = { ...shipped(), ...bothTeams() }
  return data.habits[1]!
}
async function render(search = 'team=Teapots&map=courtyard&side=defence') {
  const stream = await renderToReadableStream(
    <MemoryRouter initialEntries={['/habits?view=both&' + search]}><Habits /></MemoryRouter>,
  )
  await stream.allReady
  return new Response(stream).text()
}
const words = (html: string) => html.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ')
const pairs = (html: string) => html.match(/<ol aria-label="Close spots".*?<\/ol>/s)?.[0] ?? ''

test('Both opens on two numbered pairs and one separate spot in the shipped season', async () => {
  data = shipped()
  const html = await render('')
  expect(html.match(/data-marker="\d+"/g)).toEqual(['data-marker="1"', 'data-marker="2"'])
  expect(pairs(html).match(/<li>.*?<\/li>/gs)?.map(words)).toEqual([
    'Bike rack. They: Lanterns, Trapwire, 29 of 48 rounds, Mar 1 to Mar 4, 2031. We: Teapots, Cyber cage, 22 of 48 rounds, Mar 1 to Mar 4, 2031.',
    'Bike rack. They: Lanterns, Trapwire, 29 of 48 rounds, Mar 1 to Mar 4, 2031. We: Teapots, Nanoswarm, 23 of 48 rounds, Mar 1 to Mar 4, 2031.',
  ])
  expect(words(html.match(/<ul aria-label="Other spots".*?<\/ul>/s)![0])).toBe(
    'Old oak. Teapots, Trapwire, 21 of 48 rounds, Mar 1 to Mar 4, 2031.')
})

test('Both finds the single Rooftops pair if Courtyard has none and respects a chosen side', async () => {
  data = shipped()
  data.habits = data.habits.filter(h => h.map !== 'courtyard')
  const html = await render('')
  expect(pairs(html).match(/<li/g)).toHaveLength(1)
  expect(words(pairs(html))).toBe('Roof hatch. They: Kettles, Alarmbot, 28 of 48 rounds, Mar 11 to Mar 14, 2031. We: Teapots, Trapwire, 24 of 48 rounds, Mar 11 to Mar 14, 2031.')
  expect(pairs(await render('map=rooftops&team=Kettles&side=attack'))).toBe('')
})

test('at six metres the two opposite sides have one number with separate counts and dates', async () => {
  plant()
  const html = await render()
  expect(html.includes('>Both</button>')).toBe(true)
  expect(pairs(html).match(/<li/g)).toHaveLength(1)
  expect(words(pairs(html))).toContain('19 of 40 rounds, Mar 1 to Mar 2, 2031')
  expect(words(pairs(html))).toContain('18 of 36 rounds, Mar 1 to Mar 3, 2031')
  expect(words(html)).toContain('Numbers mark spots up to 6 metres apart.')
  expect(html).toContain('data-marker="T"')
  expect(html).toContain('data-marker="U"')
  expect(html).toContain('data-marker="1"')
  expect(pairs(await render('team=Pans&own=Teapots&map=courtyard&side=attack'))).toContain('<li')
})

test('just beyond the edge, same side, other map, other floor and same team never pair', async () => {
  const us = plant()
  us.spot = us.spot.map(p => ({ ...p, y: p.y + 0.1 }))
  const outside = await render()
  expect(outside.includes('No spots')).toBe(true)
  expect(pairs(outside)).toBe('')
  for (const change of [{ side: 'defence' }, { map: 'rooftops' }, { spotLevel: 1 }]) {
    Object.assign(plant(), change)
    expect(pairs(await render())).toBe('')
  }
  plant().team = 'Teapots'
  const same = await render('team=Teapots&own=Teapots&side=defence')
  expect(same).toContain('Choose two different teams.')
  expect(pairs(same)).toBe('')
})

test('each nearby ability gets a number, and filtering leaves the other team intact', async () => {
  plant()
  const first = data.habits[0]!
  data.habits.push({ ...first, id: 'second', agent: 'cypher', ability: 'trapwire' })
  const all = await render()
  expect(pairs(all).match(/<li/g)).toHaveLength(2)
  expect(all).toContain('data-marker="2"')
  expect(all.match(/data-marker="U"/g)).toHaveLength(1)
  const one = pairs(await render('team=Teapots&agent=cypher'))
  expect(one).toContain('Trapwire')
  expect(one).toContain('Nanoswarm')
  expect(one).not.toContain('Turret')
})

test('a filter can leave too few rounds or remove all hits', async () => {
  plant()
  for (const b of data.habits[0]!.boxes) if (b.match === 'M2') b.patch = '0.2'
  expect(words(await render('team=Teapots&patch=0.2')).includes('Too few rounds')).toBe(true)
  expect(pairs(await render('team=Teapots&when=after'))).toBe('')
  expect(pairs(await render('team=Teapots&ability=nanoswarm'))).toBe('')
  expect(words(pairs(await render('team=Teapots&later=1&on=later')))).toContain('5 of 10 rounds, Mar 3, 2031')
})

test('totals work without individual rounds, opponents or dates', async () => {
  plant()
  data.permissions = { singleRounds: false, dates: false, opponents: false, roundPairs: false }
  for (const h of data.habits) h.boxes = []
  const line = words(pairs(await render()))
  expect(line).toContain('19 rounds')
  expect(line).toContain('18 rounds')
  expect(line).toContain('Dates unavailable')
  expect(line).not.toMatch(/ of |2031|Mugs/)
})

test('the built-in season names the missing side and shows the defence spots alone', async () => {
  data = shipped()
  const html = await render('team=The+Geese&own=The+Swans&map=Pondside&side=defence')
  expect(words(html).includes('No repeated spots for The Swans on attack')).toBe(true)
  expect(html.match(/data-marker="T"/g)).toHaveLength(2)
  expect(html).not.toContain('data-marker="U"')
  expect(pairs(html)).toBe('')
})

test('an ability with too few rounds to have a habit says so', async () => {
  plant()
  const h = data.habits.shift()!
  data.tried = [{ ...h, used: { ...h.early, hits: 1, rounds: 3 }, tested: false }]
  const html = await render('team=Teapots&map=courtyard&side=defence&ability=turret')
  expect(words(html).includes('Too few rounds')).toBe(true)
  expect(pairs(html)).toBe('')
})
