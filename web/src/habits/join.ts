// What the habit map needs, and the check that every number matches its own rounds.
import type { Count, Habit, HabitAnswer, Point, WeaponView } from '@duck/contracts'
import type { PracticeRecord } from '../content.ts'
import type { World } from '../map/route.ts'
import type { Depth, Permissions } from './depth.ts'
import { examplesFor, type Picks } from '../source/examples.ts'
import { countOf } from './count.ts'

export type Kind = 'device' | 'recon' | 'smoke' | 'stall' | 'flash'
/** `placed` = put down close to the player. `recorded` = the match data has it at all. */
export type AbilityInfo = { ability: string; agent: string; kind: Kind; placed: boolean; recorded: boolean }
/** How often a team used an ability anywhere, out of the rounds where they had its agent. */
export type Tried = { team: string; map: string; side: Habit['side']; agent: string; ability: string; used: Count; tested: boolean }
export type MainPlayer = {
  mainPlayerRounds: number; someoneElseRounds: number; missingMovement?: number
  windows?: { map: string; minCell: number; s0to20: WeaponView['cells']; s20to40: WeaponView['cells'] }
  change?: (Omit<Count, 'series'> & { changed: boolean | null }) | null
}
export type OldNote = { keptBy: string; habitId: string }
export type LandingTest = {
  ability: string; passed: boolean; reason: 'few' | 'coverage' | 'wide' | 'aim' | null
  ring: number | null; held: number | null; casts: number; from: string; to: string
}
export type Landings = {
  tests: LandingTest[]
  looks: (Pick<Tried, 'team' | 'map' | 'side' | 'ability'> & {
    part: 'early' | 'later'; places: { at: Point; count: Count }[]
  })[]
  answers: (Pick<HabitAnswer, 'habitId' | 'ability' | 'agent' | 'window'> & { at: Point; hits: number; throws: number })[]
}
type Exclusions = Record<'early' | 'later', { noAgent: number; tooShort: number }> & { lateSecond: number | null; otherLast?: string | null }
type AnswerGroup = Pick<HabitAnswer, 'habitId' | 'ability' | 'agent' | 'count'> & { window: string; last: string; teams: string[] }

export type HabitData = Picks & {
  landings?: Landings
  lastMatch?: Record<string, { date: string; agentPlayed: boolean }>
  depth?: Depth
  permissions?: Permissions
  recounts?: { madeUp: boolean; earlier: Record<string, string>; leftOut?: Record<string, Exclusions>; answerGroups?: AnswerGroup[] }
  ownTeam?: string
  madeUp: boolean; habits: Habit[]; answers: HabitAnswer[]; weapons: WeaponView[]; mainPlayer: Record<string, MainPlayer>
  habitMadeUp: Record<string, boolean>; weaponsMadeUp: boolean; triedMadeUp: boolean   // what each file says about itself, for the source tags
  worlds: Record<string, World>; abilities: AbilityInfo[]; tried: Tried[]; oldNotes: OldNote[]
  ready: string[]   // ids of habits that have a round to practise
  practice: Files['pond']['scenes']
  estimated?: string[]
}

export type Files = {
  pond: { madeUp: boolean; habits: Habit[]; world: World; scenes: (Pick<PracticeRecord, 'habitId'> & Partial<Pick<PracticeRecord, 'scene' | 'approvedBy' | 'pickedBecause'>>)[] }
  season: Picks & { madeUp: boolean; habits: Habit[]; ownTeam?: string; permissions?: Permissions; lastMatch?: HabitData['lastMatch']; landings?: Landings }
  answers: { madeUp: boolean; answers: HabitAnswer[] }
  weapons: { madeUp: boolean; weapons: WeaponView[]; mainPlayer: Record<string, MainPlayer> }
  tried: { madeUp: boolean; abilities: AbilityInfo[]; tried: Tried[]; oldNotes: OldNote[]; depth?: Depth }
  maps: { madeUp: boolean; maps: World[] }
}

export const same = (a: Count, b: Count) => a.hits === b.hits && a.rounds === b.rounds && a.series === b.series && a.from === b.from && a.to === b.to

/** Puts the files together. A number that differs from its own rounds stops the page, it is never shown. */
export function join({ pond, season, answers, weapons, tried, maps }: Files, recounts?: HabitData['recounts']): HabitData {
  const madeUp = pond.world.madeUp
  if (typeof madeUp !== 'boolean' || [season, answers, weapons, tried, maps, ...maps.maps].some(f => f.madeUp !== madeUp)) throw new Error('The season files do not match.')
  const habits = [...pond.habits, ...season.habits]
  if (season.lastMatch !== undefined) {
    const good = !!season.lastMatch && !Array.isArray(season.lastMatch) && Object.entries(season.lastMatch).every(([id, match]) => {
      const habit = habits.find(h => h.id === id)
      return habit && season.permissions?.dates !== false && Object.keys(match).length === 2 && typeof match.agentPlayed === 'boolean'
        && match.date >= habit.later.to && Number.isFinite(Date.parse(match.date)) && new Date(match.date).toISOString().slice(0, 10) === match.date
    })
    if (!good) throw new Error('The season files do not match.')
  }
  for (const h of habits) {
    if (season.permissions?.singleRounds === false) {
      if (h.boxes.length) throw new Error('Single rounds are off.')
      continue
    }
    if (!same(countOf(h.boxes, 'early'), h.early) || !same(countOf(h.boxes, 'later'), h.later)) throw new Error(`The counts of ${h.id} do not match its rounds.`)
  }
  for (const w of weapons.weapons) {
    const held = w.held.hits
    if (w.bought + w.kept !== held || w.agents.reduce((s, a) => s + a.rounds, 0) !== held) throw new Error(`The ${w.weapon} counts of ${w.team} do not match.`)
  }
  const ready = [...new Set(pond.scenes.map(s => s.habitId))]
  return {
    ...examplesFor(season, habits, ready, false),
    depth: tried.depth, permissions: season.permissions, lastMatch: season.lastMatch, landings: season.landings,
    madeUp, ownTeam: season.ownTeam, recounts: madeUp && recounts?.madeUp ? recounts : undefined,
    habits, answers: answers.answers, weapons: weapons.weapons, mainPlayer: weapons.mainPlayer,
    habitMadeUp: Object.fromEntries([pond, season].flatMap((f) => f.habits.map((h) => [h.id, f.madeUp]))),
    weaponsMadeUp: weapons.madeUp, triedMadeUp: tried.madeUp,
    worlds: Object.fromEntries([pond.world, ...maps.maps].map((w) => [w.name, w])),
    abilities: tried.abilities, tried: tried.tried, oldNotes: tried.oldNotes,
    practice: pond.scenes,
    ready,
    // Scenes have no estimate flag. The builder marks the reason on each estimated round.
    estimated: pond.scenes.filter(s => s.pickedBecause?.endsWith('Entry time estimated.')).map(s => s.habitId),
  }
}
