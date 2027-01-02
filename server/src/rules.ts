// The room's rules, with no network and no clock of its own. spec/Room.tla models the same steps.
// Nothing here changes the state it is given. It returns a new one, so the room can save first and show after.
import constants from '@duck/contracts/constants.json' with { type: 'json' }
import type { Answer, Card, ClientMsg, Draft, Fault, Goal, Habit, Reason, Role, Round, SceneRecord, Seat, Shown } from '@duck/contracts'
import { goalResult, teamGoal } from '@duck/contracts/lines'
import { MAX } from '@duck/contracts/parse'
import { offers, reasonParts, sameWords, words } from '@duck/contracts/words'
import { isUsable, readArrows, type Usable } from '@duck/reader'
import { behindWall, type Floor } from './floors.ts'
import type { Rounds } from './rounds.ts'

export const SEATS: Seat[] = [1, 2, 3, 4, 5]
export const REVEAL_AFTER = 30_000
export const MAX_ROUNDS = 6

export type Live = {
  id: string; record: SceneRecord | null; kind: Shown['kind']; wording: string; goals: Goal[]; salt: string; sealHash: string
  sealedAt: number; revealFrom: number; answers: Answer[]; reasons: { seat: Seat; reason: Reason }[]
  /** Where a player thinks one teammate will go. Null means skipped. Only that player ever sees it, and it goes at the reveal. Left out in rooms from before this. */
  mateGuesses?: { seat: Seat; draft: Draft | null }[]
}
/** `habit` and `now.record` are copies, kept from the moment they are picked. A deploy in the middle of a room changes neither. */
export type RoomState = {
  id: string; phase: 'lobby' | 'writing' | 'drawing' | 'revealed' | 'finished'; habit: Habit | null
  /** `code` is the first code of a seat. A later one is never in here, so no view and no saved session can hold it. */
  seats: { seat: Seat; joined: boolean; code: string | null }[]; now: Live; shown: Shown[]; card: Card | null
}
/** What the room lends the rules: the time, a number under `n` by chance, a fresh salt, a hash and the rounds. `floors` are the maps of the match files, if it plays any. */
export type Tools = { now: number; draw?: (n: number) => number; salt: () => string; seal: (room: string, round: string, wording: string, goals: Goal[], salt: string) => string; rounds: Rounds; floors?: Floor[] }
export type Step = { state: RoomState } | { refused: Fault }

const fresh = (n: number, record: SceneRecord | null): Live =>
  ({ id: `round-${n}`, record, kind: 'first', wording: '', goals: [], salt: '', sealHash: '', sealedAt: 0, revealFrom: 0, answers: [], reasons: [] })
export const newRoom = (id: string, codes: string[]): RoomState =>
  ({ id, phase: 'lobby', habit: null, seats: SEATS.map((seat, i) => ({ seat, joined: false, code: codes[i]! })), now: fresh(1, null), shown: [], card: null })

/** The latest round that brought words of its own. A repeat is compared with it, never with round 1. */
export const lastNew = (shown: Shown[]) => shown.findLast((s) => s.kind !== 'same-words') ?? null
const refuse = (field: string, why: string, fix: string): Step => ({ refused: { field, why, fix } })

const DRAWING_FAULTS: Record<Exclude<Usable, 'ok'>, [string, string]> = {
  empty: ['There is no path yet.', 'Drag from your dot to where you would go.'],
  'too-short': ['That path is too short to read.', 'Drag a little further.'],
  scribble: ['That path loops too much to read.', 'Draw one line to where you would go.'],
  'too-far': ['Nobody runs that far in this time.', 'Leave earlier or go somewhere closer.'],
}
/** Holding is a real answer. Its shape is checked by the parser, so the reader's path checks do not apply. Waits on contract question 2. */
const usable = (d: Draft, roundEndsAt: number): Usable => (d.hold ? 'ok' : isUsable(d, { topSpeed: constants.topSpeed, roundEndsAt }))
/** What is wrong with a drawing, or null. `dots` are the places it may start from: one in a room, any of ours in a saved session. */
export function drawingFault(draft: Draft, { scene, roundEndsAt }: Pick<Round, 'scene' | 'roundEndsAt'>, dots: { x: number; y: number; level: number }[], floors: Floor[] = []): Fault | null {
  const fault = usable(draft, roundEndsAt)
  if (fault !== 'ok') { const [why, fix] = DRAWING_FAULTS[fault]; return { field: 'path', why, fix } }
  const start = draft.path[0]
  const from = dots.filter((p) => start && Math.hypot(start.x - p.x, start.y - p.y) <= constants.tolerance)
  if (!from.length) return { field: 'path', why: 'The path must start at your dot.', fix: 'Drag from your dot.' }
  if (behindWall(draft.path, scene, floors)) return { field: 'path', why: 'That is behind a wall.', fix: 'Drag from your dot and go around it.' }
  if (draft.hold && !from.some((p) => p.level === draft.endLevel)) return { field: 'endLevel', why: 'Staying put means staying on your level.', fix: 'Draw a path to change level.' }
  return null
}

