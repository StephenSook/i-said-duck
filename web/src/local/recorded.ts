import type { Draft, Shown } from '@duck/contracts'
import type { Content, RecordedRound, RecordedSession, SavedArrows } from '../content.ts'
import { joinsPlan } from '@duck/reader'
import { day } from '../ui/words.ts'
import { apply, newRoom, SEATS, type Room } from './room.ts'

type Run = Content['recorded'][number]

const date = (s: unknown) => typeof s === 'string' && /^[1-9]\d{3}-\d\d-\d\d$/.test(s)
  && Number.isFinite(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s
export const validDates = (run: { consent?: unknown; recordedOn?: unknown }) => date(run.consent) && date(run.recordedOn)

export type RunSource = NonNullable<Room['recordings']>[string]
export const runLabel = (source: Pick<RunSource, 'people' | 'recordedOn'>) => `Recorded run, ${source.people} people, ${day(source.recordedOn)}.`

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

function playFive(room: Room, data: Pick<SavedArrows, 'answers' | 'reasons'>) {
  if (data.answers.length !== SEATS.length) throw Error('Missing answers.')
  const roundId = room.now.id
  const tools = { now: room.now.sealedAt }
  for (const { seat, ...draft } of data.answers) {
    if (!SEATS.includes(seat)) throw Error('Unknown seat.')
    const locked = apply(room, seat, { type: 'lock', roundId, draft }, tools)
    if ('refused' in locked) throw Error(locked.refused.why)
    room = locked.room
  }
  if (room.now.answers.length !== SEATS.length) throw Error('Missing seat.')
  for (const { seat, reason } of data.reasons) {
    const said = apply(room, seat, { type: 'reason', roundId, reason }, tools)
    if ('refused' in said) throw Error(said.refused.why)
    room = said.room
  }
  if (room.now.reasons.length !== data.reasons.length) throw Error('Duplicate reason.')
  return afterLock(room)
}

// Rebuild the coach's reading separately. The visitor's seal and finish still belong to their own practice.
export function replayRound(content: Content, round: RecordedRound, index: number) {
  const scene = content.scenes[round.scene]?.scene
  if (!scene?.madeUp || !round.madeUp || !date(round.recordedOn)) throw Error('Missing practice round.')
  const practice = newRoom(content, { sceneId: scene.id })
  const roundId = `round-${index + 1}`
  practice.now.id = roundId
  const { wording, goals, kind } = round
  const sealed = apply(practice, 'coach', { type: 'seal', roundId, wording, goals }, { now: Date.parse(round.recordedOn) })
  if ('refused' in sealed) throw Error(sealed.refused.why)
  sealed.room.now.kind = kind
  return playFive(sealed.room, round).shown[0]!
}

// Load only after a lock or skip. The visitor never gets a seat in this room.
export async function recordedRoom(room: Room, run: Run) {
  if (recordingFor(room) !== run) throw Error('This recording does not match.')
  const data = 'index' in run
    ? ((await import('../source/recorded-answers.json', { with: { type: 'json' } })).default as unknown as (SavedArrows | RecordedSession)[])[run.index]
    : run
  if (!data?.madeUp) throw Error('Missing answers.')
  const { recordedOn, people, sawRoundBefore, group } = run
  const source: RunSource = { recordedOn, people, sawRoundBefore, group }
  if ('rounds' in data) {
    const first = data.rounds[0]
    if (!first || data.group !== group || data.people !== people || data.consent !== run.consent ||
      first.wording !== run.wording || first.recordedOn !== recordedOn || room.content.scenes[first.scene]?.scene.id !== run.sceneId)
      throw Error('This recording does not match.')
    source.rounds = data.rounds.map((round, i) => ({
      group, people, recordedOn: round.recordedOn, sawRoundBefore: round.sawRoundBefore, shown: replayRound(room.content, round, i),
    }))
  }
  const result = playFive(room, 'rounds' in data ? data.rounds[0]! : data)
  return { ...result, recordings: { ...room.recordings, [room.now.id]: source } }
}

export const SKIPPED = 'You skipped this one.'

export function countLine(shown: Shown, mine: Draft | null) {
  if (!mine) return SKIPPED
  // The reader decides what the same plan is: the place, the time, the way in and the ability. No seat moves.
  const { spot, spotLevel } = shown.notes
  const match = shown.reading.groups.find(seats => joinsPlan({ ...mine, seat: 1, roundId: shown.id },
    shown.answers.filter(a => seats.includes(a.seat)), spot, spotLevel))
  const count = match?.length ?? 0
  if (!count) return 'None of the five went this way.'
  return `${['', 'One', 'Two', 'Three', 'Four', 'Five'][count]} of the five went this way too.`
}
