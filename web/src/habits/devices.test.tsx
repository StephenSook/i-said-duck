import { renderToStaticMarkup } from 'react-dom/server' // eslint-disable-line no-restricted-imports -- check what is sent before the guess
import { MemoryRouter } from 'react-router'
import { expect, test } from 'vitest'
import { Page } from './Page.tsx'
import { habit, shipped } from './testing.ts'
import type { HabitData } from './join.ts'

const five = ['cypher', 'jett', 'killjoy', 'omen', 'sova']
function season(): HabitData {
  // First match: 4 both, 6 turret only. Second: 3 wires, no turret.
  const turret = habit([[10, 10], [0, 10]], [[2, 10]], { id: 'first' })
  const wire = habit([[4, 10], [3, 10]], [[1, 10]], { id: 'second', ability: 'trapwire', agent: 'cypher' })
  for (const b of turret.boxes) b.comp = [...five]
  for (const b of wire.boxes.reverse()) {
    b.agent = wire.agent
    b.comp = [...five].reverse()
    b.match = 'wire-' + b.match
  }
  return { ...shipped(), madeUp: true, habits: [turret, wire], habitMadeUp: { first: true, second: true },
    lastMatch: { first: { date: '2031-03-04', agentPlayed: false } } }
}

const page = (data: HabitData, query = '') => renderToStaticMarkup(
  <MemoryRouter initialEntries={['/habits?habit=' + data.habits[0]!.id + query]}><Page data={data} /></MemoryRouter>)
const words = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
const pairs = (data: HabitData, query = '') => words(page(data, query).split('What else was there?</summary>')[1]?.split('</details>')[0] ?? '')
const card = (data: HabitData, query = '&later=1') => words(page(data, query).split('class="hb-below')[0]!.split('class="hb-actions')[1] ?? '')

test('both spots use all shared rounds, the comparison has its own dates and matches', () => {
  const data = season()
  const first = pairs(data)
  expect(first).toMatch(/Trapwire.*in the same round.*4 of 20 rounds.*Mar 1 to Mar 2, 2031, 2 matches/i)
  expect(first).toMatch(/without.*turret.*3 of 10 rounds.*Mar 2, 2031, 1 match/i)
  expect(first).not.toMatch(/Later|Mar 3|too few|together|at the same time/i)
  expect(pairs(data, '&later=1')).toMatch(/Later.*1 of 10 rounds.*Mar 3, 2031, 1 match.*Too few rounds/)
  data.habits[1]!.boxes[0]!.date = '2031-03-01'
  expect(pairs(data)).toBe(first)
})

test('a second match that fits leaves the whole unclear day out, even with a filter', () => {
  const data = season()
  const wire = data.habits[1]!
  wire.boxes.push({ ...wire.boxes.at(-1)!, match: 'other', patch: '0.2' })
  expect(pairs(data, '&patch=0.1')).toContain('0 of 10 rounds')
  expect(pairs(data, '&patch=0.1')).not.toContain('Mar 1')
  wire.boxes.pop()
  wire.boxes.push({ ...wire.boxes.at(-1)! })
  expect(pairs(data)).toContain('3 of 19 rounds')
})

test.each(['event', 'patch'] as const)('a round with another %s is another match', key => {
  const data = season()
  expect(pairs(data)).toContain('4 of 20 rounds')
  for (const b of data.habits[1]!.boxes) b[key] = 'other'
  expect(pairs(data)).toBe('')
})

test('a missing agent in both copies never counts, even if both spots say yes', () => {
  const data = season()
  for (const h of data.habits) {
    for (const b of h.boxes) if (b.date === '2031-03-01' && b.roundNumber === 1) b.comp[b.comp.indexOf('cypher')] = 'fade'
  }
  expect(pairs(data)).toContain('3 of 19 rounds')
  data.habits[1]!.boxes = data.habits[1]!.boxes.filter(b => b.date !== '2031-03-02')
  expect(pairs(data)).toBe('')
})

test('a round needs clean records in the same part and a recorded device', () => {
  const data = season()
  const wire = data.habits[1]!
  const early = wire.boxes.filter(b => b.part === 'early')
  early[0]!.part = 'later'
  early[1]!.opponent = null
  early[2]!.agent = 'jett'
  early[3]!.roundNumber = null
  early[4]!.comp[1] = 'fade'
  expect(pairs(data, '&later=1')).toContain('4 of 15 rounds')
  data.abilities.find(a => a.ability === wire.ability)!.recorded = false
  expect(pairs(data)).toBe('')
})

