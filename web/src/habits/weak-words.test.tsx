import { renderToStaticMarkup } from 'react-dom/server' // eslint-disable-line no-restricted-imports -- render page words without a browser
import { MemoryRouter } from 'react-router'
import { expect, test } from 'vitest'
import { Verdict } from './OldNote.tsx'
import { Page, OwnPage } from './Page.tsx'
import { smallSample } from './own.ts'
import * as rule from './rule.ts'
import { holds, oldNotes, rate, sentence, sure } from './say.ts'
import { habit, shipped } from './testing.ts'

const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')
const seed = 0x5eed1234

// Four parts, so that each one is quick on a slow machine. Together they read every sample.
const PARTS = [0, 1, 2, 3]
test.each(PARTS)('habit words stay within the counts in made-up samples, part %i', (part) => {
  let state = seed
  const random = () => {
    state = (Math.imul(state, 1_664_525) + 1_013_904_223) | 0
    return (state >>> 0) / 0x1_0000_0000
  }
  const pick = <T,>(values: readonly T[]) => values[Math.floor(random() * values.length)]!
  const states = ['alive', 'dead', 'unclear'] as const
  const split = (rounds: number, matches: number, hits: number): [number, number][] => {
    const n = Math.max(1, Math.min(matches, rounds))
    const sizes = Array.from({ length: n }, (_, i) => Math.floor(rounds / n) + Number(i < rounds % n))
    let left = hits
    return sizes.map((size, i) => {
      const later = sizes.slice(i + 1).reduce((sum, value) => sum + value, 0)
      const used = Math.max(0, Math.min(size, left - later))
      left -= used
      return [used, size] as [number, number]
    })
  }
  const make = (id: number, earlyRounds: number, laterRounds: number, status = pick(states), earlyHits?: number, laterHits?: number, matchCount?: number) => {
    const earlyMatches = matchCount ?? pick([1, rule.EARLY_MATCHES, rule.EARLY_MATCHES + 1])
    const laterMatches = laterRounds ? pick([1, 2, 3]) : 0
    const earlyCount = Math.max(1, earlyRounds)
    const laterRate = status === 'alive' ? rule.OFTEN : status === 'dead' ? rule.GONE : (rule.OFTEN + rule.GONE) / 2
    const earlyUsed = earlyHits ?? Math.ceil(rule.OFTEN * earlyCount / 100)
    const laterUsed = laterHits ?? Math.round(laterRate * laterRounds / 100)
    return habit(split(earlyCount, earlyMatches, earlyUsed), split(laterRounds, laterMatches, laterUsed), {
      id: `made-up-${id}`, team: `Team ${id}`, state: status, range: [0.2, 0.8],
    })
  }

  const samples = [
    make(0, rule.EARLY_ROUNDS, 0, 'alive'),
    make(1, rule.EARLY_ROUNDS + 1, rule.LATER_ROUNDS + 1, 'dead', undefined, undefined, rule.EARLY_MATCHES),
  ]
  for (let i = 2; i < 256; i++) {
    const earlyRounds = pick([rule.EARLY_ROUNDS - 1, rule.EARLY_ROUNDS + 1, rule.ENOUGH - 1, rule.ENOUGH + 1, 1 + Math.floor(random() * rule.ENOUGH * 2)])
    const laterRounds = pick([0, rule.LATER_ROUNDS - 1, rule.LATER_ROUNDS + 1, 1 + Math.floor(random() * rule.LATER_ROUNDS * 2)])
    samples.push(make(i, earlyRounds, laterRounds))
  }
  for (const limit of Object.values(rule)) for (const side of [-1, 1]) {
    samples.push(make(samples.length, Math.max(1, limit + side), rule.LATER_ROUNDS + 1))
  }
  for (const limit of [rule.OFTEN, rule.GONE]) for (const side of [-1, 1]) {
    samples.push(make(samples.length, 100, 100, 'unclear', limit + side, limit + side))
  }

  const base = shipped()
  expect(samples.length).toBeGreaterThanOrEqual(200)
  expect(samples.some(h => smallSample(h))).toBe(true)
  expect(samples.some(h => !smallSample(h))).toBe(true)
  expect(samples.some(h => h.state === 'dead' && !smallSample(h))).toBe(true)
  for (const status of states) expect(samples.some(h => h.later.rounds && h.state === status)).toBe(true)
  for (const [i, h] of samples.entries()) {
    if (i % PARTS.length !== part) continue
    const data = {
      ...base, madeUp: true, habits: [h], ownTeam: h.team, ownHabits: [h.id], ready: [h.id],
      oldNotes: [{ keptBy: 'Made-up coaches', habitId: h.id }], habitMadeUp: { [h.id]: true },
    }
    const html = renderToStaticMarkup(
      <MemoryRouter initialEntries={[`/habits?habit=${h.id}&later=1`]}>
        <Page data={data} />
        <OwnPage data={data} />
      </MemoryRouter>,
    )
    const shown = text(html)
    const list = text(html.match(/<ol class="hb-all">([\s\S]*?)<\/ol>/)?.[1] ?? '')
    const note = text(renderToStaticMarkup(<Verdict
      note={{ team: h.team, map: h.map, side: h.side, ability: h.ability, place: '' }} data={data} onShow={() => {}}
    />))
    const confidence = sure(h, true)
    const notes = oldNotes(data).map(row => row.say)
    const words = [sentence(h, data), ...Object.values(holds(h)), ...confidence, ...notes, note, shown]
    const untestedClaim = /\b(?:proven|still true|still there|would still hold|still do it often|always|never do|never use)\b/i

    if (!h.later.rounds) {
      expect([...words, shown].join(' '), `sample ${i} has no later test`).not.toMatch(untestedClaim)
      expect(shown, `sample ${i} old note has no later test`).not.toMatch(/would still hold|Still true\./i)
    }
    if (smallSample(h)) expect(note, `sample ${i} old note is too weak to be out of date`).not.toMatch(/out of date/)
    if (h.state === 'dead') expect(shown, `sample ${i} did not hold`).not.toMatch(/Practise this|Try this habit|Play as the attackers/)
    if (smallSample(h)) {
      expect(Object.values(holds(h)).join(' '), `sample ${i} status has few rounds`).toMatch(/few rounds|too few rounds/i)
      expect(confidence.join(' '), `sample ${i} confidence text has few rounds`).toMatch(/few rounds|too few rounds/i)
      expect(notes.join(' '), `sample ${i} old note has few rounds`).toMatch(/few rounds|too few rounds/i)
      expect(shown, `sample ${i} page has few rounds`).toMatch(/too few rounds|No later matches yet/i)
      expect(list, `sample ${i} habit list has few rounds`).toMatch(/few rounds|too few rounds/i)
      expect(note, `sample ${i} old note has few rounds`).toMatch(/too few rounds|Not tested yet/i)
    }
    for (const line of words.filter(value => /\d+%/.test(value))) {
      expect(line, `sample ${i} rate has a count`).toContain(rate(h.early))
    }
    if (list.includes('%')) expect(list, `sample ${i} page rate has a count`).toContain(rate(h.early))
  }
})

test('the page before the guess is the same whatever the later matches say', () => {
  const base = shipped()
  const before = (state: 'alive' | 'dead' | 'unclear', hits: number, rounds: number) => {
    const h = habit([[15, 25], [15, 25]], [[hits, rounds]], { id: 'made-up-guess', team: 'Team 1', state, range: [0.4, 0.8] })
    const data = { ...base, madeUp: true, habits: [h], ready: [h.id], habitMadeUp: { [h.id]: true } }
    return renderToStaticMarkup(<MemoryRouter initialEntries={[`/habits?habit=${h.id}`]}><Page data={data} /></MemoryRouter>)
  }
  const held = before('alive', 12, 20)
  expect(text(held)).toContain('Practise this')
  expect(before('dead', 1, 20)).toBe(held)
  expect(before('unclear', 1, 3)).toBe(held)
})
