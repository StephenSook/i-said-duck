import type { Seat } from '@duck/contracts'
import { expect, it } from 'vitest'
import sample from '../../../content/made-up/coach-reads.json'
import { madeUp } from '../content.ts'
import { cardText, coachCredit, extraWalkers, goalLine, ourLine, resultTitle, spotResult } from '../reveal/say.ts'
import { GOALS } from '../ui/words.ts'
import { goalResult, lastLine } from './lines.ts'
import { apply, newRoom, readRound, recordOf, SEATS } from './room.ts'

it.each(sample.cases)('shares the phone result for $title with $count answers', row => {
  expect(sample.madeUp).toBe(true)
  const room = newRoom(madeUp, { revealAfter: 0 })
  const { now } = room
  room.phase = 'drawing'
  now.wording = sample.words
  now.goals = [GOALS[row.ignore ? 2 : 0]!.goal]
  const { scene } = recordOf(room)
  for (const seat of SEATS.slice(0, row.count)) {
    const { x, y, level } = scene.players.find(p => p.seat === seat)!
    const path = seat === 1 ? madeUp.places[scene.id]!.find(p => p.name === 'The corner')!.routeFrom[seat] : [{ x, y }]
    now.answers.push({ seat, roundId: now.id, path, endLevel: level, leaveAt: 0, ...(seat !== 1 && { hold: true }),
      stamp: seat === 1 && row.drone ? { ability: 'Drone', at: 1 } : null })
  }
  const step = apply(room, 'coach', { type: 'reveal', roundId: now.id }, { now: 1 })
  if ('refused' in step) throw Error(step.refused.why)
  const shown = readRound(step.room, now.id, (row.seats as Seat[] | null) ?? 'unsure').shown[0]!
  expect(coachCredit).toBe(sample.credit)
  expect(resultTitle(shown)).toBe(row.title)
  expect(spotResult(shown).word).toBe(row.spot)
  expect(ourLine({ reading: shown.reading })).toBe(row.ours)
  // The website spells out both seats. The phone example still names just the first.
  expect(goalLine(shown)).toBe(row.goal.replace('The call named Seat 1.', 'The words named seat 1. Seat 2 did it.'))
  expect(extraWalkers(shown)).toBe(row.walkers)
  const { canAssign, team } = goalResult(shown)
  expect(canAssign).toBe(row.assign)
  const { early, later, others } = shown.habit
  const card = { early, later, others, leftOpen: !canAssign, who: team ? 'Everyone' : 'Seat 2',
    withWhat: team ? 'no ability here' : 'a drone', when: team ? 'when we go in' : 'before anyone goes in',
    skipIf: team ? 'they move it' : 'you see it is not there' }
  const line = lastLine(card, shown.habit, shown)
  expect(line).toBe(row.line)
  expect(cardText(line, card, shown, true)).toContain(sample.credit + ' ' + row.title + '\n' + row.ours)
})
