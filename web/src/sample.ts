import type { Content, Header } from './content.ts'
import habits from '../../content/made-up/habits.json' with { type: 'json' }
import places from '../../content/made-up/places.json' with { type: 'json' }
import scenes from '../../content/made-up/scenes.json' with { type: 'json' }
import index from './source/recordings.json' with { type: 'json' }
import world from '../../content/made-up/world.json' with { type: 'json' }

export const sample = {
  madeUp: habits.madeUp, world, habits: habits.habits, scenes, places,
  recorded: (index as unknown as Header[]).map(({ scene, ...info }, index) => ({
    ...info, sceneId: scenes[scene]!.scene.id, id: String(index), index,
  })),
} as unknown as Content
