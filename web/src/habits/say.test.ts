import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import * as rule from './rule.ts'
import { boxLine, empty, held, holds, moves, nice, oldNotes, rate, sentence, sure, watchTime, when } from './say.ts'
import { box, habit, shipped } from './testing.ts'
import { check } from './count.ts'

const data = shipped()
const count = (hits: number, rounds: number, series = 2) => ({ hits, rounds, series, from: '2031-03-01', to: '2031-03-05' })

test('watch time rounds the total to the nearest minute', () => {
  expect(watchTime(15)).toBe('under a minute')
  expect(watchTime(48 * 60 + 29)).toBe('48 min')
  expect(watchTime(59 * 60 + 30)).toBe('1 h')
  expect(watchTime(2 * 3600 + 13 * 60 + 30)).toBe('2 h 14 min')
})

test('every empty sentence is a different sentence', () => {
  const T = { team: 'Mugs', map: 'courtyard', side: 'defence' as const, ability: 'shear', agent: 'vyse' }
  const all = (['never', 'few', 'none', 'unrecorded', 'spread', 'unsearched'] as const).map((why) => empty({ why, count: count(0, why === 'few' ? 39 : 40) }, T, data).say)
  expect(all.slice(0, 4)).toEqual([
    'We never saw this in 40 rounds.', 'Too few rounds to say.', 'We have no rounds like that.', 'We found no uses of this ability in the season.',
  ])
  expect(new Set(all).size).toBe(6)
})

test('every empty sentence has a second line that says what we looked at', () => {
  const T = { team: 'Mugs', map: 'courtyard', side: 'defence' as const, ability: 'shear', agent: 'vyse' }
  expect(empty({ why: 'never', count: count(0, 60, 5) }, T, data).more).toMatch(/Mar 1 to Mar 5, 2031, 5 matches/)
  expect(empty({ why: 'few', count: count(1, 12, 1) }, T, data).more).toMatch(/1 of 12 rounds/)
  expect(empty({ why: 'none', count: null }, T, data).more).toMatch(/Mugs/)
  expect(empty({ why: 'unrecorded', count: null }, T, data).more).toMatch(/not mean/)
})

test('when nobody looked for a spot, the page never says that there is none', () => {
  const T = { team: 'Mugs', map: 'courtyard', side: 'defence' as const, ability: 'shear', agent: 'vyse' }
  const few = empty({ why: 'few', count: count(3, 60, 5) }, T, data)
  expect(few.say).toBe('Not enough to find one spot.')
  expect(few.more).toMatch(/3 of 60 rounds.*at least 30 rounds in the first matches, with some uses, and 10 in the later ones\. Mar 1/)
  const thrown = empty({ why: 'unsearched', count: count(8, 60, 5) }, T, data)
  expect(thrown.say).toBe('No standing spot count is available.')
  expect(thrown.more).toMatch(/8 of 60 rounds.*Mar 1 to Mar 5, 2031, 5 matches/)
})

test('no matches says which agent is missing, not that the team never played there', () => {
  const T = { team: 'Acorns', map: 'courtyard', side: 'defence' as const, ability: 'arc-rose' }
  expect(empty({ why: 'none', count: null }, T, data).more).toBe('No count for Acorns with Vyse on Courtyard, defence.')
})

test('with extra filters, a count of one spot is not called a count of the whole ability', () => {
  const habit = data.habits.find((h) => h.team === 'Mugs')!
  const T = { team: 'Mugs', map: 'rooftops', side: 'defence' as const, ability: 'spycam' }
  const { more } = empty({ why: 'few', count: count(0, 22), habit }, T, data)
  expect(more).toBe('Mugs, spycam near Water tank, with these filters: 0 of 22 rounds. Mar 1 to Mar 5, 2031, 2 matches.')
  expect(empty({ why: 'never', count: count(0, 40), habit }, T, data).more).toMatch(/near Water tank, with these filters/)
  expect(empty({ why: 'none', count: null, habit }, T, data).more).toBe('No count for Mugs on Rooftops, defence that fit these filters.')
})

