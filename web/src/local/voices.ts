import type { Voice } from '../content.ts'
import type { Run } from './recordings.ts'
import clips from '../source/voices.json' with { type: 'json' }

export const voices = clips as (Voice & {
  madeUp: true; index: number; round: number; group: string; wording: string; recordedOn: string
})[]

export function voiceFor(run: Run, position = run.position ?? 0, part = { wording: run.wording, recordedOn: run.recordedOn }): Voice | undefined {
  if (!run.madeUp) return
  if ('rounds' in run) return run.rounds[position]?.voice
  if ('index' in run) return voices.find(v => v.madeUp && v.index === run.index && v.round === position + 1 &&
    v.group === run.group && v.wording === part.wording && v.recordedOn === part.recordedOn)
}
