// The one door for everything the habit map shows. Real numbers come in here later, with the same types.
import type { Count, Habit, HabitAnswer, SceneRecord, WeaponView } from '@duck/contracts'
import answersUrl from '../../../content/made-up/answers.json?url&no-inline'
import mapsUrl from '../../../content/made-up/maps.json?url&no-inline'
import seasonUrl from '../../../content/made-up/season/habits.json?url&no-inline'
import triedUrl from '../../../content/made-up/tried.json?url&no-inline'
import weaponsUrl from '../../../content/made-up/weapons.json?url&no-inline'
import { madeUp } from '../content.ts'
import type { World } from '../map/route.ts'
import { countOf } from './count.ts'

export type Kind = 'device' | 'recon' | 'smoke' | 'stall' | 'flash'
/** `placed` = put down close to the player. `recorded` = the match data has it at all. */
export type AbilityInfo = { ability: string; agent: string; kind: Kind; placed: boolean; recorded: boolean }
/** How often a team used an ability anywhere, out of the rounds where they had its agent. */
export type Tried = { team: string; map: string; side: Habit['side']; agent: string; ability: string; used: Count; tested: boolean }
export type MainPlayer = { mainPlayerRounds: number; someoneElseRounds: number }
export type OldNote = { keptBy: string; habitId: string }

export type HabitData = {
  madeUp: boolean; habits: Habit[]; answers: HabitAnswer[]; weapons: WeaponView[]; mainPlayer: Record<string, MainPlayer>
  worlds: Record<string, World>; abilities: AbilityInfo[]; tried: Tried[]; oldNotes: OldNote[]
  ready: string[]   // ids of habits that have a round to practise
}

export type Files = {
  pond: { habits: Habit[]; world: World; scenes: Pick<SceneRecord, 'habitId'>[] }
  season: { madeUp: boolean; habits: Habit[] }
  answers: { madeUp: boolean; answers: HabitAnswer[] }
  weapons: { madeUp: boolean; weapons: WeaponView[]; mainPlayer: Record<string, MainPlayer> }
  tried: { madeUp: boolean; abilities: AbilityInfo[]; tried: Tried[]; oldNotes: OldNote[] }
  maps: { madeUp: boolean; maps: World[] }
}

const same = (a: Count, b: Count) => a.hits === b.hits && a.rounds === b.rounds && a.series === b.series && a.from === b.from && a.to === b.to

/** Puts the files together. A number that differs from its own rounds stops the page, it is never shown. */
export function join({ pond, season, answers, weapons, tried, maps }: Files): HabitData {
  const habits = [...pond.habits, ...season.habits]
  for (const h of habits) {
    if (!same(countOf(h.boxes, 'early'), h.early) || !same(countOf(h.boxes, 'later'), h.later)) throw new Error(`The counts of ${h.id} do not match its rounds.`)
  }
  for (const w of weapons.weapons) {
    const held = w.held.hits
    if (w.bought + w.kept !== held || w.agents.reduce((s, a) => s + a.rounds, 0) !== held) throw new Error(`The ${w.weapon} counts of ${w.team} do not match.`)
  }
  return {
    madeUp: [pond.world, season, answers, weapons, tried, maps].every((f) => f.madeUp === true),
    habits, answers: answers.answers, weapons: weapons.weapons, mainPlayer: weapons.mainPlayer,
    worlds: Object.fromEntries([pond.world, ...maps.maps].map((w) => [w.name, w])),
    abilities: tried.abilities, tried: tried.tried, oldNotes: tried.oldNotes,
    ready: [...new Set(pond.scenes.map((s) => s.habitId))],
  }
}

async function get<T>(url: string, signal?: AbortSignal): Promise<T> {
  const answer = await fetch(url, { signal })
  if (!answer.ok) throw new Error(`The server said ${answer.status}.`)
  return answer.json() as Promise<T>
}

export async function loadHabits(signal?: AbortSignal): Promise<HabitData> {
  const [season, answers, weapons, tried, maps] = await Promise.all([
    get<Files['season']>(seasonUrl, signal), get<Files['answers']>(answersUrl, signal), get<Files['weapons']>(weaponsUrl, signal),
    get<Files['tried']>(triedUrl, signal), get<Files['maps']>(mapsUrl, signal),
  ])
  return join({ pond: madeUp, season, answers, weapons, tried, maps })
}
