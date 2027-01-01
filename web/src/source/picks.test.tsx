import { renderToStaticMarkup } from 'react-dom/server' // eslint-disable-line no-restricted-imports -- inspect the closed section
import { expect, test } from 'vitest'
import { SeasonEvidence } from '../habits/Evidence.tsx'
import type { Call } from '../habits/depth.ts'
import { confidence, groups } from '../habits/picks.ts'
import { habit, soloFiles } from '../habits/testing.ts'
import { seasonOf } from './season.ts'

test('made-up calls agree with the score, and older totals still load', () => {
  const docs = soloFiles(false)
  const score = docs.tried.depth!.picks!
  expect(score.calls).toHaveLength(score.tried)
  expect(seasonOf(docs).data.depth!.picks).toEqual(score)
  for (const change of [{ tried: score.tried + 1 }, { ours: score.ours - 1 }, { plain: score.plain - 1 },
    { from: '2030-01-01' }, { to: '2032-01-01' }]) {
    docs.tried.depth!.picks = { ...score, ...change }
    expect(() => seasonOf(docs)).toThrow(/totals do not match the calls/)
  }
  docs.tried.depth!.picks = score
  delete score.calls
  const { data } = seasonOf(docs)
  const html = renderToStaticMarkup(<SeasonEvidence data={data} />)
  expect(html).toContain('Our pick got')
  expect(html).not.toContain('surest')
})

test('a short list keeps the score of the whole season beside it', () => {
  const docs = soloFiles(false)
  const score = docs.tried.depth!.picks!
  const season = { ours: score.ours + 4, plain: score.plain + 3, tried: score.tried + 10, from: '2030-01-01', to: '2032-01-01' }
  docs.tried.depth!.picks = { ...score, season }
  const html = renderToStaticMarkup(<SeasonEvidence data={seasonOf(docs).data} />).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ')
  expect(html).toMatch(new RegExp(`Every team we counted .*Our pick got ${season.ours} of ${season.tried}.*Only the teams in this list .*Our pick got ${score.ours} of ${score.tried}`))
  for (const change of [{ tried: score.tried + 9 }, { ours: score.ours - 1 }, { plain: season.tried + 1 },
    { from: '2031-12-31' }, { to: '2030-06-01' }, { team: 'extra' }]) {
    docs.tried.depth!.picks = { ...score, season: { ...season, ...change } }
    expect(() => seasonOf(docs), JSON.stringify(change)).toThrow()
  }
})

test('the closed list starts with eight misses and links only to the same spot', () => {
  const { data } = seasonOf(soloFiles(false))
  const score = data.depth!.picks!
  const render = () => renderToStaticMarkup(<SeasonEvidence data={data} />)
  const html = render()
  expect(html).toMatch(/<details><summary[^>]*>Did our first pick come true\?/)
  expect(html).toContain('Show all ' + score.tried)
  const rows = html.match(/<li\b[^>]*>.*?<\/li>/g)!.filter(row => row.includes('We were'))
  expect(rows).toHaveLength(8)
  expect(rows.every(row => row.includes('did not'))).toBe(true)
  expect(rows[0]).toContain('/habits?habit=lanterns-courtyard-defence-trapwire&amp;later=1')
  const first = score.calls![0]!
  first.at = { x: 1, y: 1 }
  expect(render()).not.toContain('/habits?habit=lanterns-courtyard-defence-trapwire')
  data.habits = []
  expect(render()).not.toContain('/habits?habit=')
})

test('reject bad counts, dates, spots, identities and extra fields', () => {
  const docs = soloFiles(false)
  const calls = docs.tried.depth!.picks!.calls!
  const c = calls[0]!
  for (const wrong of [
    { low: -0.1 }, { low: 1.01 }, { plain: c.later.rounds + 1 }, { player: 'extra' },
    { at: { x: 999, y: 999 } }, { at: { x: 1.5, y: 1 } }, { ability: 'Drone' },
    { team: 'Unknown' }, { map: 'Unknown' }, { side: 'both' }, calls[1]!,
    { early: { ...c.early, hits: c.early.rounds + 1 } }, { early: { ...c.early, series: 1 } },
    { early: { ...c.early, to: '2032-01-01' } }, { later: { ...c.later, rounds: 9 } },
    { early: { ...c.early, from: '', to: '' } }, { later: { ...c.later, hits: -1 } },
  ]) {
    calls[0] = { ...c, ...wrong } as Call
    expect(() => seasonOf(docs), JSON.stringify(wrong)).toThrow()
  }
})

test('fixed early groups can do worse when surer, and only the list moves misses up', () => {
  const h = habit([[15, 20], [15, 20]], [[4, 10]])
  const call = (low: number, i: number): Call => ({
    team: 'Pots ' + i, map: h.map, side: h.side, ability: h.ability, at: { x: 10, y: 10 },
    low, early: h.early, later: h.later, plain: 0,
  })
  const calls = Array.from({ length: 29 }, (_, i) => call(i < 9 ? 0.399 : i < 19 ? 0.4 : 0.6, i))
  const picks = { calls, ours: calls.length, tried: calls.length, plain: 0, short: 0, empty: 0, from: h.later.from, to: h.later.to }
  const data = { ...seasonOf(soloFiles(false)).data, habits: [h], depth: { picks } }
  const render = () => renderToStaticMarkup(<SeasonEvidence data={data} />).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ')
  const last = calls.at(-1)!
  last.team = h.team
  last.early = { ...h.early, hits: 30, rounds: 30 }
  const before = structuredClone(calls)
  expect(groups(calls).map(g => [g.label, g.n, g.won])).toEqual([['surest', 10, 10], ['sure', 10, 10], ['less sure', 9, 9]])
  expect(groups(calls)[2]!.rates).toBeNull()
  expect(render()).toContain('10 of 10 came true')
  last.later = { ...h.later, hits: 3, rounds: 20 }
  picks.ours--
  const words = render()
  expect(calls.map(confidence)).toEqual(before.map(confidence))
  expect(groups(calls).map(g => g.won)).toEqual([9, 10, 9])
  expect(words).toMatch(/surest.*9 of 10 came true.*78%.*300 of 390 rounds.*Mar 1 to Mar 2, 2031.*35%.*39 of 110 rounds.*Mar 3, 2031.*10 of 10 came true/)
  expect(words).toMatch(/9 calls.*Too few calls/)
  expect(words).toMatch(/Teapots.*did not.*30 of 30 rounds.*3 of 20 rounds.*Pots 0.*came true.*Show all 29/)
  expect(words).not.toContain('Pots 7')
  expect(calls.map(({ team, low }) => [team, low])).toEqual(before.map(({ team, low }) => [team, low]))
})
