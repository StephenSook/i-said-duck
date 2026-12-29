import { renderToStaticMarkup } from 'react-dom/server' // eslint-disable-line no-restricted-imports -- read both sides of the reveal
import { MemoryRouter } from 'react-router'
import { expect, test } from 'vitest'
import { Page } from './Page.tsx'
import { shipped, soloFiles } from './testing.ts'
import { seasonOf } from '../source/season.ts'

const id = 'swans-pondside-alarm'
const render = (query = '', data = shipped()) => renderToStaticMarkup(
  <MemoryRouter initialEntries={['/habits?habit=' + id + query]}><Page data={data} /></MemoryRouter>,
)

test('the early spot and comparison can open before the guess, the outcomes wait', () => {
  const first = render()
  for (const word of ['If not here, then where?', 'It is higher than in', 'Still there</button>', 'Gone</button>', 'Watch these rounds first'])
    expect(first.includes(word), word).toBe(true)
  expect(first).not.toMatch(/looked afterwards|were still there later|What changed|Your guess/)
  const later = render('&later=1')
  expect(later.includes('looked afterwards')).toBe(true)
  expect(later.includes('1 of 3 were still there later')).toBe(true)
  expect(later.match(/data-outcome=/g)).toHaveLength(3)
  expect(later.includes('What changed')).toBe(true)
  expect(later).not.toMatch(/Gone<\/button>|Your guess/)
})

test('a season without extra fields still opens and missing permissions hide the new evidence', () => {
  const docs = soloFiles(false)
  delete docs.tried.depth
  const old = seasonOf(docs).data
  expect(render('', old)).toContain('data-seen="habit"')
  const data = shipped()
  data.permissions = { dates: false, singleRounds: false, opponents: false, roundPairs: false }
  expect(render('&later=1', data)).not.toMatch(/looked afterwards|were still there later|higher than in|What changed|Watch these rounds first/)
})

test('small groups and short periods do not give a verdict', () => {
  const data = shipped()
  const h = data.habits.find(h => h.id === id)!
  data.habits = [h]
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
  expect(render('&later=1', data)).not.toMatch(/If not here|Watch these rounds first/)
  data.permissions = { ...data.permissions, singleRounds: true, opponents: false }
  expect(render('&later=1', data)).not.toMatch(/Watch these rounds first/)
})

test('a new spot can be found even when the team had no early habit to open', () => {
  const query = '/habits?team=Mugs&map=courtyard&side=defence&ability=alarmbot'
  const page = renderToStaticMarkup(<MemoryRouter initialEntries={[query]}><Page data={shipped()} /></MemoryRouter>)
  expect(page.includes('What changed')).toBe(true)
  expect(page.includes('New. Not tested yet. Mugs')).toBe(true)
})
