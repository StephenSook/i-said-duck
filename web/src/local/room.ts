// A practice room that lives in one browser. It follows the same contract as the live room, so the screens cannot tell them apart.
import { isUsable, readArrows, type Usable } from '@duck/reader'
import constants from '@duck/contracts/constants.json'
import type {
  Answer, Card, ClientMsg, Goal, Habit, HabitEarly, Notes, Reason, Role, Round, SceneRecord, Seat, ServerMsg, Shown, View,
} from '@duck/contracts'
import type { Content } from '../content.ts'

export const SEATS: Seat[] = [1, 2, 3, 4, 5]
export const REVEAL_AFTER = 30_000

type Live = {
  id: string; record: SceneRecord; kind: Shown['kind']; wording: string; goals: Goal[]
  sealHash: string; salt: string; sealedAt: number | null; answers: Answer[]; reasons: { seat: Seat; reason: Reason }[]
}
export type Room = {
  content: Content; habitId: string; phase: 'writing' | 'drawing' | 'revealed' | 'finished'
  now: Live; shown: Shown[]; card: Card | null
}
type Refused = Omit<Extract<ServerMsg, { type: 'refused' }>, 'type'>
type Step = { room: Room } | { refused: Refused }

const live = (n: number, record: SceneRecord): Live =>
  ({ id: `round-${n}`, record, kind: 'first', wording: '', goals: [], sealHash: '', salt: '', sealedAt: null, answers: [], reasons: [] })

export function newRoom(content: Content, habitId = content.scenes[0]!.habitId): Room {
  const record = content.scenes.find((s) => s.habitId === habitId) ?? content.scenes[0]!
  return { content, habitId: record.habitId, phase: 'writing', now: live(1, record), shown: [], card: null }
}

