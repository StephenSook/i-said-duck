// Keep the original export for the synchronous routes. The source owns the whole selection.
import { selected } from './source/index.ts'
import type { Goal, Habit, Place, RecordedRun, SceneRecord, Shown } from '@duck/contracts'
import { headers, listings, sample } from './sample.ts'
import type { World } from './map/route.ts'

export type Recording = RecordedRun & Pick<Shown, 'feelCount'> & { consent: string; group?: string }
export type RoundHeader = Pick<Recording, 'madeUp' | 'wording' | 'kind' | 'recordedOn' | 'sawRoundBefore'> & { scene: number }
export type Listing = Omit<Recording, 'answers' | 'reasons' | 'feelCount'> & { index: number; later?: RoundHeader[] }
export type Header = Omit<Listing, 'id' | 'index' | 'sceneId'> & { scene: number }
export type SavedArrows = Pick<Shown, 'feelCount'> & { madeUp: true; answers: Omit<RecordedRun['answers'][number], 'roundId'>[]; reasons: RecordedRun['reasons'] }

// Solo files can carry an opening goal and extra reviewer choices.
export type PracticeRecord = Omit<SceneRecord, 'approvedBy'> & {
  approvedBy: SceneRecord['approvedBy'] | 'agent' | 'person'
  goal?: Goal['how']
}

export function approval(record?: { approvedBy?: string | null; pickedBecause?: string }) {
  if (!record) return ''
  if (record.approvedBy === 'agent' || /approved by an AI agent/i.test(record.pickedBecause ?? '')) return 'An AI agent judged these rounds alike enough to compare. No person has checked them.'
  if (record.approvedBy === 'coach') return 'A coach approved this pair.'
  if (record.approvedBy === 'person') return 'A person approved this pair.'
  return '' // an old file does not say, so we do not either
}

export type Voice = { file: string; consent: string; caption?: string }
export type RecordedRound = SavedArrows & RoundHeader & { goals: Goal[]; voice?: Voice }
export type RecordedSession = { madeUp: true; group: string; people: number; consent: string; rounds: RecordedRound[] }
type InlineSession = Omit<Listing, 'index'> & RecordedSession

export type Content = { madeUp: boolean; world: World; habits: Habit[]; scenes: PracticeRecord[]; places: Record<string, Place[]>; recorded: (Listing | Recording | InlineSession)[] }

export type Released = Pick<Content, 'habits' | 'scenes' | 'places'> & { madeUp: true }
export { headers, listings, sample }
export const madeUp: Content = selected?.content ?? sample

export function exampleFor(examples: Content[], habitId?: string | null, sceneId?: string) {
  return examples.find(c => c.scenes.some(r => sceneId ? r.scene.id === sceneId : r.habitId === habitId)) ?? madeUp
}
