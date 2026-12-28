import type { Card } from './types.ts'
import { endLine, finalLine } from './lines.ts'
import { expect, it } from 'vitest'

const count = { hits: 2, rounds: 21, series: 2, from: '2030-05-10', to: '2030-06-10' }
const card: Card = { who: 'Seat 1', withWhat: 'a drone', when: 'before we go', skipIf: 'you see it is gone', leftOpen: false, early: count, later: count, others: count }
const PLAN = 'Seat 1 checks it with a drone, before we go. Skip it if you see it is gone.'
const SKIP = 'We rarely saw it set from this spot: 2 of 21 rounds, May 10, 2030 to Jun 10, 2030. Skip this check unless you see it.'
const OPEN = 'Still open: nobody has this job.'

it.each([
  ['alive', false, PLAN], ['unclear', false, PLAN], ['dead', false, SKIP],
  ['alive', true, OPEN], ['unclear', true, OPEN], ['dead', true, SKIP],
] as const)('a habit that is %s, left open %s', (state, leftOpen, line) => {
  expect(endLine({ ...card, leftOpen }, { state, later: count })).toBe(line)
})
it('a plan for the whole team stays, because it sends nobody to check', () => {
  const team = { ...card, who: 'Everyone', withWhat: 'a way around' }
  expect(endLine(team, { state: 'dead', later: count })).toBe(finalLine(team))
  expect(finalLine(team)).toBe('Everybody goes around it before we go unless you see it is gone.')
})
