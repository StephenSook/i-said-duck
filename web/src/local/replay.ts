import type { Draft, Shown } from '@duck/contracts'
import { joinsPlan } from '@duck/reader'
import type { Content, RecordedRound, RecordedSession, SavedArrows } from '../content.ts'
import { GOALS } from '../ui/words.ts'
import { afterLock, date, matchingRecordings, recordingFor, recordingsForScene, rewrites, SKIPPED, type Run, type RunSource } from './recorded.ts'
import type { Step, StepLink } from './useSteps.ts'
import { apply, MAX_ROUNDS, newRoom, SEATS, type Room } from './room.ts'
import { sealHash } from './seal.ts'
import { voiceFor } from './voices.ts'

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

// Rebuild each recorded reading without changing the visitor's seal.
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
  const position = run.position ?? 0
  const selected = tries[position]
  if (!selected || selected.kind !== run.kind || selected.sawRoundBefore !== sawRoundBefore ||
    selected.wording !== run.wording || selected.recordedOn !== recordedOn || content.scenes[selected.scene]?.scene.id !== run.sceneId ||
    ('rounds' in data && (data.group !== group || data.people !== people || data.consent !== run.consent)))
    throw Error('This recording does not match.')
  const rounds = (position ? [selected] : tries).map((round, i) => ({
    voice: voiceFor(run, position + i, round),
    ...source, recordedOn: round.recordedOn, sawRoundBefore: round.sawRoundBefore, shown: replayRound(content, round, position + i),
  }))
  // Older session headers named only the opening. Recover their index after the first reveal.
  const later = 'index' in run && !run.later && !position && tries.length > 1
    ? tries.slice(1).map(({ madeUp, scene, wording, kind, recordedOn, sawRoundBefore }) =>
      ({ madeUp, scene, wording, kind, recordedOn, sawRoundBefore })) : undefined
  const multiple = recordingsForScene(content, run.sceneId).filter(r => r.wording === run.wording).length > 1
  return { selected, source: { ...source, key: run.id, count: tries.length, rounds, later, ...(multiple || position ? { id: run.id } : {}) } }
}

// Rebuild only the attempts the sender opened, in the order they chose.
async function withPrevious(room: Room, prior: string[]) {
  const first = room.content.recorded.find(r => r.id === prior[0])
  if (!first || prior.length >= MAX_ROUNDS) throw Error('Missing previous round.')
  const { content, id, revealAfter, now } = room
  let next = newRoom(content, { id, revealAfter, sceneId: first.sceneId })
  for (const key of prior) {
    const run = next.shown.length ? rewrites(next).find(r => r.id === key) : first
    if (!run) throw Error('Missing previous round.')
    const roundId = next.now.id
    const sealed = apply(next, 'coach', { type: 'seal', roundId, wording: run.wording, goals: now.goals }, { now: now.sealedAt })
    if ('refused' in sealed) throw Error(sealed.refused.why)
    sealed.room.now.recordingId = key
    const result = await openRecording(sealed.room, run)
    const step = apply(result, 'coach', { type: 'next', roundId }, { now: now.sealedAt })
    if ('refused' in step) throw Error(step.refused.why)
    next = step.room
  }
  const roundId = next.now.id
  const { wording, goals, salt } = now
  const hash = await sealHash(id, roundId, wording, goals, salt)
  const sealed = apply(next, 'coach', { type: 'seal', roundId, wording, goals }, { now: now.sealedAt, salt, hash })
  if ('refused' in sealed) throw Error(sealed.refused.why)
  if (sealed.room.now.sceneId !== now.sceneId) throw Error('This recording does not match.')
  sealed.room.now.recordingId = now.recordingId
  return sealed.room
}

// A comparison needs the previous attempt. A card needs the coach's final choices.
export async function sharedStep(room: Room, link: StepLink): Promise<Step> {
  const draw: Step = { room, side: '' }
  if (room.now.wording !== link.words || room.now.sceneId !== link.round || (link.prior?.length ?? 0) >= MAX_ROUNDS) return draw
  const reword = link.step === 'reword'
  if (link.prior && link.step === 'draw') {
    const pad = { ...room, now: { ...room.now, prior: link.prior, recordingId: link.run } }
    const match = rewrites(pad).find(r => r.wording === link.words && (!link.run || r.id === link.run))
    if (match) pad.now.kind = match.kind
    return { room: pad, side: '' }
  }
  // Card edits stay local. Its shared link opens the public result.
  const retry = link.prior && (link.step === 'compare' || link.step === 'card')
  if (!reword && link.step !== 'reveal' && link.step !== 'last' && !retry) return draw
  // A reword link points at the next scene, with the words of the one just shown.
  const sceneId = reword
    ? room.content.scenes.find(s => s.habitId === room.habitId && s.similarId === link.round)?.scene.id
    : link.round
  if (!sceneId) return draw
  try {
    const start = { ...room, now: { ...room.now, sceneId, recordingId: link.run } }
    const practice = link.prior ? await withPrevious(start, link.prior) : start
    const matches = matchingRecordings(practice)
    const run = link.run ? matches.find(r => r.id === link.run) : matches.length === 1 ? matches[0] : undefined
    if (!run) return draw
    const result = await openRecording(practice, run)
    if (!reword) return { room: result, side: link.step === 'last' || link.step === 'compare' ? link.step : '' }
    const next = apply(result, 'coach', { type: 'next', roundId: result.now.id }, { now: result.now.sealedAt })
    return 'room' in next ? { room: next.room, side: '' } : draw
  } catch {
    return draw
  }
}

// Load only after a lock, skip or shared recording link. The visitor never gets a seat in this room.
export async function recordedRoom(room: Room, run: Run) {
  return openRecording(room.now.prior ? await withPrevious(room, room.now.prior) : room, run)
}

async function openRecording(room: Room, run: Run) {
  const match = recordingFor(room)
  if (!match || match.id !== run.id) throw Error('This recording does not match.')
  const { selected, source } = await loadRecording(room.content, match)
  const result = playFive(room, selected)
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
