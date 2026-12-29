import type { Draft, Shown } from '@duck/contracts'
import { joinsPlan } from '@duck/reader'
import type { Content, RecordedRound, RecordedSession, SavedArrows } from '../content.ts'
import { GOALS } from '../ui/words.ts'
import { afterLock, date, matchingRecordings, recordingFor, recordingsForScene, SKIPPED, type Run, type RunSource } from './recorded.ts'
import type { Step, StepLink } from './useSteps.ts'
import { apply, newRoom, SEATS, type Room } from './room.ts'

// The first page never needs this file. It arrives with the first result or the idle demo.
function playFive(room: Room, data: SavedArrows) {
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
  const result = afterLock(room)
  if (data.feelCount) result.shown.at(-1)!.feelCount = data.feelCount
  return result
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
    madeUp: data.madeUp, answers: data.answers, reasons: data.reasons, ...(data.feelCount && { feelCount: data.feelCount }),
    scene: content.scenes.findIndex(s => s.scene.id === run.sceneId),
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
  const multiple = recordingsForScene(content, run.sceneId).filter(r => r.wording === run.wording).length > 1
  return { first, source: { ...source, rounds, ...(multiple ? { id: run.id } : {}) } }
}

// A comparison needs the previous attempt. A card needs the coach's final choices.
export async function sharedStep(room: Room, link: StepLink): Promise<Step> {
  const draw: Step = { room, side: '' }
  const reword = link.step === 'reword'
  if (!reword && link.step !== 'reveal' && link.step !== 'last') return draw
  // A reword link points at the next scene, with the words of the one just shown.
  const sceneId = reword
    ? room.content.scenes.find(s => s.habitId === room.habitId && s.similarId === link.round)?.scene.id
    : link.round
  if (!sceneId) return draw
  const practice = { ...room, now: { ...room.now, sceneId, recordingId: link.run } }
  const matches = matchingRecordings(practice)
  const run = link.run ? matches.find(r => r.id === link.run) : matches.length === 1 ? matches[0] : undefined
  if (!run) return draw
  try {
    const result = await recordedRoom(practice, run)
    if (!reword) return { room: result, side: link.step === 'last' ? 'last' : '' }
    const next = apply(result, 'coach', { type: 'next', roundId: result.now.id }, { now: result.now.sealedAt })
    return 'room' in next ? { room: next.room, side: '' } : draw
  } catch {
    return draw
  }
}

// Load only after a lock, skip or shared recording link. The visitor never gets a seat in this room.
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
