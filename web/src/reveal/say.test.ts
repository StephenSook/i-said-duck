import type { Answer, Point, Seat, Shown } from '@duck/contracts'
import { readArrows } from '@duck/reader'
import { expect, it } from 'vitest'
import { madeUp } from '../content.ts'
import { lastLine } from '../local/lines.ts'
import { stopsAt } from './replay.ts'
import { cardText, countPlans, goalLine, groupLine, headAt, isLate, openLine, resultLines, spentLine, spotLine, worstFirst, wordLines } from './say.ts'
import { firstLine, ticks, whenLine } from './TimeStrip.tsx'

const spot: Point[] = [{ x: 20, y: 0 }, { x: 26, y: 0 }, { x: 26, y: 6 }, { x: 20, y: 6 }]
const go = (seat: Seat, x: number, y: number, leaveAt = 0): Answer => ({ seat, roundId: 'r', path: [{ x: 2, y: 3 }, { x, y }], leaveAt, stamp: null, endLevel: 0 })
const read = (list: Answer[], entryAt: number) => ({ answers: list, reading: readArrows(list, spot, [], entryAt), entryAt, goals: [] })

it('says who gets there, and why not', () => {
  expect(spotLine(read([go(1, 23, 3), go(2, 2, 30)], 10))).toBe('Only seat 1 gets there in time.')
  expect(spotLine(read([go(1, 23, 3), go(2, 23, 3)], 10))).toBe('Seats 1 and 2 reach the spot in time.')
  expect(spotLine(read([go(1, 2, 30)], 10))).toBe('Nobody goes to that spot.')
  expect(spotLine(read([go(1, 23, 3, 9)], 10))).toBe('Seat 1 reaches the spot after the first attacker goes in.')
  expect(spotLine(read([go(1, 20.1, 3)], 10))).toBe('Too close to call.')
})
it('counts plans with the right word', () => {
  expect(countPlans(read([go(1, 23, 3)], 10).reading)).toBe('1 arrow, 1 plan.')
  expect(countPlans(read([go(1, 23, 3), go(2, 2, 30)], 10).reading)).toBe('2 arrows, 2 plans.')
})
it('never blames a player', () => {
  const r = read([go(1, 2, 30)], 10)
  expect(goalLine({ ...r, goals: [{ who: 'one', how: 'clear-with-ability', grade: 'best' }] })).toContain('The words left this open.')
  expect(openLine(r.reading)).toBe('The spot stays open for 10 s after the first attacker goes in.')
})

it('says who cleared it when the call named another seat, even with every seat holding', () => {
  const goals = [{ who: 'one', how: 'clear-with-ability', grade: 'best' } as const]
  const hold = (seat: Seat, x: number): Answer => ({ seat, roundId: 'r', path: [{ x, y: 3 }], hold: true, leaveAt: 0, stamp: x === 23 ? { ability: 'Drone', at: 0 } : null, endLevel: 0 })
  const answers = [hold(1, 2), hold(3, 23)]
  const round = { answers, reading: readArrows(answers, spot, goals, 10), goals }
  expect(round.reading.arrivals.filter(a => a.cleared).map(a => a.seat)).toEqual([3])
  expect(resultLines({ ...round, wording: 'Seat 1, clear it.' })).toEqual({ title: 'Seat 3 cleared it.', call: 'The words named seat 1. Seat 3 did it.', count: '2 arrows, 2 plans.' })
  for (const wording of ['Seat 3, clear it.', 'Clear it.']) expect(resultLines({ ...round, wording })).toEqual({ title: '2 stayed put.' })
})

const shown = (list: Answer[], entryAt = 10) => ({ ...read(list, entryAt), answers: list })
// Counts of our own, so the made-up content can change without touching these sentences.
const count = (hits: number, rounds: number, from: string, to: string) => ({ hits, rounds, series: 5, from, to })
const counts = { early: count(30, 50, '2030-01-10', '2030-04-10'), later: count(1, 20, '2030-05-10', '2030-06-10'), others: count(20, 400, '2030-01-10', '2030-06-10') }
const habit = { ...madeUp.habits.find((h) => h.state === 'alive')!, ...counts, timing: { buy: 30, s0to20: 0, s20to40: 0, after: 0 } }
const gone = { ...madeUp.habits.find((h) => h.state === 'dead')!, ...counts }

