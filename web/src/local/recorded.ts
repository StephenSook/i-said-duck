import type { Content } from '../content.ts'
import { day } from '../ui/words.ts'
import { apply, SEATS, type Room } from './room.ts'

export type Run = Content['recorded'][number]

export const date = (s: unknown) => typeof s === 'string' && /^[1-9]\d{3}-\d\d-\d\d$/.test(s)
  && Number.isFinite(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s
export const validDates = (run: { consent?: unknown; recordedOn?: unknown }) => date(run.consent) && date(run.recordedOn)

export type RunSource = NonNullable<Room['recordings']>[string]
export const runLabel = (source: Pick<RunSource, 'people' | 'recordedOn'>) => `Recorded run, ${source.people} people, ${day(source.recordedOn)}.`

export function runFacts(source: RunSource, count = source.rounds?.length ?? 1) {
  const seen = source.sawRoundBefore ? 'They saw this round before.' : 'Their first look.'
  return `${runLabel(source)} ${count} ${count === 1 ? 'round' : 'rounds'}. ${seen}${source.practiceGoal ? ' Using the practice goal.' : ''}`
}

export function recordingsForScene(content: Content, sceneId: string) {
  return content.recorded.filter(r => r.sceneId === sceneId && r.people === SEATS.length
    && r.madeUp === content.madeUp && validDates(r))
}

export function matchingRecordings(room: Room) {
  if (room.passing || room.phase !== 'drawing' || room.now.answers.length) return []
  return recordingsForScene(room.content, room.now.sceneId).filter(r => r.wording === room.now.wording)
}

export function recordingFor(room: Room, matches = matchingRecordings(room)) {
  return matches.find(r => r.id === room.now.recordingId) ?? matches[0]
}

export function afterLock(room: Room) {
  if (room.passing || room.phase !== 'drawing' || room.now.answers.length !== SEATS.length) return room
  const result = apply(room, 'coach', { type: 'reveal', roundId: room.now.id }, { now: room.now.sealedAt })
  if ('refused' in result) throw Error(result.refused.why)
  return result.room
}

export const SKIPPED = 'You skipped this one.'
