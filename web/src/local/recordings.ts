import { words } from '@duck/contracts/words'
import type { Content } from '../content.ts'
import { day } from '../ui/words.ts'
import type { Room } from './room.ts'
import { SEATS } from './setup.ts'

export const date = (s: unknown) => typeof s === 'string' && /^[1-9]\d{3}-\d\d-\d\d$/.test(s)
  && Number.isFinite(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s
export const validDates = (run: { consent?: unknown; recordedOn?: unknown }) => date(run.consent) && date(run.recordedOn)

export type RunSource = NonNullable<Room['recordings']>[string]
export const runLabel = (source: Pick<RunSource, 'people' | 'recordedOn'>) => `Recorded run, ${source.people} people, ${day(source.recordedOn)}.`

export function recordingsForScene(content: Content, sceneId: string) {
  return content.recorded.filter(r => r.sceneId === sceneId && r.people === SEATS.length
    && r.madeUp === content.madeUp && validDates(r))
}

/** The recorded sentence that shares the most words with what somebody typed. Ties keep the file order. */
export function closest<T extends { wording: string }>(typed: string, recorded: T[]): T | null {
  const mine = new Set(words(typed))
  const score = (r: T) => {
    const theirs = new Set(words(r.wording))
    const shared = [...mine].filter((w) => theirs.has(w)).length
    return shared / Math.max(1, mine.size + theirs.size - shared)
  }
  const best = recorded.reduce<T | null>((b, r) => (b && score(b) >= score(r) ? b : r), null)
  return best && score(best) > 0 ? best : null
}
