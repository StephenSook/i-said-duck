// The rounds a live room may use. Never one from the public solo path, because its answers are public.
import type { Habit, SceneRecord } from '@duck/contracts'
import madeUp from '../../content/made-up/room-rounds.json' with { type: 'json' }
import before from '../rounds/made-up.json' with { type: 'json' }

/** `retired` rounds are never offered. They are only there for a room that opened while they were in use. */
export type Rounds = { habits: Habit[]; scenes: SceneRecord[]; retired?: SceneRecord[] }

export function forRooms(all: Rounds): Rounds {
  const scenes = all.scenes.filter((s) => s.use === 'room')
  return { scenes, habits: all.habits.filter((h) => scenes.some((s) => s.habitId === h.id)) }
}
const RETIRED = forRooms(before as unknown as Rounds)
const NEW = forRooms(madeUp as unknown as Rounds)
/** The coach's page offers the first one unless she picks another. As before, that is one that ends on "Skip this check". */
const FIRST = 'drill-puffins'
export const MADE_UP: Rounds = { scenes: NEW.scenes, habits: NEW.habits.toSorted((a, b) => Number(b.id === FIRST) - Number(a.id === FIRST)), retired: RETIRED.scenes }
/** Every round a finished room may hold, for the tool that turns one into a recording. */
export const PLAYED: Rounds = { habits: [...MADE_UP.habits, ...RETIRED.habits], scenes: [...MADE_UP.scenes, ...RETIRED.scenes] }