test('alive, unclear and dead each have their own words', () => {
  const words = [
    holds({ ...habit([[15, 25], [15, 25]], [[12, 20]]), state: 'alive' }), holds({ ...habit([[15, 25], [15, 25]], [[5, 20]]), state: 'unclear' }),
    holds({ ...habit([[15, 25], [15, 25]], [[1, 20]]), state: 'dead' }),
  ].map((w) => w.word)
  expect(words).toEqual(['Still there.', 'Not clear.', 'Mostly gone.'])
  // The people who did it may have left, so the page must not say that they still do it.
  const left = holds({ ...habit([[15, 25], [15, 25]], [[12, 20]]), state: 'alive', roster: 'changed' })
  expect(left).toEqual({ word: 'It was still there.', more: 'But the team name or the five players changed. Look again before you plan on it.' })
})

test('who, where and how often, in the right words for placed and for thrown abilities', () => {
  const at = (id: string) => { const h = data.habits.find((x) => x.id === id)!; return sentence(h, data) }
  expect(at('teapots-courtyard-defence-turret')).toBe('Teapots set the turret from near Bakery door.')
  expect(at('anchors-courtyard-defence-nanoswarm')).toMatch(/^Anchors used the nanoswarm from near /)
})

test('a rate always comes with its rounds, dates and matches', () => {
  expect(rate(count(30, 60, 4))).toBe('30 of 60 rounds')
  expect(rate(count(1, 1, 1))).toBe('1 of 1 round')
  expect(rate(count(0, 1284))).toBe('0 of 1,284 rounds')
  expect(when(count(30, 60, 4))).toBe('Mar 1 to Mar 5, 2031, 4 matches')
  expect(when({ ...count(1, 1, 1), to: '2031-03-01' })).toBe('Mar 1, 2031, 1 match')
  expect(when({ ...count(1, 1, 1), from: '2030-12-30' })).toBe('Dec 30, 2030 to Mar 5, 2031, 1 match')
  expect(when({ hits: 0, rounds: 0, series: 0, from: '', to: '' })).toBe('no matches')
})

test('a box says what it knows, and is silent about what it does not', () => {
  const full = boxLine({ ...box({ roundNumber: 7 }), there: true }, 'courtyard', null)
  expect(full.title).toBe('Round 7, Courtyard, against Mugs, Mar 1, 2031')
  const bare = boxLine({ ...box({ roundNumber: null, date: null, opponent: null, weapon: null, comp: [], stood: null, window: null, hit: false }), there: false }, 'courtyard', null)
  expect(bare.title).toBe('Courtyard')
  expect(`${bare.title} ${bare.more.join(' ')}`).not.toMatch(/null|undefined|NaN|against|,\s*$/)
})

test('no video is different from a video that disagreed', () => {
  const lines = sure(habit([[30, 50]], [[1, 20]])).join(' ')
  expect(lines).toContain('No video was checked.')
  expect(lines).not.toContain('0 of 70')
  const h = habit([[30, 50]], [[1, 20]], { boxes: [], byEye: { confirmed: 0, watched: 1 } })
  expect(sure(h).join(' ')).toMatch(/1 of 70 rounds watched by eye\. 0 agreed.*Mar 1 to Mar 2, 2031/)
  expect(sure(h, false).join(' ')).not.toContain('watched')
  h.early.from = h.later.from = ''
  expect(sure(h).join(' ')).toContain('1 round checked on video. 0 agreed.')
  expect(sure(h).join(' ')).not.toContain('1 of 70')
  expect(sure(habit([[30, 50]], [[1, 20]], { byEye: { confirmed: 18, watched: 20 } })).join(' ')).toMatch(/20 of 70 rounds watched by eye\. 18 agreed/)
})

test('positions say how often they were read, and thin habits say why', () => {
  expect(sure(habit([[30, 50]])).join(' ')).toMatch(/about five times a second/)
  expect(sure(habit([[30, 50]], [], { quality: '1hz' })).join(' ')).toMatch(/about once a second/)
  expect(sure(habit([[30, 50]], [], { thin: true })).join(' ')).toMatch(/one match/)
})

