// Keep the original export for the synchronous routes. The source owns the whole selection.
import { selected } from './source/index.ts'
import type { Goal, Habit, Place, RecordedRun, SceneRecord } from '@duck/contracts'
import habits from '../../content/made-up/habits.json' with { type: 'json' }
import places from '../../content/made-up/places.json' with { type: 'json' }
import scenes from '../../content/made-up/scenes.json' with { type: 'json' }
import index from './source/recordings.json' with { type: 'json' }
import world from '../../content/made-up/world.json' with { type: 'json' }
import type { World } from './map/route.ts'

export type Recording = RecordedRun & { consent: string; group?: string }
export type Listing = Omit<Recording, 'answers' | 'reasons'> & { index: number }
export type Header = Omit<Listing, 'id' | 'index' | 'sceneId'> & { scene: number }
export type SavedArrows = { madeUp: true; answers: Omit<RecordedRun['answers'][number], 'roundId'>[]; reasons: RecordedRun['reasons'] }

// Solo files can name a reviewer that the live room contract does not carry.
export type PracticeRecord = Omit<SceneRecord, 'approvedBy'> & { approvedBy: SceneRecord['approvedBy'] | 'agent' | 'person' }

export function approval(record?: { approvedBy?: string | null; pickedBecause?: string }) {
  if (!record) return ''
  if (record.approvedBy === 'agent' || /approved by an AI agent/i.test(record.pickedBecause ?? '')) return 'An AI agent judged these rounds alike enough to compare. No person has checked them.'
  if (record.approvedBy === 'coach') return 'A coach approved this pair.'
  if (record.approvedBy === 'person') return 'A person approved this pair.'
  return '' // an old file does not say, so we do not either
}

export type RecordedRound = SavedArrows & Omit<Header, 'group' | 'consent' | 'people'> & { goals: Goal[] }
export type RecordedSession = { madeUp: true; group: string; people: number; consent: string; rounds: RecordedRound[] }
type InlineSession = Omit<Listing, 'index'> & RecordedSession

export type Content = { madeUp: boolean; world: World; habits: Habit[]; scenes: PracticeRecord[]; places: Record<string, Place[]>; recorded: (Listing | Recording | InlineSession)[] }

export type Released = Pick<Content, 'habits' | 'scenes' | 'places'> & { madeUp: true }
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

export const madeUp: Content = selected?.content ?? sample

export function exampleFor(examples: Content[], habitId?: string | null, sceneId?: string) {
  return examples.find(c => c.scenes.some(r => sceneId ? r.scene.id === sceneId : r.habitId === habitId)) ?? madeUp
}
