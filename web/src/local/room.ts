// A practice room that lives in one browser. It follows the same contract and the same rules as the live room,
// so the screens cannot tell them apart. Nothing here changes the room it is given. It returns a new one.
import { ourTurret } from '../us.ts'
import { mixedPatches, share } from '../ui/words.ts'
import { isUsable, readArrows } from '@duck/reader'
import constants from '@duck/contracts/constants.json'
import { MAX } from '@duck/contracts/parse'
import { reasonParts as split } from '@duck/contracts/words'
import type {
  Answer, Card, ClientMsg, Draft, Fault, Goal, Habit, HabitEarly, Notes, Reason, Role, Round, Seat, Shown, View,
} from '@duck/contracts'
import type { Content, Recording } from '../content.ts'
import { hitsWall } from '../map/route.ts'
import { DRAWING_FAULTS } from '../draw/faults.ts'
import { explainLine, finalLine, goalResult, lastLine, planFault, playerLine } from './lines.ts'
import { reasonParts, sameWords } from './words.ts'

export const SEATS: Seat[] = [1, 2, 3, 4, 5]
export const REVEAL_AFTER = 30_000
export const MAX_ROUNDS = 6

type Live = {
  recordingId?: string
  id: string; sceneId: string; kind: Shown['kind']; wording: string; goals: Goal[]
  sealHash: string; salt: string; sealedAt: number; revealFrom: number; answers: Answer[]; reasons: { seat: Seat; reason: Reason }[]
  guesses: { seat: Seat; draft: Draft | null }[]      // null = this player skipped. Kept here only until the reveal
}
type RecordedSource = Pick<Recording, 'people' | 'recordedOn' | 'sawRoundBefore' | 'group'> & { practiceGoal?: boolean }
export type CoachReading = Seat[] | 'unsure'
export type ReadRound = (roundId: string, choice: CoachReading | null) => void
export type LocalShown = Shown & { coachReading?: CoachReading }
export type Room = {
  coachReads?: number
  redo?: Card
  recordings?: Record<string, RecordedSource & { rounds?: (RecordedSource & { shown: Shown })[] }>
  passing?: boolean; id: string; content: Content; habitId: string; phase: 'lobby' | 'writing' | 'drawing' | 'revealed' | 'finished'
  seats: { seat: Seat; joined: boolean; code: string }[]; now: Live; shown: LocalShown[]; card: Card | null; revealAfter: number
}
export function validReading(s: Pick<Shown, 'answers'>, choice: CoachReading) {
  return s.answers.length > 0 && (choice === 'unsure' || Array.isArray(choice) &&
    new Set(choice).size === choice.length && choice.every(n => s.answers.some(a => a.seat === n)))
}

// Only the local coach holds this action. It never travels on a room connection.
export function readRound(room: Room, roundId: string, choice: CoachReading | null): Room {
  const last = room.shown.at(-1)
  if (room.phase !== 'revealed' || last?.id !== roundId || room.recordings?.[roundId]) return room
  const { coachReading, ...original } = last
  if (choice === null ? !coachReading : !validReading(last, choice)) return room
  const now: LocalShown = choice === null ? original : { ...original, coachReading: choice === 'unsure' ? choice : choice.toSorted() }
  return { ...room, redo: undefined, shown: [...room.shown.slice(0, -1), now],
    coachReads: (room.coachReads ?? 0) + (choice === null ? 0 : 1) }
}

export type Tools = { now: number; salt?: string; hash?: string }
type Step = { room: Room } | { refused: Fault }

const fresh = (n: number, sceneId: string): Live => ({
  id: `round-${n}`, sceneId, kind: 'first', wording: '', goals: [], sealHash: '', salt: '', sealedAt: 0, revealFrom: 0, answers: [], reasons: [], guesses: [],
})

/** With codes the room opens in its lobby. Without them it opens on the coach's page, for one person alone. */
export function newRoom(content: Content, options: { id?: string; habitId?: string; sceneId?: string; codes?: string[]; revealAfter?: number } = {}): Room {
  const { id = crypto.randomUUID(), habitId, sceneId, codes, revealAfter = REVEAL_AFTER } = options
  const record = content.scenes.find((s) => (sceneId ? s.scene.id === sceneId : s.habitId === habitId)) ?? content.scenes[0]!
  return {
    id, content, habitId: record.habitId, phase: codes ? 'lobby' : 'writing', now: fresh(1, record.scene.id), shown: [], card: null, revealAfter,
    seats: SEATS.map((seat, i) => ({ seat, joined: false, code: codes?.[i] ?? '' })),
  }
}

