import type { Count, Habit, HabitAnswer, Point } from '@duck/contracts'

export type Permissions = { dates: boolean; opponents: boolean; singleRounds: boolean; roundPairs: boolean }
export type Follow = { weeks: 2 | 4 | 8 | 12; device: string | null; watched: number; held: number; from: string; to: string }
export type Common = Pick<Habit, 'team' | 'map' | 'side' | 'ability' | 'early' | 'others'> & {
  at: Point; reason: 'less than twice as often'
}
export type Comparison = Pick<HabitAnswer, 'habitId' | 'agent' | 'ability' | 'window'> & {
  with: Count | null; without: Count | null
}
type Spot = { at: Point; hits: number } | null
export type Next = { early: Spot; later: Spot; compared: number; lower: number; excluded: number }
export type NewSpot = Pick<Habit, 'team' | 'map' | 'ability' | 'early' | 'later'> & { side: string; at: Point }
export type Questions = { next?: Record<string, Next>; newSpots?: NewSpot[] }
export type Depth = {
  checks?: Record<string, { moreThanChance: boolean; small: string; large: string; earlier: string }>
  stale?: Follow[]
  common?: Common[]
  comparisons?: Comparison[]
  dropped?: Record<string, number>
  shuffle?: { observed: number; round: number[]; match: number[] }
}