/** Each player may guess about the next seat round the table, as in solo. So it is never their own. */
export const guessAbout = (seat: Seat) => ((seat % SEATS.length) + 1) as Seat

/** Can this change be made again and again? Everything else happens once for a round or a seat, so it has an end of its own. */
export function again({ habit, now }: RoomState, role: Role, { type }: ClientMsg): boolean {
  if (type === 'pick') return habit !== null
  if (type === 'reason') return now.reasons.some((r) => r.seat === role)
  return type === 'coach-reading' || type === 'new-code'
}

const COACH_ONLY = new Set<ClientMsg['type']>(['pick', 'new-code', 'seal', 'reveal', 'next', 'finish', 'coach-reading'])
const PLAYER_ONLY = new Set<ClientMsg['type']>(['lock', 'reason', 'guess', 'skip-guess'])

export function apply(state: RoomState, role: Role, msg: ClientMsg, tools: Tools): Step {
  const { now, phase } = state
  if (COACH_ONLY.has(msg.type) && role !== 'coach') return refuse('role', 'Only the coach can do that.', 'Wait for the coach.')
  if (PLAYER_ONLY.has(msg.type) && typeof role !== 'number') return refuse('role', 'Only a player can do that.', 'Join with a seat code.')
  if (msg.type === 'coach-reading' && msg.roundId !== now.id) return refuse('roundId', 'That round is over.', 'Correct the round that is showing.')
  if ('roundId' in msg && msg.roundId !== now.id) return refuse('roundId', 'The words changed while you were drawing.', 'Look at the new sentence and draw again.')
  const update = (change: Partial<Live>, more: Partial<RoomState> = {}): Step => ({ state: { ...state, ...more, now: { ...now, ...change } } })

  switch (msg.type) {
    case 'pick': {
      if (state.shown.length || (phase !== 'lobby' && phase !== 'writing')) return refuse('phase', 'This round has already started.', 'Open a new room to pick another habit.')
      const ready = tools.rounds.scenes.filter((s) => s.habitId === msg.habitId)
      const habit = tools.rounds.habits.find((h) => h.id === msg.habitId)
      if (!ready.length || !habit) return refuse('habitId', 'No round is ready for that habit.', 'Pick another one.')
      // Each round leads to the next similar one, so where a room starts decides which it gets.
      const record = ready[tools.draw?.(ready.length) ?? 0]!
      return { state: { ...state, phase: 'writing', habit, now: fresh(1, record) } }
    }
    // The seat is empty until somebody uses the new code, which the room makes. An arrow that is locked stays, whoever sits there next.
    // A guess about a teammate was only for the player who made it, so it goes with them.
    case 'new-code':
      return update(now.mateGuesses ? { mateGuesses: now.mateGuesses.filter((g) => g.seat !== msg.seat) } : {},
        { seats: state.seats.map((s) => (s.seat === msg.seat ? { ...s, joined: false, code: null } : s)) })
    case 'seal': {
      if (phase !== 'writing') return refuse('phase', phase === 'lobby' ? 'Pick a habit first.' : 'The words are already locked.', phase === 'lobby' ? 'Then write your sentence.' : 'Reveal this round first.')
      const wording = msg.wording.trim()
      if (!words(wording).length) return refuse('wording', 'Write one sentence first.', 'Say who, when, and what to do if it changes.')
      if (reasonParts(wording).some((part) => part.key.length > MAX.short)) return refuse('wording', 'One word is longer than 140 characters.', 'Shorten it or split it into smaller words.')
      const before = lastNew(state.shown)
      const kind = !before ? 'first' : sameWords(before.wording, wording) ? 'same-words' : 'new-words'
      const salt = tools.salt()
      return update({
        wording, goals: msg.goals, kind, salt, sealHash: tools.seal(state.id, now.id, wording, msg.goals, salt),
        sealedAt: tools.now, revealFrom: tools.now + REVEAL_AFTER,
      }, { phase: 'drawing' })
    }
    case 'lock': {
      const seat = role as Seat
      if (now.answers.some((a) => a.seat === seat)) return { state } // a repeated lock gets the first answer back
      if (phase === 'revealed' || phase === 'finished') return refuse('phase', 'The arrows are already showing, so this one was not counted.', 'Lock before the reveal next time.')
      if (phase !== 'drawing') return refuse('phase', 'The coach has not sent the words yet.', 'Wait for the sentence.')
      const record = now.record!
      const me = record.scene.players.find((p) => p.seat === seat)!
      const fault = drawingFault(msg.draft, record, [me], tools.floors)
      if (fault) return { refused: fault }
      return update({ answers: [...now.answers, { ...msg.draft, seat, roundId: now.id }].sort((a, b) => a.seat - b.seat) })
    }
    case 'reason': {
      const seat = role as Seat
      if (phase !== 'drawing') return refuse('phase', 'The arrows are already showing.', 'Tap your word before the reveal next time.')
      if (!now.answers.some((a) => a.seat === seat)) return refuse('role', 'Lock your arrow first.', 'Then tap a word.')
      if (!offers(now.wording, msg.reason.word)) return refuse('word', 'That word is not in the sentence.', 'Tap a word in the sentence.')
      const had = now.reasons.find((r) => r.seat === seat)?.reason
      if (had && had.word === msg.reason.word && had.basis === msg.reason.basis && had.feel === msg.reason.feel) return { state } // nothing to write
      return update({ reasons: [...now.reasons.filter((r) => r.seat !== seat), { seat, reason: msg.reason }].sort((a, b) => a.seat - b.seat) })
    }
    case 'guess': case 'skip-guess': {
      const seat = role as Seat
      const made = now.mateGuesses ?? []
      if (phase === 'revealed' || phase === 'finished') return refuse('phase', 'The arrows are already showing.', 'Guess before the reveal next time.')
      if (phase !== 'drawing') return refuse('phase', 'The coach has not sent the words yet.', 'Wait for the sentence.')
      if (!now.answers.some((a) => a.seat === seat)) return refuse('role', 'Lock your arrow first.', 'Then guess.')
      if (made.some((g) => g.seat === seat)) return { state } // the first one stays, a skip too
      if (msg.type === 'skip-guess') return update({ mateGuesses: [...made, { seat, draft: null }] })
      if (msg.aboutSeat !== guessAbout(seat)) return refuse('aboutSeat', 'That is not the seat to guess.', 'Guess the seat on your page.')
      const mate = now.record!.scene.players.find((p) => p.seat === msg.aboutSeat)!
      const start = msg.draft.path[0]
      if (!start || Math.hypot(start.x - mate.x, start.y - mate.y) > constants.tolerance) return refuse('path', 'The path must start at their dot.', 'Drag from their dot.')
      return update({ mateGuesses: [...made, { seat, draft: msg.draft }] })
    }
    case 'reveal':
      if (phase !== 'drawing') return refuse('phase', 'There is nothing to reveal yet.', 'Send the words first.')
      if (now.answers.length < SEATS.length && tools.now < now.revealFrom) return refuse('time', 'Some players are still drawing.', 'Wait for all five, or 30 seconds.')
      return update({ mateGuesses: [] }, { phase: 'revealed', shown: [...state.shown, show(state)] })

    case 'next': {
      if (phase !== 'revealed') return refuse('phase', 'Reveal this round first.', 'Then change the words.')
      if (state.shown.length >= MAX_ROUNDS) return refuse('phase', 'This room has used all its rounds.', 'Write the last line, or open a new room.')
      const open = tools.rounds.scenes.find((s) => s.scene.id === now.record!.similarId)
      if (open && state.shown.some((s) => s.scene.id === open.scene.id)) return refuse('phase', 'This room has no new round left.', 'Write the last line, or open a new room.')
      // A room from before the deploy goes back and forth between its two rounds, as it did.
      const similar = open ?? tools.rounds.retired?.find((s) => s.scene.id === now.record!.similarId)
      if (!similar) return refuse('phase', 'There is no similar round to try.', 'Write the last line, or open a new room.')
      return { state: { ...state, phase: 'writing', now: fresh(state.shown.length + 1, similar) } }
    }
    case 'coach-reading': {
      if (phase !== 'revealed') return refuse('phase', phase === 'finished' ? 'The last line is already written.' : 'The arrows are not showing yet.', phase === 'finished' ? 'Open a new room to try again.' : 'Reveal this round first.')
      // Only her choice is kept, beside our reading. The arrows, our reading, the marked answers and the seal stay as they are.
      const { coachReading: _before, ...round } = state.shown.at(-1)!
      const choice = msg.coachReading
      if (!round.answers.length) return refuse('coachReading', 'Nobody answered, so there is nothing to correct.', 'Change the words and try again.')
      if (Array.isArray(choice) && !choice.every((seat) => round.answers.some((a) => a.seat === seat))) return refuse('coachReading', 'One of those seats did not answer.', 'Pick only seats with an arrow.')
      const last: Shown = choice === null ? round : { ...round, coachReading: choice === 'unsure' ? choice : [...choice].sort() }
      return { state: { ...state, shown: [...state.shown.slice(0, -1), last] } }
    }
    case 'finish': {
      if (phase !== 'revealed') return refuse('phase', 'Reveal this round first.', 'Then write the last line.')
      const last = state.shown.at(-1)!
      if (!msg.leftOpen && last.coachReading === 'unsure') return refuse('leftOpen', 'The coach cannot tell.', 'Leave the job open.')
      if (!msg.leftOpen && !goalResult(last).canAssign) return refuse('leftOpen', 'This plan does not match an answer you marked.', 'Change the words, or tick "leave this open on purpose".')
      const team = teamGoal(msg)
      if (team && team !== goalResult(last).team) return refuse('who', 'That plan does not match this round.', 'Choose the plan again.')
      if (!msg.leftOpen && ![msg.who, msg.withWhat, msg.when, msg.skipIf].every((s) => s.trim())) return refuse('who', 'The line needs who, with what, when, and when to skip it.', 'Fill in all four.')
      const { early, later, others } = last.habit
      const { who, withWhat, when, skipIf, leftOpen } = msg
      return { state: { ...state, phase: 'finished', card: { who, withWhat, when, skipIf, leftOpen, early, later, others } } }
    }
    case 'hello': return refuse('type', 'You are already in this room.', 'Carry on.')
  }
}