export const recordOf = (room: Room) => room.content.scenes.find((s) => s.scene.id === room.now.sceneId)!
const habitOf = (room: Room): Habit => room.content.habits.find((h) => h.id === room.habitId)!
const refuse = (field: string, why: string, fix: string) => ({ refused: { field, why, fix } })

/** The live room refuses the same sentences (seal in server/src/rules.ts). */
export function checkWording(text: string) {
  const parts = split(text)
  if (text.length > MAX.wording || !parts.some(p => p.key)) {
    return refuse('wording', 'Write one sentence first.', 'Say who, when, and what to do if it changes.')
  }
  if (parts.some(p => p.key.length > MAX.short)) return refuse('wording', 'One word is longer than 140 characters.', 'Shorten it or split it into smaller words.')
  return null
}

// Which round is this one compared with? Always the latest round that brought its own words.
const baseline = (shown: Shown[]): Shown | null => shown.findLast((s) => s.kind !== 'same-words') ?? null
const kindOf = (shown: Shown[], wording: string): Shown['kind'] => {
  const base = baseline(shown)
  return !base ? 'first' : sameWords(base.wording, wording) ? 'same-words' : 'new-words'
}
/** The newest round, the one it is compared with, and the round that got those older words a second time. */
export function compared(shown: Shown[]): { now: Shown; before: Shown | null; control: Shown | null } {
  const now = shown.at(-1)!
  const older = shown.slice(0, -1)
  const before = baseline(older)
  const control = now.kind === 'new-words' && before ? older.findLast((s) => s.kind === 'same-words' && sameWords(s.wording, before.wording)) ?? null : null
  return { now, before, control }
}

const COACH_ONLY = new Set<ClientMsg['type']>(['pick', 'seal', 'reveal', 'next', 'finish'])
const PLAYER_ONLY = new Set<ClientMsg['type']>(['lock', 'reason', 'guess', 'skip-guess'])

/** Each player may guess about the next seat round the table. */
export const guessAbout = (seat: Seat) => ((seat % 5) + 1) as Seat