test('the main holder is counted and never named', () => {
  const view = data.weapons.find((w) => w.team === 'Mugs')!
  expect(held(view, data)).toBe('We counted one Operator holder per round. One player held it in 23 of 36 rounds. Others accounted for 13.')
  expect(held({ ...view, team: 'Nobody' }, data)).toBeNull()
  expect(moves(view)).toMatch(/^Moved more than 5 metres in 20 of 36 rounds\./)
})

test('an old note is still true, not clear, gone, or has no count', () => {
  const ask = (team: string, map: string, ability: string, place = '') => check({ team, map, side: 'defence', ability, place }, data).word
  expect(ask('Teapots', 'courtyard', 'turret')).toBe('true')
  expect(ask('Teapots', 'courtyard', 'turret', 'Bakery door')).toBe('true')
  expect(ask('Teapots', 'courtyard', 'turret', 'Bins')).toBe('no-count')
  expect(ask('Kettles', 'rooftops', 'alarmbot')).toBe('unclear')
  expect(ask('Lanterns', 'courtyard', 'trapwire')).toBe('gone')
  expect(ask('Acorns', 'courtyard', 'trademark')).toBe('no-count')
})

test('a listed note is hypothetical and names both counts', () => {
  expect(oldNotes(data)[0]).toMatchObject({ keptBy: 'Teapots', say: 'An old note on Lanterns would be out of date: 29 of 48 rounds, then 0 of 12.', madeUp: true })
  for (const h of data.habits) {
    const listed = { ...data, oldNotes: [{ keptBy: 'Teapots', habitId: h.id }] }
    expect(oldNotes(listed)[0]!.say).toMatch(/^An old note on /)
  }
})

test('names from the data become words', () => {
  expect(nice('recon-bolt')).toBe('Recon bolt')
  expect(nice('Alarm box')).toBe('Alarm box')
  expect(nice('불사조 게이밍')).toBe('불사조 게이밍')
  expect(nice('')).toBe('')
})

test('the side sheet uses the same numbers as docs/METHOD.md', () => {
  const method = readFileSync(new URL('../../../docs/METHOD.md', import.meta.url), 'utf8')
  for (const line of [
    `at least ${rule.EARLY_ROUNDS} early rounds, over at least ${rule.EARLY_MATCHES} matches`, `at least ${rule.LATER_ROUNDS} later rounds`,
    `hits in at least ${rule.OFTEN}% of early rounds`, `within ${rule.METRES} metres`, `The later rate is ${rule.GONE}% or less`.replace('The', 'the'),
    `We need ${rule.ANSWER_ROUNDS} rounds in ${rule.ANSWER_MATCHES} matches`, `within ${rule.ANSWER_METRES} metres and aimed within ${rule.ANSWER_DEGREES} degrees`,
    `more than ${rule.MOVED} metres`, `first ${rule.WEAPON_SECONDS} seconds`,
  ]) expect(method).toContain(line)
})

test('a missing position says nothing about use, and a weapon belongs to the round', () => {
  const missing = boxLine({ ...box({ hit: false, stood: null, window: null }), there: false }, 'yard', null)
  expect(missing.more[0]).toBe('No use recorded here.')
  expect(missing.more[1]).toContain('started with vandal')
  const noView = empty({ why: 'few', count: null }, { team: 'Mugs', map: 'yard', side: 'attack', ability: 'Odin' }, data)
  expect(noView.say).toBe('We have no count for this weapon.')
  expect(noView.more).toBe('No Odin count for Mugs on Yard, attack.')
  const spread = empty({ why: 'spread', count: count(40, 40) }, { team: 'Mugs', map: 'yard', side: 'defence', ability: 'turret' }, data)
  expect(spread.say).toBe('No spot passed the habit test.')
  expect(spread.more).toBe('Mugs used the turret in 40 of 40 rounds on Yard, defence. Mar 1 to Mar 5, 2031, 2 matches.')
})