it('three marked cases of arriving late give the exact words', () => {
  // Marked by hand: 18 m at 5.4 m a second is 3.3 s of running. The entry comes at second 10.
  expect(spotLine(read([go(1, 23, 3, 8)], 10))).toBe('Seat 1 reaches the spot after the first attacker goes in.') // there at 11.3
  expect(spotLine(read([go(1, 23, 3, 5)], 10))).toBe('Only seat 1 gets there in time.') // there at 8.3
  expect(spotLine(read([go(1, 14, 3, 0)], 10))).toBe('Nobody goes to that spot.') // stops 6 m short
})
it('says who is there first, and the gaps', () => {
  expect(firstLine(shown([go(1, 23, 3), go(2, 23, 3, 2), go(3, 2, 30)]))).toBe('Seat 1 is there first, at 3 s, 7 s before the first attacker goes in. Seat 2 comes 2 s later.')
  expect(firstLine(shown([go(1, 23, 3, 9)]))).toBe('Seat 1 is there first, at 12 s, 2 s after the first attacker goes in.')
  expect(firstLine(shown([go(1, 23, 3), go(2, 23, 4)]))).toContain('Seats 1 and 2 reach the spot together')
  expect(firstLine(shown([go(3, 2, 30)]))).toBe('Nobody reaches the spot.')
})
it('gives one tick for each answer, at the second they reach the spot or stop', () => {
  expect(ticks(shown([go(1, 2, 30), go(2, 23, 3)])).map((t) => [t.seat, Math.round(t.at), t.there])).toEqual([[2, 3, true], [1, 5, false]])
})
it('says when they set it, with the count and the dates', () => {
  expect(whenLine(habit)).toBe('They set the alarm box before the round started in 30 of 50 rounds, Jan 10, 2030 to Apr 10, 2030. 2 patches, 0.1 to 0.2.')
  expect(whenLine({ ...habit, timing: { buy: 1, s0to20: 2, s20to40: 9, after: 3 } })).toContain('between second 20 and second 40 in 9 of 50 rounds')
})
it('an ability used where the habit has gone is spent, in those words', () => {
  const used = { ...go(2, 23, 3), stamp: { ability: 'Drone', at: 0.9 } }
  expect(spentLine({ ...read([used], 10), habit: gone })).toBe('Seat 2 used an ability here. It was spent where this habit has stopped.')
  expect(spentLine({ ...read([used, { ...used, seat: 3 }], 10), habit: gone })).toBe('Seats 2 and 3 used abilities here. They were spent where this habit has stopped.')
  expect(spentLine({ ...read([used], 10), habit })).toBeNull()
  expect(spentLine({ ...read([go(1, 23, 3)], 10), habit: gone })).toBeNull()
})
it('counts seats without guessing who shared them or who saw the round', () => {
  const three = { answers: [go(1, 23, 3), go(3, 23, 3), go(5, 23, 3)] }
  expect(groupLine({ answers: [] }, false, false)).toBe('Nobody answered. 1 live round.')
  expect(groupLine({ answers: [] }, true, true)).toBe('Nobody answered. 1 round alone. You saw this round before.')
  expect(groupLine({ answers: [] }, false, true)).toContain('This browser has shown this round before.')
  expect(groupLine(three, false, false)).toBe('3 seats answered. 1 live round. We do not know how many people played or who saw it before.')
  expect(groupLine(three, false, true)).toContain('This browser has shown this round before.')
  expect(groupLine(three, true, false)).toBe('1 person alone. 3 seats answered. 1 round. Your first look in this session.')
  expect(groupLine({ answers: [...three.answers, go(2, 23, 3), go(4, 23, 3)] }, true, true)).toBe('1 person alone. All five are you. 1 round. You saw this round before.')
})
it('lists the widest split first, and does not change the list it was given', () => {
  const one = read([go(1, 23, 3), go(2, 23, 3)], 10)
  const three = read([go(1, 23, 3), go(2, 2, 30), go(3, 40, 3)], 10)
  const list = [one, three]
  expect(worstFirst(list)).toEqual([three, one])
  expect(list).toEqual([one, three])
})
it('nobody answered is said as it is', () => expect(countPlans(read([], 10).reading)).toBe('Nobody answered.'))
it('the text for a team chat keeps every date, says it is made up, and is not for the match', () => {
  const card = { who: 'Seat 2', withWhat: 'a drone', when: 'first', skipIf: 'you see it is gone', leftOpen: false, early: gone.early, later: gone.later, others: gone.others }
  const text = cardText(lastLine(card, gone, read([], 10)), card, { habit: gone, answers: [go(2, 23, 3)], scene: madeUp.scenes[0]!.scene })
  expect(text.split('\n')).toEqual([
    'The Swans on Pondside, defence. For the day before, not for the match.',
    'Counted in made-up rounds',
    'We rarely saw it set from this spot: 1 of 20 rounds, May 10, 2030 to Jun 10, 2030. Skip this check unless you see it.',
    '1 seat answered. 1 live round. We do not know how many people played or who saw it before.',
    'Answers from seats',
    'Our plan was: Seat 2 checks it with a drone, first. Skip it if you see it is gone.',
    'Counted in made-up rounds',
    'Early: The Swans set the alarm box here in 30 of 50 rounds, Jan 10, 2030 to Apr 10, 2030. 2 patches, 0.1 to 0.2',
    'Later: The Swans set the alarm box here in 1 of 20 rounds, May 10, 2030 to Jun 10, 2030',
    'Other teams: 20 of 400 rounds, Jan 10, 2030 to Jun 10, 2030', 'Made-up teams, map and counts.',
  ])
})
it('the text for a team chat tags a line the coach wrote as answered, and counts from matches as that', () => {
  const card = { who: 'Seat 2', withWhat: 'a drone', when: 'first', skipIf: 'you see it is gone', leftOpen: false, early: gone.early, later: gone.later, others: gone.others }
  const alive = { ...gone, state: 'alive' as const }
  const text = cardText(lastLine(card, alive, read([], 10)), card, { habit: alive, answers: [go(2, 23, 3)], scene: { ...madeUp.scenes[0]!.scene, madeUp: false } }, true).split('\n')
  expect(text.slice(1, 3)).toEqual(['Answered by you', 'Seat 2 checks it with a drone, first. Skip it if you see it is gone.'])
  expect(text[3]).toContain('1 person alone. 1 seat answered. 1 round.')
  expect(text[4]).toBe('Counted in matches')
  expect(text.join('\n')).not.toMatch(/[Mm]ade-up/)
})

