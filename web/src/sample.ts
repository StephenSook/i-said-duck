import type { Content, Header, PracticeRecord } from './content.ts'
import habits from '../../content/made-up/habits.json' with { type: 'json' }
import places from '../../content/made-up/places.json' with { type: 'json' }
import scenes from '../../content/made-up/scenes.json' with { type: 'json' }
import index from './source/recordings.json' with { type: 'json' }
import world from '../../content/made-up/world.json' with { type: 'json' }

export const headers = index as unknown as Header[]

export function listings(records: PracticeRecord[], runs: Header[]) {
  return runs.flatMap(({ scene, ...info }, index) => {
    const record = records[scene]
    return record ? [{ ...info, sceneId: record.scene.id, id: String(index), index }] : []
  })
}

export const sample = {
  madeUp: habits.madeUp, world, habits: habits.habits, scenes, places,
  recorded: listings(scenes as unknown as PracticeRecord[], headers),
} as unknown as Content