test('independent recount of the made-up alarm and turret by date, opponent and round', () => {
  const data = shipped()
  expect(data.madeUp).toBe(true)
  const alarm = data.habits.find(h => h.id === 'geese-pondside-alarm')!
  const turret = data.habits.find(h => h.id === 'geese-pondside-turret')!
  expect(data.habits[0]).toBe(alarm)
  const text = pairs(data, '&later=1')
  for (const part of ['early', 'later']) {
    let total = 0, both = 0, without = 0, alone = 0
    for (const a of alarm.boxes.filter(b => b.part === part)) {
      const matches = turret.boxes.filter(t => t.date === a.date && t.opponent === a.opponent && t.roundNumber === a.roundNumber)
      expect(matches).toHaveLength(1)
      const t = matches[0]!
      expect(t.part).toBe(part)
      expect(new Set(t.comp)).toEqual(new Set(a.comp))
      expect(a.comp).toContain('Fixer')
      total++
      if (a.hit && t.hit) both++
      if (!a.hit) {
        without++
        if (t.hit) alone++
      }
    }
    expect(total).toBeGreaterThanOrEqual(10)
    const line = text.split(part === 'early' ? 'First' : 'Later')[1] ?? ''
    expect(line).toContain(`${both} of ${total} rounds`)
    expect(line).toContain(`${alone} of ${without} rounds`)
  }
})

test('the five wait for the reveal and come from the newest counted match on either side', () => {
  const data = season()
  expect(card(data, '')).not.toContain('Mar 3')
  expect(card(data)).toMatch(/Mar 3, 2031.*Cypher, Jett, Killjoy, Omen, Sova/)
  expect(card(data)).toContain('We do not have the five from Mar 4, 2031.')
  const attack = habit([[1, 1]], [], { side: 'attack', id: 'attack' })
  attack.boxes[0]!.date = '2031-03-04'
  attack.boxes[0]!.comp = ['fade', 'jett', 'killjoy', 'omen', 'sova']
  delete data.lastMatch
  data.habits.push(attack)
  expect(card(data)).toMatch(/Mar 4, 2031.*Fade, Jett, Killjoy, Omen, Sova/)
  expect(card(data)).not.toContain('We do not have')
  attack.boxes[0]!.comp.pop()
  expect(card(data)).toContain('We do not have the five from Mar 4, 2031.')
  expect(card(data)).not.toContain('Fade')
})

test('no guess between conflicting fives, no names or pairs when rounds or dates are off', () => {
  const data = season()
  data.habits[0]!.boxes.at(-1)!.comp[1] = 'fade'
  expect(card(data)).not.toContain('Mar 3, 2031')
  for (const key of ['singleRounds', 'dates', 'opponents']) {
    data.permissions = { singleRounds: true, dates: true, opponents: true, roundPairs: true, [key]: false }
    expect(pairs(data, '&later=1')).toBe('')
    if (key !== 'opponents') expect(card(data)).not.toContain('Jett')
  }
})

test('a round link keeps filters, opens only joint hits and cannot open hidden matches', () => {
  const data = season()
  const first = page(data, '&patch=0.1')
  expect(first).toContain('href="/habits?habit=first&amp;patch=0.1#devices-early-second"')
  expect(pairs(data, '#devices-later-second')).not.toContain('Round 1')
  const opened = pairs(data, '&patch=0.1#devices-early-second')
  expect(opened.match(/Round \d+/g)).toEqual(['Round 1', 'Round 2', 'Round 3', 'Round 4'])
  expect(pairs(data, '&later=1#devices-later-second')).toContain('Mar 3, 2031, Mugs, Courtyard, Round 1')
})

test('at most three devices, ranked without later results, from this team, map and side', () => {
  const data = season()
  const wire = data.habits[1]!
  for (const ability of ['spycam', 'cyber-cage', 'nanoswarm', 'recon-bolt']) {
    const agent = data.abilities.find(a => a.ability === ability)!.agent
    data.habits.push({ ...wire, ability, id: ability, agent, boxes: wire.boxes.map(b => ({ ...b, agent })) })
  }
  const shown = pairs(data)
  expect(shown.match(/in the same round/g)).toHaveLength(3)
  expect(shown).not.toMatch(/Recon|Trapwire/)
  for (const h of data.habits) for (const b of h.boxes) if (b.part === 'later') b.hit = true
  expect(pairs(data)).toBe(shown)
  data.habits[2]!.team = 'Other'
  data.habits[3]!.map = 'rooftops'
  data.habits[4]!.side = 'attack'
  expect(pairs(data).match(/in the same round/g)).toHaveLength(1)
  expect(pairs(data)).toContain('Trapwire')
})

test('no complete five means a dated gap, never five copies of the same agent', () => {
  const data = season()
  for (const h of data.habits) for (const b of h.boxes) b.comp = Array(5).fill(h.agent)
  expect(card(data)).toContain('We do not have the five from Mar 4, 2031.')
  expect(card(data)).not.toContain('Killjoy, Killjoy')
})