it('a screen reader hears arrows, because one person may have drawn them all', () => {
  const r = read([go(1, 23, 3), go(2, 23, 3), go(3, 2, 40)], 10)
  expect(`${countPlans(r.reading)} ${spotLine(r)}`).toBe('3 arrows, 2 plans. Seats 1 and 2 reach the spot in time.')
  const one = read([go(1, 2, 40)], 10)
  expect(`${countPlans(one.reading)} ${spotLine(one)}`).toBe('1 arrow, 1 plan. Nobody goes to that spot.')
})
it('late means the right place after the entry, and never when somebody was there in time or it is too close to call', () => {
  expect(isLate(read([go(1, 23, 3, 9)], 5))).toBe(true)
  expect(isLate(read([go(1, 23, 3)], 10))).toBe(false)
  expect(isLate(read([go(1, 2, 40)], 5))).toBe(false)
})
it('the time beside an arrowhead is when they get there, and for an arrow that only runs through the spot, when it stops', () => {
  const [ends, through] = [go(1, 23, 3), go(2, 60, 3)]
  const s = { ...read([ends, through], 10), notes: { spot } as never }
  const reached = (seat: number) => s.reading.arrivals.find((a) => a.seat === seat)!.at!
  expect(headAt(s, ends)).toBe(reached(1))
  expect(headAt(s, through)).toBeGreaterThan(reached(2) + 3)
})

it('the strip shows entry before the stop, even for a path that ends inside', () => {
  const [ends, through] = [go(1, 23, 3), go(2, 60, 3)]
  const strip = ticks(read([ends, through], 10))
  expect(stopsAt(ends)).toBeGreaterThan(strip[0]!.at)
  expect(stopsAt(through)).toBeGreaterThan(strip[1]!.at + 3)
})

it('names all seats tied for first without picking a winner', () => {
  expect(firstLine(shown([go(3, 23, 3), go(1, 23, 3), go(2, 23, 3, 2)]))).toBe(
    'Seats 1 and 3 reach the spot together, at 3 s, 7 s before the first attacker goes in. Seat 2 comes 2 s later.',
  )
})

it('uses the real gap when close arrivals round to different seconds', () => {
  expect(firstLine(shown([go(1, 23, 3), go(2, 23, 3, 0.3)], 3.6))).toBe(
    'Seat 1 is there first, at 3 s, less than 1 s before the first attacker goes in. Seat 2 comes less than 1 s later.',
  )
})

it('says who took each word this way and who chose a move', () => {
  const reason = (word: string, basis: 'chose-it' | 'took-it-this-way') => ({ word, basis })
  const answers = [1, 2, 3, 4].map(seat => ({ seat })) as Parameters<typeof wordLines>[0]['answers']
  expect(wordLines({ answers, reasons: [
    { seat: 3, reason: reason('Clear', 'took-it-this-way') }, { seat: 1, reason: reason('clear', 'took-it-this-way') },
    { seat: 2, reason: reason('clear', 'chose-it') }, { seat: 4, reason: reason('somebody', 'chose-it') },
    { seat: 5, reason: reason('clear', 'chose-it') },
  ] })).toEqual(['"clear": Seats 1 and 3 took it this way. Seat 2 chose this move.', '"somebody": Seat 4 chose this move.'])
  expect(wordLines({ answers, reasons: [] })).toEqual([])
})
it('a drone at the very edge of its reach never sounds certain', () => {
  // The spot starts at x = 20 and a drone finds things within 3 m. 17 is the edge.
  const cast = (seat: Seat, x: number, ability: string): Answer => ({ ...go(seat, x, 3), stamp: { ability, at: 1 } })
  const goals: Shown['goals'] = [{ who: 'one', how: 'clear-with-ability', grade: 'best' }]
  const drawn = (x: number) => {
    const answers = [cast(1, x, 'Drone'), cast(2, 18.5, 'Smoke'), cast(3, 18.5, 'Smoke')]
    return { answers, reading: readArrows(answers, spot, goals, 10), entryAt: 10, goals, notes: { spot, spotLevel: 0 }, habit: gone } as unknown as Shown
  }
  const edge = drawn(17), clear = drawn(18.5)
  expect(edge.reading.sure).toBe(true)
  expect(spotLine(edge)).toBe('Too close to call.')
  expect(openLine(edge.reading, edge)).toBe('')
  expect(spentLine(edge)).toBeNull()
  expect(openLine(clear.reading, clear)).toMatch(/^The spot /)
  expect(spentLine(clear)).toContain('spent where this habit has stopped')
})
