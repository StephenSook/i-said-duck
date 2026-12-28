import type { Answer, Goal, Seat, Shown } from '@duck/contracts'
import { readArrows } from '@duck/reader'
import type { Content } from '../content.ts'
import { SEATS } from '../local/room.ts'

// The table and the idle example both use five explicit choices and the same reader.
export function practice(data: FormData, content: Content, record = content.scenes[0]!, job?: { seat: Seat; ability: string; goal: Goal }): Shown {
  const { scene, spot, spotLevel, entryAt, roundEndsAt, habitId } = record
  const habit = content.habits.find(h => h.id === habitId)!
  const goals = job ? [job.goal] : []
  const answers: Answer[] = SEATS.map(seat => {
    const choice = data.get('place' + seat)
    const place = content.places[scene.id]!.find(p => p.name === choice)
    const player = scene.players.find(p => p.seat === seat)!
    if (!place && choice !== 'Stay here') throw new Error('Choose a place for every seat.')
    return {
      seat, roundId: scene.id, stamp: seat === job?.seat ? { ability: job.ability, at: 1 } : null,
      ...(place ? { leaveAt: Number(data.get('leave' + seat)) } : { hold: true as const, leaveAt: 0 }),
      endLevel: place?.level ?? player.level,
      path: place?.routeFrom[seat] ?? [{ x: player.x, y: player.y }],
    }
  })
  return {
    id: scene.id, scene, roundEndsAt, habit, answers, entryAt, kind: 'first',
    notes: { habitId, text: '', early: habit.early, spot, spotLevel },
    wording: 'Cover the spot before we go in.',
    sealHash: '', sealedAt: new Date().toISOString(), salt: '', goals, reasons: [],
    seats: SEATS.map(seat => ({ seat, state: 'answered' })),
    reading: readArrows(answers, spot, goals, entryAt, { spotLevel: spotLevel ?? habit.spotLevel }),
  }
}
