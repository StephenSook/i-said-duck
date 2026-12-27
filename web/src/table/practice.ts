import constants from '@duck/contracts/constants.json'
import type { Answer, Shown } from '@duck/contracts'
import { readArrows } from '@duck/reader'
import { madeUp } from '../content.ts'
import { SEATS } from '../local/room.ts'

export const record = madeUp.scenes[0]!
export const places = madeUp.places[record.scene.id]!

// This local exercise accepts only explicit choices. No stored or simulated replies.
export function practice(data: FormData): Shown {
  const { scene, spot, entryAt, habitId } = record
  const habit = madeUp.habits.find(h => h.id === habitId)!
  const answers: Answer[] = SEATS.map(seat => {
    const choice = data.get('place' + seat)
    const place = places.find(p => p.name === choice)
    const player = scene.players.find(p => p.seat === seat)!
    if (!place && choice !== 'Stay here') throw new Error('Choose a place for every seat.')
    return {
      seat, roundId: scene.id, stamp: null,
      ...(place ? { leaveAt: Number(data.get('leave' + seat)) } : { hold: true as const, leaveAt: 0 }),
      endLevel: place?.level ?? player.level,
      path: place?.routeFrom[seat] ?? [{ x: player.x, y: player.y }],
    }
  })
  return {
    id: scene.id, scene, habit, answers, entryAt, roundEndsAt: entryAt + constants.openWindow, kind: 'first',
    notes: { habitId, text: '', early: habit.early, spot, spotLevel: habit.spotLevel },
    wording: 'Cover the corner before we go in.',
    sealHash: '', sealedAt: new Date().toISOString(), salt: '', goals: [], reasons: [],
    seats: SEATS.map(seat => ({ seat, state: 'answered' })),
    reading: readArrows(answers, spot, [], entryAt, { spotLevel: record.spotLevel ?? habit.spotLevel }),
  }
}