export const words = (sentence: string) => sentence.toLowerCase().replace(/[^\p{L}\p{N}' ]/gu, ' ').split(/\s+/).filter(Boolean)
const sameWords = (a: string, b: string) => words(a).join(' ') === words(b).join(' ')
const refuse = (field: string, why: string, fix: string): Step => ({ refused: { field, why, fix } })
export const roundEnds = (record: SceneRecord) => record.entryAt + constants.openWindow

const DRAWING_FAULTS: Record<Exclude<Usable, 'ok'>, [string, string]> = {
  empty: ['There is no path yet.', 'Drag from your dot to where you would go.'],
  'too-short': ['That path is too short to read.', 'Drag a little further.'],
  scribble: ['That path loops too much to read.', 'Draw one line to where you would go.'],
  'too-far': ['Nobody runs that far in this time.', 'Leave earlier or go somewhere closer.'],
}

const COACH_ONLY = new Set<ClientMsg['type']>(['pick', 'seal', 'reveal', 'next', 'finish'])

export function apply(room: Room, role: Role, msg: ClientMsg, nowMs: number, sealHash = '', salt = ''): Step {
  const { now } = room
  if (COACH_ONLY.has(msg.type) && role !== 'coach') return refuse('role', 'Only the coach can do that.', 'Wait for the coach.')
  if ('roundId' in msg && msg.roundId !== now.id) return refuse('roundId', 'The words changed while you were drawing.', 'Look at the new sentence and draw again.')
  const update = (change: Partial<Live>, more: Partial<Room> = {}): Step => ({ room: { ...room, ...more, now: { ...now, ...change } } })

  switch (msg.type) {
    case 'pick':
      if (room.phase !== 'writing' || room.shown.length) return refuse('phase', 'This round has already started.', 'Start over to pick another habit.')
      if (!room.content.scenes.some((s) => s.habitId === msg.habitId)) return refuse('habitId', 'No round is ready for that habit.', 'Pick another one.')
      return { room: newRoom(room.content, msg.habitId) }

    case 'seal': {
      if (room.phase !== 'writing') return refuse('phase', 'The words are already locked.', 'Reveal this round first.')
      const wording = msg.wording.trim()
      if (!words(wording).length || wording.length > 200) return refuse('wording', 'Write one sentence first.', 'Keep it under 200 letters.')
      if (!msg.goals.length) return refuse('goals', 'Mark at least one answer you would be happy with.', 'Tick one below the sentence.')
      const first = room.shown[0]
      const kind = !first ? 'first' : sameWords(first.wording, wording) ? 'same-words' : 'new-words'
      return update({ wording, goals: msg.goals, kind, sealHash, salt, sealedAt: nowMs }, { phase: 'drawing' })
    }

    case 'lock': {
      if (typeof role !== 'number') return refuse('role', 'Only a player can lock an arrow.', 'Open a player seat.')
      if (room.phase !== 'drawing') return refuse('phase', 'The coach has not sent the words yet.', 'Wait for the sentence.')
      if (now.answers.some((a) => a.seat === role)) return { room }
      const me = now.record.scene.players.find((p) => p.seat === role)!
      const start = msg.draft.path[0]
      const usable = isUsable(msg.draft, { topSpeed: constants.topSpeed, roundEndsAt: roundEnds(now.record) })
      if (usable !== 'ok') return refuse('path', ...DRAWING_FAULTS[usable])
      if (!start || Math.hypot(start.x - me.x, start.y - me.y) > constants.tolerance) return refuse('path', 'The path must start at your dot.', 'Drag from your dot.')
      return update({ answers: [...now.answers, { ...msg.draft, seat: role, roundId: now.id }].sort((a, b) => a.seat - b.seat) })
    }

    case 'reason':
      if (typeof role !== 'number' || !now.answers.some((a) => a.seat === role)) return refuse('role', 'Lock your arrow first.', 'Then tap a word.')
      if (room.phase !== 'drawing') return refuse('phase', 'The arrows are already showing.', 'Tap your word before the reveal next time.')
      if (!words(now.wording).includes(msg.reason.word.toLowerCase())) return refuse('word', 'That word is not in the sentence.', 'Tap a word in the sentence.')
      return update({ reasons: [...now.reasons.filter((r) => r.seat !== role), { seat: role, reason: msg.reason }] })

    case 'reveal': {
      if (room.phase !== 'drawing') return refuse('phase', 'There is nothing to reveal yet.', 'Send the words first.')
      if (now.answers.length < SEATS.length && nowMs - now.sealedAt! < REVEAL_AFTER) return refuse('time', 'Some players are still drawing.', 'Wait for all five, or 30 seconds.')
      return { room: { ...room, phase: 'revealed', shown: [...room.shown, show(room)] } }
    }

    case 'next': {
      if (room.phase !== 'revealed') return refuse('phase', 'Reveal this round first.', 'Then change the words.')
      const similar = room.content.scenes.find((s) => s.scene.id === now.record.similarId)!
      return { room: { ...room, phase: 'writing', now: { ...live(room.shown.length + 1, similar), goals: now.goals } } }
    }

    case 'finish': {
      if (room.phase !== 'revealed') return refuse('phase', 'Reveal this round first.', 'Then write the last line.')
      const last = room.shown[room.shown.length - 1]!
      if (!msg.leftOpen && !last.reading.goalsMet.some(Boolean)) return refuse('leftOpen', 'This plan does not match an answer you marked.', 'Change the words, or tick "leave this open on purpose".')
      if (![msg.who, msg.withWhat, msg.when, msg.skipIf].every((s) => s.trim()) && !msg.leftOpen) return refuse('who', 'The line needs who, with what, when, and when to skip it.', 'Fill in all four.')
      const { early, later, others } = last.habit
      const { who, withWhat, when, skipIf, leftOpen } = msg
      return { room: { ...room, phase: 'finished', card: { who, withWhat, when, skipIf, leftOpen, early, later, others } } }
    }

    case 'hello': case 'guess': case 'skip-guess':
      return refuse('type', 'This practice room does not use that.', 'Open a live room.')
  }
}

const habitOf = (room: Room): Habit => room.content.habits.find((h) => h.id === room.habitId)!

function earlyOnly(room: Room): HabitEarly {
  const { later: _later, state: _state, ...rest } = habitOf(room)
  return { ...rest, boxes: rest.boxes.filter((b) => b.part === 'early') }
}

function roundOf(room: Room): Round {
  const { now } = room
  const { team, ability, early } = habitOf(room)
  const notes: Notes = { habitId: room.habitId, text: `${team} set the ${ability.toLowerCase()} here in ${early.hits} of ${early.rounds} rounds.`, early, spot: now.record.spot, spotLevel: habitOf(room).spotLevel }
  return { id: now.id, scene: now.record.scene, roundEndsAt: roundEnds(now.record), notes, wording: now.wording, sealHash: now.sealHash, sealedAt: new Date(now.sealedAt ?? 0).toISOString() }
}

function show(room: Room): Shown {
  const { now } = room
  const habit = habitOf(room)
  return {
    ...roundOf(room), kind: now.kind, answers: now.answers, goals: now.goals, salt: now.salt, entryAt: now.record.entryAt, habit, reasons: now.reasons,
    seats: SEATS.map((seat) => ({ seat, state: now.answers.some((a) => a.seat === seat) ? 'answered' : 'no-answer' })),
    reading: readArrows(now.answers, now.record.spot, now.goals, now.record.entryAt, { spotLevel: habit.spotLevel }),
  }
}

export function finalLine(card: Card): string {
  return card.leftOpen ? 'Still open: nobody has this job.' : `${card.who} checks it with ${card.withWhat}, ${card.when}. Skip it if ${card.skipIf}.`
}

/** The only code that decides what a screen may see. */
export function viewFor(role: Role, room: Room): View {
  const { now } = room
  if (room.phase === 'finished') return { phase: 'finished', line: finalLine(room.card!), card: room.card!, mine: null }
  if (room.phase === 'revealed') {
    const shown = room.shown[room.shown.length - 1]!
    return { phase: 'revealed', now: shown, before: room.shown[room.shown.length - 2] ?? null, control: null }
  }
  if (room.phase === 'writing') {
    if (role !== 'coach') return { phase: 'waiting-for-coach' }
    return { phase: 'writing', roundId: now.id, scene: now.record.scene, notes: roundOf(room).notes, habit: earlyOnly(room), before: room.shown.findLast((s) => s.kind !== 'same-words') ?? null }
  }
  const round = roundOf(room)
  if (role === 'coach') {
    return { phase: 'coach-waiting', round, lockedCount: now.answers.length, reasonCount: now.reasons.length, revealFrom: new Date(now.sealedAt! + REVEAL_AFTER).toISOString(), goals: now.goals, habit: earlyOnly(room) }
  }
  return {
    phase: 'drawing', round,
    mine: now.answers.find((a) => a.seat === role) ?? null,
    myReason: now.reasons.find((r) => r.seat === role)?.reason ?? null,
  }
}
