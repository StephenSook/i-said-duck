import type { Shown } from '@duck/contracts'
import { roomEnd } from '@duck/contracts/lines'
import { expect, it } from 'vitest'
import table from '../../../content/made-up/card-goals.json'
import { madeUp } from '../content.ts'
import { cardText } from '../reveal/say.ts'
import { GOALS } from '../ui/words.ts'
import { cardJob, goalResult, planFault, playerLine, teamPlans } from './lines.ts'
import { apply, newRoom, recordOf, SEATS } from './room.ts'
import { roomLine } from './useSeen.ts'

it.each(table.live)('explains $raw only with the reveal and keeps the room correction once', row => {
  expect(table.madeUp).toBe(true)
  const shown = table.shown as unknown as Shown
  const { early, later, others } = shown.habit
  const card = { ...row.card, early, later, others }
  const view = { card, line: row.raw }
  expect(roomLine(view)).toBe(row.raw)
  expect(roomLine(view, shown)).toBe(row.line)
  const corrected = { ...shown, coachReading: [] }
  const line = roomEnd(card, corrected)
  expect(line).toContain('The coach read it this way. Nobody cleared it.')
  expect(roomLine({ card, line })).toBe(line)
  expect(roomLine({ card, line }, corrected)).toBe(line)
  expect(SEATS.map(s => playerLine(s, card, shown, madeUp.world.places))).toEqual(row.mine)
  const text = cardText(row.line, card, shown)
  expect(text).toContain(row.line)
  expect(text).not.toContain(row.raw)
})

it.each(table.solo)('chooses the card for $goals with $count answers and $first', row => {
  const room = newRoom(madeUp, { revealAfter: 0 })
  room.phase = 'drawing'
  room.now.goals = row.goals.map(how => GOALS.find(g => g.goal.how === how)!.goal)
  const { scene } = recordOf(room)
  for (const seat of SEATS.slice(0, row.count)) {
    const { x, y, level } = scene.players.find(p => p.seat === seat)!
    const hold = seat !== 1 || row.first === 'stay'
    const clear = row.first === 'clear'
    const path = hold ? [{ x, y }] : madeUp.places[scene.id]!.find(p => p.name === (clear ? 'The corner' : 'Back yard'))!.routeFrom[seat]
    room.now.answers.push({ seat, roundId: room.now.id, path, ...(hold && { hold }), endLevel: level, leaveAt: 0,
      stamp: clear ? { ability: 'Drone', at: 1 } : null })
  }
  const result = apply(room, 'coach', { type: 'reveal', roundId: room.now.id }, { now: 1 })
  if ('refused' in result) throw Error(result.refused.why)
  const shown = result.room.shown[0]!
  const { team } = goalResult(shown)
  expect(team ? teamPlans[team].withWhat : null).toBe(row.team)
  for (const { card } of table.live) {
    const valid = !!team && (card.who !== 'Everyone' || row.team === card.withWhat)
    expect(planFault({ ...card, type: 'finish', roundId: shown.id }, shown) === null).toBe(valid)
    if (valid) expect(cardJob(team, { who: 'seat 2', withWhat: 'a drone' }, card.who !== 'Everyone'))
      .toEqual({ who: card.who, withWhat: card.withWhat })
  }
})
