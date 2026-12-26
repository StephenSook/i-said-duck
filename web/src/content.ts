// The made-up world that ships with the site. Match data never comes through here.
import type { Habit, Place, SceneRecord } from '@duck/contracts'
import habits from '../../content/made-up/habits.json'
import places from '../../content/made-up/places.json'
import scenes from '../../content/made-up/scenes.json'
import world from '../../content/made-up/world.json'
import type { World } from './map/route.ts'

export type Content = { world: World; habits: Habit[]; scenes: SceneRecord[]; places: Record<string, Place[]> }

export const madeUp = {
  world, habits: habits.habits, scenes, places,
} as unknown as Content