export function roundOf({ now, habit }: RoomState): Round {
  const { id: habitId, team, ability, early } = habit!
  const { scene, spot, spotLevel, roundEndsAt } = now.record!
  const text = `${team} set the ${ability.toLowerCase()} here in ${early.hits} of ${early.rounds} rounds, ${early.from} to ${early.to}.`
  return { id: now.id, scene, roundEndsAt, notes: { habitId, text, early, spot, spotLevel }, wording: now.wording, sealHash: now.sealHash, sealedAt: new Date(now.sealedAt).toISOString() }
}

/** Says how many were sure or guessing, and forgets who. The word and what it meant stay with the seat. */
export function feelCounted(shown: Shown): Shown {
  const said = shown.reasons.flatMap(({ reason }) => reason.feel ?? [])
  if (!said.length) return shown
  const guessing = said.filter((feel) => feel === 'guessing').length
  return {
    ...shown, feelCount: { sure: said.length - guessing, guessing },
    reasons: shown.reasons.map(({ seat, reason: { word, basis } }) => ({ seat, reason: { word, basis } })),
  }
}

/** Reads the arrows once. The result is saved with the reveal and never worked out again. */
function show(state: RoomState): Shown {
  const { now } = state
  const record = now.record!
  return feelCounted({
    ...roundOf(state), kind: now.kind, answers: now.answers, goals: now.goals, salt: now.salt, entryAt: record.entryAt,
    habit: state.habit!, reasons: now.reasons,
    seats: SEATS.map((seat) => ({ seat, state: now.answers.some((a) => a.seat === seat) ? 'answered' : 'no-answer' })),
    reading: readArrows(now.answers, record.spot, now.goals, record.entryAt, { spotLevel: record.spotLevel }),
  })
}
