// The rounds a live room may use. Never one from the public solo path, because its answers are public.
import type { Habit, SceneRecord } from '@duck/contracts'
import madeUp from '../rounds/made-up.json' with { type: 'json' }

export type Rounds = { habits: Habit[]; scenes: SceneRecord[] }

export function forRooms(all: Rounds): Rounds {
  const scenes = all.scenes.filter((s) => s.use === 'room')
  return { scenes, habits: all.habits.filter((h) => scenes.some((s) => s.habitId === h.id)) }
}
export const MADE_UP = forRooms(madeUp as unknown as Rounds)
