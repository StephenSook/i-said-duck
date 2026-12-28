import type { Draft, Shown } from '@duck/contracts'
import type { Content, RecordedRound, RecordedSession, SavedArrows } from '../content.ts'
import { joinsPlan } from '@duck/reader'
import { day, GOALS } from '../ui/words.ts'
import { apply, newRoom, SEATS, type Room } from './room.ts'

type Run = Content['recorded'][number]

const date = (s: unknown) => typeof s === 'string' && /^[1-9]\d{3}-\d\d-\d\d$/.test(s)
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

export type Playback = { world: Content['world']; rounds: NonNullable<RunSource['rounds']> }

async function loadRecording(content: Content, run: Run) {
  const data = 'index' in run
    ? ((await import('../source/recorded-answers.json', { with: { type: 'json' } })).default as unknown as (SavedArrows | RecordedSession)[])[run.index]
    : run
  if (!data?.madeUp) throw Error('Missing answers.')
  const { recordedOn, people, sawRoundBefore, group } = run
  const source = { recordedOn, people, sawRoundBefore, group, practiceGoal: !('rounds' in data) }
  // Old files kept only arrows. Use the same practice goal on every screen.
  const tries: RecordedRound[] = 'rounds' in data ? data.rounds : [{
    madeUp: data.madeUp, answers: data.answers, reasons: data.reasons, scene: content.scenes.findIndex(s => s.scene.id === run.sceneId),
    wording: run.wording, kind: run.kind, recordedOn, sawRoundBefore, goals: [GOALS[0]!.goal],
  }]
  const first = tries[0]
  if (!first || first.sawRoundBefore !== sawRoundBefore || first.wording !== run.wording || first.recordedOn !== recordedOn ||
    content.scenes[first.scene]?.scene.id !== run.sceneId ||
    ('rounds' in data && (data.group !== group || data.people !== people || data.consent !== run.consent)))
    throw Error('This recording does not match.')
  const rounds = tries.map((round, i) => ({
    ...source, recordedOn: round.recordedOn, sawRoundBefore: round.sawRoundBefore, shown: replayRound(content, round, i),
  }))
  return { first, source: { ...source, rounds } }
}

// Load only after a lock or skip. The visitor never gets a seat in this room.
export async function recordedRoom(room: Room, run: Run) {
  if (recordingFor(room) !== run) throw Error('This recording does not match.')
  const { first, source } = await loadRecording(room.content, run)
  const result = playFive(room, first)
  return { ...result, recordings: { ...room.recordings, [room.now.id]: source } }
}

export async function idleRun(content: Content, run: Run): Promise<Playback> {
  if (!recordingsForScene(content, run.sceneId).includes(run)) throw Error('This recording does not match.')
  const { source } = await loadRecording(content, run)
  return { world: content.world, rounds: source.rounds }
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
