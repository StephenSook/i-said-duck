import { expect, it } from 'vitest'
import { madeUp } from '../content.ts'
import { nice } from '../habits/say.ts'
import { habitLine } from './habitLine.ts'
import { dates, readable, share } from './words.ts'

it('every habit sentence carries its count and dates', () => {
  expect(madeUp.habits.length).toBeGreaterThan(2)
  for (const h of madeUp.habits) expect(habitLine(h)).toMatch(/\d+ of \d+ rounds, \w+ \d+, \d{4} to \w+ \d+, \d{4}\./)
})
it('counts in the made-up habits match their boxes', () => {
  for (const h of madeUp.habits) for (const part of ['early', 'later'] as const) {
    const boxes = h.boxes.filter((b) => b.part === part)
    expect(boxes.length).toBe(h[part].rounds)
    expect(boxes.filter((b) => b.hit).length).toBe(h[part].hits)
  }
})
it('dates read like dates, wherever they sit in a sentence, and the day never slips by a time zone', () => {
  expect(readable('Set here in 30 of 50 rounds, 2030-01-10 to 2030-04-01.')).toBe('Set here in 30 of 50 rounds, Jan 10, 2030 to Apr 1, 2030.')
  expect(readable('No date here. Code 12-34.')).toBe('No date here. Code 12-34.')
  const count = { hits: 3, rounds: 10, series: 2, from: '2030-12-31', to: '2031-01-01' }
  expect(`${share(count)}, ${dates(count)}`).toBe('3 of 10 rounds, Dec 31, 2030 to Jan 1, 2031')
  expect(dates({ ...count, to: count.from })).toBe('Dec 31, 2030')
})

it('only calls an unclear count too small below ten later rounds', () => {
  const h = { ...madeUp.habits[0]!, state: 'unclear' as const }
  const say = (hits: number, rounds: number) => habitLine({ ...h, later: { ...h.later, hits, rounds } })
  expect(say(2, 9)).toMatch(/^Too few rounds to say/)
  expect(say(3, 10)).toContain('Not clear. They do it less than before, but not rarely. 3 of 10 rounds')
  const high = { ...h, later: { ...h.later, hits: 5, rounds: 10 }, others: { ...h.others, hits: 3, rounds: 10 } }
  expect(habitLine(high)).toContain('Not clear. They still do it often, but less than twice as often as other teams.')
  expect(habitLine(high)).toContain(share(high.others) + ', ' + dates(high.others))
})
it('a habit that is still there says how often other teams do it, and says nothing when nobody counted them', () => {
  const h = { ...madeUp.habits[0]!, state: 'alive' as const }
  expect(habitLine(h)).toMatch(/ Other teams set it in \d+ of \d+ rounds, /)
  expect(habitLine(h)).toContain(share(h.others) + ', ' + dates(h.others))
  expect(habitLine({ ...h, others: { ...h.others, hits: 0, rounds: 0 } })).not.toContain('Other teams')
})
it('an ability that the game writes its own way keeps that name', () => {
  expect(['frag-ment', 'flash-drive', 'zero-point', 'recon-bolt', 'The Geese'].map(nice)).toEqual(['FRAG/ment', 'FLASH/drive', 'ZERO/point', 'Recon bolt', 'The Geese'])
})
