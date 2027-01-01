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
export type NewSpot = Pick<Habit, 'team' | 'map' | 'side' | 'ability' | 'early' | 'later'> & { at: Point }
export type Call = NewSpot & { low: number; plain: number }
export type Score = { ours: number; plain: number; tried: number; from: string; to: string }
/** With a list of calls, the score is for that list. `season` is every team we counted. */
export type Picks = Score & { short: number; empty: number; calls?: Call[]; season?: Score }
export type After = Record<'won' | 'lost', Record<'early' | 'later', Count | null>>
export type HabitCheck = {
  moreThanChance: boolean; small: string; large: string; earlier: string
  smallLater?: Count; largeLater?: Count
  teamTries?: number; tries?: number; sameEvent?: boolean; wider?: Count | null
  watch?: { early: number; later: number }
  full?: Record<'early' | 'later' | 'others', Count | null>
  after?: After
}
export type Stand = NewSpot & Pick<Habit, 'agent' | 'others' | 'state'> &
  Pick<HabitCheck, 'moreThanChance' | 'small' | 'large' | 'earlier'>
export type Depth = {
  stands?: Stand[]
  standTries?: Record<Habit['side'], number>
  picks?: Picks
  next?: Record<string, Next>
  newSpots?: NewSpot[]
  checks?: Record<string, HabitCheck>
  stale?: Follow[]
  common?: Common[]
  comparisons?: Comparison[]
  dropped?: Record<string, number>
  shuffle?: { observed: number; round: number[]; match: number[] }
}
