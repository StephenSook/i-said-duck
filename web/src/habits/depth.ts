import type { Count, Habit, HabitAnswer, Point } from '@duck/contracts'

export type Permissions = { dates: boolean; opponents: boolean; singleRounds: boolean; roundPairs: boolean }
export type Follow = { weeks: 2 | 4 | 8 | 12; device: string | null; watched: number; held: number; from: string; to: string }
export type Common = Pick<Habit, 'team' | 'map' | 'side' | 'ability' | 'early' | 'others'> & {
  at: Point; reason: 'less than twice as often'
}
export type Comparison = Pick<HabitAnswer, 'habitId' | 'agent' | 'ability' | 'window'> & {
  with: Count | null; without: Count | null
}
export type Depth = {
  checks?: Record<string, { moreThanChance: boolean; small: string; large: string; earlier: string }>
  stale?: Follow[]
  common?: Common[]
  comparisons?: Comparison[]
  dropped?: Record<string, number>
  shuffle?: { observed: number; round: number[]; match: number[] }
}