export function apply(room: Room, role: Role, msg: ClientMsg, tools: Tools): Step {
  const { now, phase } = room
  if (COACH_ONLY.has(msg.type) && role !== 'coach') return refuse('role', 'Only the coach can do that.', 'Wait for the coach.')
  if (PLAYER_ONLY.has(msg.type) && typeof role !== 'number') return refuse('role', 'Only a player can do that.', 'Join with a seat code.')
  if ('roundId' in msg && msg.roundId !== now.id) return refuse('roundId', 'The words changed while you were drawing.', 'Look at the new sentence and draw again.')
  const update = (change: Partial<Live>, more: Partial<Room> = {}): Step => ({ room: { ...room, ...more, now: { ...now, ...change } } })
  const seat = role as Seat
  const locked = now.answers.some((a) => a.seat === seat)

  switch (msg.type) {
    case 'pick': {
      if (room.shown.length || (phase !== 'lobby' && phase !== 'writing')) return refuse('phase', 'This round has already started.', 'Open a new room to pick another habit.')
      const record = room.content.scenes.find((s) => s.habitId === msg.habitId)
      if (!record) return refuse('habitId', 'No round is ready for that habit.', 'Pick another one.')
      return { room: { ...room, phase: 'writing', habitId: msg.habitId, now: fresh(1, record.scene.id) } }
    }

    case 'seal': {
      if (phase !== 'writing') return refuse('phase', phase === 'lobby' ? 'Pick a habit first.' : 'The words are already locked.', phase === 'lobby' ? 'Then write your sentence.' : 'Reveal this round first.')
      const wording = msg.wording.trim()
      const problem = checkWording(wording)
      if (problem) return problem
      if (!msg.goals.length) return refuse('goals', 'Mark at least one answer you would be happy with.', 'Tick one below the sentence.')
      return update({
        wording, goals: msg.goals, kind: kindOf(room.shown, wording), sealHash: tools.hash ?? '', salt: tools.salt ?? '',
        sealedAt: tools.now, revealFrom: tools.now + room.revealAfter,
      }, { phase: 'drawing' })
    }

    case 'lock': {
      if (locked) return { room } // a repeated lock gets the first answer back
      if (phase === 'revealed' || phase === 'finished') return refuse('phase', 'The arrows are already showing, so this one was not counted.', 'Lock before the reveal next time.')
      if (phase !== 'drawing') return refuse('phase', 'The coach has not sent the words yet.', 'Wait for the sentence.')
      const { scene, roundEndsAt } = recordOf(room)
      const me = scene.players.find((p) => p.seat === seat)!
      const start = msg.draft.path[0]
      const fault = isUsable(msg.draft, { topSpeed: constants.topSpeed, roundEndsAt })
      if (fault !== 'ok') return refuse('path', ...DRAWING_FAULTS[fault])
      if (!start || Math.hypot(start.x - me.x, start.y - me.y) > constants.tolerance) return refuse('path', 'The path must start at your dot.', 'Drag from your dot.')
      if (msg.draft.path.some((p, i, path) => i > 0 && hitsWall(path[i - 1]!, p, room.content.world.walls))) {
        return refuse('path', 'That is behind a wall.', 'Drag from your dot and go around it.')
      }
      if (msg.draft.hold && msg.draft.endLevel !== me.level) return refuse('endLevel', 'Staying put means staying on your level.', 'Draw a path to change level.')
      return update({ answers: [...now.answers, { ...msg.draft, seat, roundId: now.id }].sort((a, b) => a.seat - b.seat) })
    }

    case 'reason':
      if (phase !== 'drawing') return refuse('phase', 'The arrows are already showing.', 'Tap your word before the reveal next time.')
      if (!locked) return refuse('role', 'Lock your arrow first.', 'Then tap a word.')
      if (!reasonParts(now.wording).some(part => part.key && part.key === msg.reason.word.toLowerCase())) return refuse('word', 'That word is not in the sentence.', 'Tap a word in the sentence.')
      return update({ reasons: [...now.reasons.filter((r) => r.seat !== seat), { seat, reason: msg.reason }].sort((a, b) => a.seat - b.seat) })

    case 'guess': case 'skip-guess': {
      if (phase !== 'drawing') return refuse('phase', 'The arrows are already showing.', 'Guess before the reveal next time.')
      if (!locked) return refuse('role', 'Lock your arrow first.', 'Then guess.')
      if (now.guesses.some((g) => g.seat === seat)) return { room }
      if (msg.type === 'skip-guess') return update({ guesses: [...now.guesses, { seat, draft: null }] })
      const about = recordOf(room).scene.players.find((p) => p.seat === msg.aboutSeat)!
      const start = msg.draft.path[0]
      if (msg.aboutSeat !== guessAbout(seat)) return refuse('aboutSeat', 'That is not the seat to guess.', 'Guess the seat on your page.')
      if (!start || Math.hypot(start.x - about.x, start.y - about.y) > constants.tolerance) return refuse('path', 'The path must start at their dot.', 'Drag from their dot.')
      return update({ guesses: [...now.guesses, { seat, draft: msg.draft }] })
    }

    case 'reveal':
      if (phase !== 'drawing') return refuse('phase', 'There is nothing to reveal yet.', 'Send the words first.')
      if (now.answers.length < SEATS.length && tools.now < now.revealFrom) return refuse('time', 'Some players are still drawing.', 'Wait for all five, or 30 seconds.')
      return update({ guesses: [] }, { phase: 'revealed', shown: [...room.shown, show(room)] })

    case 'next':
      if (phase !== 'revealed') return refuse('phase', 'Reveal this round first.', 'Then change the words.')
      if (room.shown.length >= MAX_ROUNDS) return refuse('phase', 'This room has used all its rounds.', 'Write the last line, or open a new room.')
      return { room: { ...room, phase: 'writing', redo: undefined, now: fresh(room.shown.length + 1, recordOf(room).similarId) } }

    case 'finish': {
      if (phase !== 'revealed') return refuse('phase', 'Reveal this round first.', 'Then write the last line.')
      const last = room.shown.at(-1)!
      // An adjustment to our defence is independent of the attacking coach's goals.
      if (room.habitId === ourTurret) {
        const change = msg.withWhat.trim()
        if (!change || change.length > 120) return refuse('withWhat', 'Write one change for our defence.', 'Use up to 120 characters.')
        const { early, later, others } = last.habit
        return { room: { ...room, phase: 'finished', card: { who: '', withWhat: change, when: '', skipIf: '', leftOpen: false, early, later, others } } }
      }
      const { status: result, canAssign } = goalResult(last)
      const leftOpen = result !== 'met' && msg.leftOpen
      if (!leftOpen && last.coachReading === 'unsure') return refuse('leftOpen', 'The coach cannot tell.', 'Leave the job open.')
      if (!leftOpen && (!canAssign || (room.recordings?.[last.id] && result !== 'met'))) return refuse('leftOpen', 'This plan does not match an answer you marked.', 'Change the words, or tick "leave this open on purpose".')
      const refused = !leftOpen && planFault(msg, last)
      if (refused) return { refused }
      const { early, later, others } = last.habit
      const { who, withWhat, when, skipIf } = msg
      return { room: { ...room, phase: 'finished', redo: undefined, card: { who, withWhat, when, skipIf, leftOpen, early, later, others } } }
    }

    // Here the coach's own page calls readRound. No connection may.
    case 'coach-reading': return refuse('type', 'A practice room does not take this from a message.', 'Use the button below the picture.')
    case 'hello': return refuse('type', 'You are already in this room.', 'Carry on.')
  }
}

