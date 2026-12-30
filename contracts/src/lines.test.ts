import type { Card, Reading, Seat, Shown } from './types.ts'
import { readArrows } from '@duck/reader'
import constants from '../constants.json' with { type: 'json' }
import { cardCaption, ourLine, spotLine } from '../../web/src/reveal/say.ts'
import { clearedSeats, goalResult, coachNote, endLine, finalLine } from './lines.ts'
import { expect, it } from 'vitest'

const count = { hits: 2, rounds: 21, series: 2, from: '2030-05-10', to: '2030-06-10' }
const card: Card = { who: 'Seat 1', withWhat: 'a drone', when: 'before we go', skipIf: 'you see it is gone', leftOpen: false, early: count, later: count, others: count }
const OPEN = 'Still open: nobody has this job.'
const PLAN = 'Seat 1 checks it with a drone, before we go. Skip it if you see it is gone.'
const SKIP = 'We rarely saw it set from this spot: 2 of 21 rounds, May 10, 2030 to Jun 10, 2030. Skip this check unless you see it.'

it.each([
  ['alive', false, PLAN], ['unclear', false, PLAN], ['dead', false, SKIP],
  ['alive', true, OPEN], ['unclear', true, OPEN], ['dead', true, `${OPEN} ${SKIP}`],
] as const)('a habit that is %s, left open %s', (state, leftOpen, line) => {
  expect(endLine({ ...card, leftOpen }, { state, later: count })).toBe(line)
})
it('a plan for the whole team stays, because it sends nobody to check', () => {
  const team = { ...card, who: 'Everyone', withWhat: 'a way around' }
  expect(endLine(team, { state: 'dead', later: count })).toBe(finalLine(team))
  expect(finalLine(team)).toBe('Everybody goes around it before we go unless you see it is gone.')
})

it('a correction is told in the same words by the room and by the card in solo', () => {
  const said = (coachReading: Shown['coachReading'], sure: boolean, cleared: Seat[]) => {
    const reading: Reading = { owner: 'nobody', seats: [], usedAbility: [], arrivals: ([1, 2, 3] as const).map((seat) => ({ seat, at: 1, cleared: cleared.includes(seat) })), groups: [], uncoveredFor: 0, goalsMet: [], sure }
    const shown = { reading, answers: [], habit: {}, scene: {}, ...(coachReading && { coachReading }) } as unknown as Shown
    expect(coachNote(shown)).toBe(coachReading ? cardCaption(shown, false).split('\n').slice(0, 2).join(' ') : '')
    return coachNote(shown)
  }
  for (const hers of [undefined, [], [2], [1, 3], [1, 2, 3], 'unsure'] as Shown['coachReading'][]) for (const sure of [true, false]) for (const ours of [[], [1], [1, 2], [1, 2, 3]] as Seat[][]) said(hers, sure, ours)
  expect(said([2], true, [])).toBe('The coach read it this way. Seat 2 cleared it. Our reading was that nobody cleared it.')
  expect(said('unsure', false, [])).toBe('The coach read it this way. The coach cannot tell. Our reading was too close to call.')
})

function device(...tools: string[]) {
  const answers = ([1, 2, 3, 4, 5] as const).map(seat => {
    const ability = seat === 2 ? tools[0] : seat === 4 ? tools[1] : undefined
    return { seat, roundId: 'made-up', leaveAt: 0, endLevel: 0, path: [{ x: seat, y: 0 }], stamp: ability ? { ability, at: 1 } : null }
  })
  const reading: Reading = {
    owner: 'nobody', seats: [], usedAbility: answers.filter(a => a.stamp).map(a => a.seat),
    arrivals: answers.map(a => ({ seat: a.seat, at: null, cleared: !!a.stamp })),
    groups: [], uncoveredFor: 0, sure: true, goalsMet: [tools.length === 1],
  }
  const goals: Shown['goals'] = [{ how: 'clear-with-ability', who: 'one', grade: 'best' }]
  return { madeUp: true, answers, reading, goals, habit: { ability: 'Trapwire' } }
}

it.each([
  [['Drone'], [2], true], [['Smoke'], [], false], [['Flash'], [], false],
  [['Smoke', 'Drone'], [4], true], [['Drone', 'Drone'], [2, 4], false],
  [['Smoke', 'Flash'], [], false],
] as const)('counts only timely drones in %j', (tools, seats, met) => {
  const s = device(...tools)
  expect(clearedSeats(s)).toEqual(seats)
  expect(goalResult(s)).toMatchObject({ status: met ? 'met' : 'missed', canAssign: met })
  s.goals[0]!.who = 'any'
  expect(goalResult(s).canAssign).toBe(seats.length > 0)
  if (!seats.length) expect(goalResult(s).reason).toBe(tools.length > 1
    ? 'Seats 2 and 4 use a smoke or a flash. Neither finds the trapwire.'
    : `Seat 2 uses a ${tools[0].toLowerCase()}. A ${tools[0].toLowerCase()} does not find the trapwire.`)
  else expect(goalResult(s).reason).toBeUndefined()
})

