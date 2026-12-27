// Keep the original export for the synchronous routes. The source owns the whole selection.
import { selected } from './source/index.ts'
import type { Habit, Place, RecordedRun, SceneRecord } from '@duck/contracts'
import habits from '../../content/made-up/habits.json' with { type: 'json' }
import places from '../../content/made-up/places.json' with { type: 'json' }
import scenes from '../../content/made-up/scenes.json' with { type: 'json' }
import { world } from './ground.ts'
import type { World } from './map/route.ts'

export type Content = { madeUp: boolean; world: World; habits: Habit[]; scenes: SceneRecord[]; places: Record<string, Place[]>; recorded: RecordedRun[] }

export const madeUp: Content = selected?.content ?? {
  madeUp: habits.madeUp, world, habits: habits.habits, scenes, places,
  recorded: [], // nobody has answered these rounds yet
} as unknown as Content