function earlyOnly(habit: Habit): HabitEarly {
  const { later: _later, state: _state, ...rest } = habit
  return { ...rest, boxes: rest.boxes.filter((b) => b.part === 'early') }
}

function roundOf(room: Room): Round {
  const { now } = room
  const { team, ability, early, boxes } = habitOf(room)
  const { scene, spot, spotLevel, roundEndsAt } = recordOf(room)
  const text = `${room.habitId === ourTurret ? 'We' : team} set the ${ability.toLowerCase()} here in ${share(early)}, ${early.from} to ${early.to}${mixedPatches(boxes, 'early')}.`
  const notes: Notes = { habitId: room.habitId, text, early, spot, spotLevel }
  return { id: now.id, scene, roundEndsAt, notes, wording: now.wording, sealHash: now.sealHash, sealedAt: new Date(now.sealedAt).toISOString() }
}

/** Guesses are left out on purpose. They never reach the reading, the reveal or a saved room. */
function show(room: Room): Shown {
  const { now } = room
  const record = recordOf(room)
  return {
    ...roundOf(room), kind: now.kind, answers: now.answers, goals: now.goals, salt: now.salt, entryAt: record.entryAt, habit: habitOf(room), reasons: now.reasons,
    seats: SEATS.map((seat) => ({ seat, state: now.answers.some((a) => a.seat === seat) ? 'answered' : 'no-answer' })),
    reading: readArrows(now.answers, record.spot, now.goals, record.entryAt, { spotLevel: record.spotLevel }),
  }
}

/** The only code that decides what a screen may see. */
export function viewFor(role: Role, room: Room): View {
  const { now, phase } = room
  const coach = role === 'coach'
  if (phase === 'lobby') {
    const { habits, scenes } = room.content
    return {
      phase, habits: coach ? habits.filter((h) => scenes.some((s) => s.habitId === h.id)).map(earlyOnly) : null,
      seats: room.seats.map(({ seat, joined, code }) => ({ seat, joined, code: coach && !joined ? code : null })),
    }
  }
  if (phase === 'finished') {
    const shown = room.shown.at(-1)!
    if (room.habitId === ourTurret) {
      const line = room.card!.withWhat
      return { phase, line, card: room.card!, mine: typeof role === 'number' ? line : null }
    }
    const mine = typeof role === 'number' ? playerLine(role, room.card!, shown, room.content.world.places) : null
    const line = room.recordings?.[shown.id] && room.card!.leftOpen
      ? explainLine(finalLine(room.card!), room.card!, shown) : lastLine(room.card!, shown.habit, shown)
    return { phase, line, card: room.card!, mine }
  }
  if (phase === 'revealed') return { phase, ...compared(room.shown) }
  if (phase === 'writing') {
    if (!coach) return { phase: 'waiting-for-coach' }
    return { phase, roundId: now.id, scene: recordOf(room).scene, notes: roundOf(room).notes, habit: earlyOnly(habitOf(room)), before: baseline(room.shown) }
  }
  const round = roundOf(room)
  if (coach) {
    return {
      phase: 'coach-waiting', round, lockedCount: now.answers.length, reasonCount: now.reasons.length,
      revealFrom: new Date(now.revealFrom).toISOString(), goals: now.goals, habit: earlyOnly(habitOf(room)),
    }
  }
  const mine = now.answers.find((a) => a.seat === role) ?? null
  const myReason = now.reasons.find((r) => r.seat === role)?.reason ?? null
  const guess = now.guesses.find((g) => g.seat === role)
  // The guess opens once a player has locked and said why. Skipping it brings back the plain waiting page.
  if (typeof role === 'number' && mine && myReason && (!guess || guess.draft)) return { phase: 'guessing', round, aboutSeat: guessAbout(role), myGuess: guess?.draft ?? null }
  return { phase: 'drawing', round, mine, myReason }
}
