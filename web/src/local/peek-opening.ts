import type { Habit, Point } from '@duck/contracts'
import { inSpot } from '@duck/reader'
import { inWorld, type World } from '../map/route.ts'

export const MAX_OPENING_ROUNDS = 6

export type Picture = { players: Point[]; device: Point | null }
export type OpeningData = {
  habitId: string
  rounds: (Picture & { date: string; match: string; roundNumber: number })[]
}

/** Never skip a miss or an unidentified round to get to a later picture. */
export function readOpening(data: OpeningData, habits: Habit[], world: World): OpeningData {
  const habit = habits.find(h => h.id === data.habitId)
  if (!habit || data.rounds.length > Math.min(MAX_OPENING_ROUNDS, habit.early.rounds)) throw Error('Invalid opening.')
  const boxes = habit.boxes.filter(b => b.part === 'early').sort((a, b) =>
    (a.date ?? '').localeCompare(b.date ?? '') || Number(a.match.slice(1)) - Number(b.match.slice(1)) ||
    (a.roundNumber ?? 0) - (b.roundNumber ?? 0))
  const rounds = boxes.slice(0, data.rounds.length).map(box => {
    const picture = data.rounds.find(r => r.match === box.match && r.date === box.date && r.roundNumber === box.roundNumber)
    if (!picture) throw Error('Missing opening round.')
    const { players, device } = picture
    if (!players.every(p => inWorld(p, world)) || (device && !inWorld(device, world))) throw Error('Opening point outside the map.')
    if ((device !== null && inSpot(device, habit.spot, 0)) !== box.hit) throw Error('Device does not match the round.')
    return picture
  })
  return { habitId: data.habitId, rounds }
}
