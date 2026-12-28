import type { Card, Reading, Seat, Shown } from './types.ts'
import { cardCaption } from '../../web/src/reveal/say.ts'
import { coachNote, endLine, finalLine } from './lines.ts'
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
