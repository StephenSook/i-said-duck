import { sameWords, words } from '@duck/contracts/words'
import type { Content } from '../content.ts'
import { day } from '../ui/words.ts'
import type { Room } from './room.ts'
import { baseline, SEATS } from './setup.ts'

export const date = (s: unknown) => typeof s === 'string' && /^[1-9]\d{3}-\d\d-\d\d$/.test(s)
  && Number.isFinite(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s
export const validDates = (run: { consent?: unknown; recordedOn?: unknown }) => date(run.consent) && date(run.recordedOn)

export type RunSource = NonNullable<Room['recordings']>[string]
export const runLabel = (source: Pick<RunSource, 'people' | 'recordedOn'>) => `Recorded run, ${source.people} people, ${day(source.recordedOn)}.`

export function recordingsForScene(content: Content, sceneId: string) {
  return content.recorded.filter(r => r.sceneId === sceneId && r.people === SEATS.length
    && r.madeUp === content.madeUp && validDates(r))
}

export type Run = Content['recorded'][number] & { position?: number; follows?: string }

export const kindOf = (base: string | undefined, wording: string): Run['kind'] =>
  !base ? 'first' : sameWords(base, wording) ? 'same-words' : 'new-words'

function laterRuns(room: Room, group: string): Run[] {
  const used = Object.values(room.recordings ?? {})
  return room.content.recorded.flatMap<Run>(run => {
    if (run.group !== group || run.people !== SEATS.length || run.madeUp !== room.content.madeUp || !validDates(run)) return []
    const later = 'rounds' in run ? run.rounds.slice(1) : 'index' in run
      ? run.later ?? used.find(s => s.key === run.id)?.later : undefined
    return later?.flatMap(({ scene, madeUp, wording, kind, recordedOn, sawRoundBefore }, i) => {
      const id = run.id + '.' + (i + 2)
      const follows = i ? run.id + '.' + (i + 1) : run.id
      const sceneId = room.content.scenes[scene]?.scene.id
      if (!sceneId || madeUp !== run.madeUp || !validDates({ recordedOn, consent: run.consent })) return []
      return [{ ...run, id, follows, position: i + 1, sceneId, wording, kind, recordedOn, sawRoundBefore }]
    }) ?? []
  })
}

export function rewrites(room: Room): Run[] {
  const prior = room.now.prior
  const previous = room.shown.at(-1)
  const group = prior ? room.content.recorded.find(r => r.id === prior[0])?.group
    : previous && room.recordings?.[previous.id]?.group
  if (room.passing || !group) return []
  const runs = laterRuns(room, group)
  const used = prior ?? Object.values(room.recordings ?? {}).map(s => s.key)
  const base = prior ? prior.map(id => room.content.recorded.find(r => r.id === id) ?? runs.find(r => r.id === id))
    .findLast(r => r && r.kind !== 'same-words') : baseline(room.shown)
  const next = (r: Run) => r.follows === used.at(-1)
  // Some groups retried the original scene. Pick that scene before drawing, never swap it under a drawing.
  return runs.filter(r => !used.includes(r.id) && r.kind === kindOf(base?.wording, r.wording) &&
    (r.sceneId === room.now.sceneId || (room.phase === 'writing' && next(r) && r.sceneId === previous?.scene.id)))
    .sort((a, b) => Number(next(b)) - Number(next(a)))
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
