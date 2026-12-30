import { recordingsForScene, rewrites, runLabel, type Run, type RunSource } from './recordings.ts'
import { apply, SEATS, type Room } from './room.ts'
export { date, validDates, recordingsForScene, rewrites, runLabel, type Run, type RunSource } from './recordings.ts'

export function runFacts(source: RunSource, count = source.count ?? source.rounds?.length ?? 1) {
  const seen = source.sawRoundBefore ? 'They saw this round before.' : 'Their first look.'
  return `${runLabel(source)} ${count} ${count === 1 ? 'round' : 'rounds'}. ${seen}${source.practiceGoal ? ' Using the practice goal.' : ''}`
}

export function matchingRecordings(room: Room): Run[] {
  if (room.passing || room.phase !== 'drawing' || room.now.answers.length) return []
  const runs = room.shown.length || room.now.prior ? rewrites(room) : recordingsForScene(room.content, room.now.sceneId)
  return runs.filter(r => r.wording === room.now.wording && r.kind === room.now.kind)
}

export function recordingFor(room: Room, matches = matchingRecordings(room)) {
  return room.now.recordingId ? matches.find(r => r.id === room.now.recordingId) : matches[0]
}

export function afterLock(room: Room) {
  if (room.passing || room.phase !== 'drawing' || room.now.answers.length !== SEATS.length) return room
  const result = apply(room, 'coach', { type: 'reveal', roundId: room.now.id }, { now: room.now.sealedAt })
  if ('refused' in result) throw Error(result.refused.why)
  return result.room
}

export const SKIPPED = 'You skipped this one.'