it('keeps the reading without answers and gives the coach the last word', () => {
  const smoke = device('Smoke')
  const { reading, goals } = smoke
  expect(clearedSeats({ reading })).toEqual([2])
  expect(goalResult({ reading, goals }).canAssign).toBe(true)
  expect(goalResult({ ...smoke, answers: [] }).canAssign).toBe(false)
  const corrected = { ...smoke, coachReading: [2] as Seat[] }
  expect(clearedSeats(corrected)).toEqual([2])
  expect(goalResult(corrected)).toEqual({ status: 'met', canAssign: true })
  expect(coachNote(corrected)).toContain('Our reading was that nobody cleared it.')
  const late = device('Drone')
  late.reading.arrivals[1]!.cleared = false
  expect(goalResult(late)).toEqual({ status: 'missed', canAssign: false })
})

it.each(['ignore', 'go-around'] as const)('smoke still breaks %s', how => {
  const s = device('Smoke')
  s.goals[0]!.how = how
  s.reading.goalsMet = [false]
  expect(goalResult(s)).toEqual({ status: 'missed', canAssign: false })
})

function casts(x: number, others: string[], who: 'one' | 'any' = 'one', leaveAt = 0) {
  const notes = { spot: [{ x: 10, y: 0 }, { x: 16, y: 0 }, { x: 16, y: 6 }, { x: 10, y: 6 }], spotLevel: 1 }
  const goals: Shown['goals'] = [{ how: 'clear-with-ability', who, grade: 'best' }]
  const answers = ['Drone', ...others].map((ability, i) => {
    const end = i ? 8.5 : x
    return { seat: ([1, 2, 3] as const)[i]!, roundId: 'made-up', leaveAt: i ? 0 : leaveAt, endLevel: 1,
      path: [{ x: end - constants.runSpeed, y: 3 }, { x: end, y: 3 }], stamp: { ability, at: 1 } }
  })
  const entryAt = 2
  const reading = readArrows(answers, notes.spot, goals, entryAt, { spotLevel: notes.spotLevel })
  expect(reading.sure).toBe(true)
  return { madeUp: true, answers, goals, reading, notes, entryAt }
}

it('two steady smokes cannot hide a drone at either side of the reach limit', () => {
  for (const x of [7.1, 7, 6.9]) {
    const s = casts(x, ['Smoke', 'Smoke'])
    expect(goalResult(s).status).toBe('uncertain')
    expect(spotLine(s)).toBe('Too close to call.')
    expect(goalResult({ ...s, coachReading: [1] }).status).toBe('met')
    expect(coachNote({ ...s, coachReading: [] })).toContain('Our reading was too close to call.')
    expect(ourLine({ ...s, coachReading: [] })).toBe('Our reading was too close to call.')
    expect(goalResult({ answers: s.answers, reading: s.reading, goals: s.goals }).status).toBe(x >= 7 ? 'met' : 'missed')
  }
  expect(goalResult(casts(6.9, ['Smoke'], 'any')).status).toBe('uncertain')
})

it('a smoke with no drone keeps its reason, even when who stands there is close', () => {
  const s = casts(8.5, [])
  s.answers[0]!.stamp = { ability: 'Smoke', at: 1 }
  const reason = 'Seat 1 uses a smoke. A smoke does not find the alarmbot.'
  const habit = { ability: 'Alarmbot' }
  expect(goalResult({ ...s, habit })).toMatchObject({ status: 'missed', reason })
  expect(goalResult({ ...s, habit, reading: { ...s.reading, sure: false } })).toMatchObject({ status: 'uncertain', reason })
})

it('one steady drone still clears beside one or two steady smokes', () => {
  expect(goalResult(casts(8.5, ['Smoke', 'Smoke'])).status).toBe('met')
  expect(goalResult(casts(8.5, ['Smoke'])).status).toBe('met')
  expect(goalResult(casts(8 - 5e-10, ['Smoke', 'Smoke'])).status).toBe('met')
})

it('a second borderline drone changes one but not any', () => {
  expect(goalResult(casts(7, ['Drone'], 'any')).status).toBe('met')
  expect(goalResult(casts(7, ['Drone', 'Smoke'])).status).toBe('uncertain')
})

it('only the spot moves, even right at the deadline', () => {
  expect(goalResult(casts(8.5, ['Smoke', 'Smoke'], 'one', 1)).status).toBe('met')
  expect(goalResult(casts(7, ['Smoke', 'Smoke'], 'one', 1 + 1e-10)).status).toBe('missed')
})
