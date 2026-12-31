// Turns unknown input into a message, or throws a ParseError that names the field.
// Unknown fields are refused, so a player can never slip in a seat, a role or anything else.
// Each table below is typed against types.ts. If the two drift apart, this file stops compiling.
import constants from '../constants.json' with { type: 'json' }
import type {
  Answer, Card, Cell, ClientMsg, Count, Draft, Goal, Habit, HabitEarly, NearbyMsg, Notes, Point, PublicScene, Reading,
  Reason, Round, RoundBox, SceneRecord, Seat, ServerMsg, Shown, Stamp, View,
} from './types.ts'

export class ParseError extends Error {
  readonly field: string
  readonly why: string
  constructor(field: string, why: string) {
    super(`${field}: ${why}`)
    this.name = 'ParseError'
    this.field = field
    this.why = why
  }
}

/** The most a client may send. The room also refuses a message over `bytes` before reading it. */
export const MAX = {
  bytes: 65_536, points: constants.maxPoints, metres: constants.maxCoordinate, seconds: 600, wording: 200, short: 140, id: 128, goals: 8,
} as const

/** `exact` is never set. It makes the types match both ways, so a value the contract allows and a table forgets does not compile. */
type Check<T> = ((raw: unknown, at: string) => T) & { exact?: (value: T) => void }
type Table<T> = { [K in keyof T]-?: Check<T[K]> }

const inside = (at: string, key: string | number) => (at ? `${at}.${key}` : String(key))
const fail = (at: string, why: string): never => { throw new ParseError(at || 'message', why) }

function record(raw: unknown, at: string): Record<string, unknown> {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return fail(at, 'must be an object')
  return raw as Record<string, unknown>
}

function obj<T extends object>(table: Table<T>): Check<T> {
  return (raw, at) => {
    const from = record(raw, at)
    for (const key of Object.keys(from)) if (!Object.hasOwn(table, key)) fail(inside(at, key), 'is not one we know')
    const out: Record<string, unknown> = {}
    for (const [key, check] of Object.entries(table) as [string, Check<unknown>][]) {
      const value = check(Object.hasOwn(from, key) ? from[key] : undefined, inside(at, key))
      if (value !== undefined) out[key] = value
    }
    return out as T
  }
}

const text = (max = Infinity, min = 0): Check<string> => (raw, at) => {
  if (typeof raw !== 'string') return fail(at, 'must be text')
  if (raw.trim().length < min) return fail(at, 'is empty')
  return raw.length > max ? fail(at, `is longer than ${max} characters`) : raw
}
const num = (low = -Infinity, high = Infinity): Check<number> => (raw, at) => {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return fail(at, 'must be a number')
  return raw < low || raw > high ? fail(at, `must be from ${low} to ${high}`) : raw
}
const whole = (low = 0, high = Number.MAX_SAFE_INTEGER): Check<number> => (raw, at) => {
  const n = num(low, high)(raw, at)
  return Number.isInteger(n) ? n : fail(at, 'must be a whole number')
}
const flag: Check<boolean> = (raw, at) => (typeof raw === 'boolean' ? raw : fail(at, 'must be true or false'))
const oneOf = <const T extends string | number>(...all: T[]): Check<T> => (raw, at) =>
  all.includes(raw as T) ? (raw as T) : fail(at, `must be one of ${all.join(', ')}`)
const list = <T>(check: Check<T>, max = Infinity, min = 0): Check<T[]> => (raw, at) => {
  if (!Array.isArray(raw)) return fail(at, 'must be a list')
  if (raw.length < min) return fail(at, `needs at least ${min}`)
  if (raw.length > max) return fail(at, `has more than ${max}`)
  return raw.map((item, i) => check(item, inside(at, i)))
}
const orNull = <T>(check: Check<T>): Check<T | null> => (raw, at) => (raw === null ? null : check(raw, at))
const maybe = <T>(check: Check<T>): Check<T | undefined> => (raw, at) => (raw === undefined ? undefined : check(raw, at))

/** Picks the table by the value of one field, such as `type` or `phase`. */
function tagged<T extends object, K extends keyof T & string>(key: K, tables: { [V in T[K] & string]: Check<Extract<T, Record<K, V>>> }): Check<T> {
  return (raw, at) => {
    const tag = record(raw, at)[key]
    if (typeof tag !== 'string' || !Object.hasOwn(tables, tag)) return fail(inside(at, key), 'is not one we know')
    return (tables as unknown as Record<string, Check<T>>)[tag]!(raw, at)
  }
}

// What a client may send.
const id = text(MAX.id, 1)
const metres = num(-MAX.metres, MAX.metres)
const point = obj<Point>({ x: metres, y: metres })
const seat: Check<Seat> = oneOf(1, 2, 3, 4, 5)
const level = whole(-9, 9)
const stamp: Check<Stamp> = orNull(obj<NonNullable<Stamp>>({ ability: text(MAX.short, 1), at: num(0, 1) }))
const draftTable: Table<Draft> = {
  path: list(point, MAX.points), leaveAt: num(0, MAX.seconds), stamp, endLevel: level,
  strokeMs: maybe(list(num(0), MAX.points)),
  hold: maybe((raw, at): true => (raw === true ? true : fail(at, 'must be true, or left out'))),
}
/** A player who holds says so. One point without `hold` is still a dot, and the reader refuses it as too short. */
function holds<T extends Draft>(d: T, at: string): T {
  if (!d.hold) return d
  if (d.path.length !== 1) fail(inside(at, 'path'), 'must be one dot when holding')
  if (d.leaveAt !== 0) fail(inside(at, 'leaveAt'), 'must be 0 when holding')
  return d
}
const draft = obj<Draft>(draftTable)
export const parseDraft: Check<Draft> = (raw, at = 'draft') => holds(draft(raw, at), at)
const goal = obj<Goal>({
  who: oneOf('one', 'any'), how: oneOf('clear-with-ability', 'go-around', 'ignore'), grade: oneOf('best', 'fine'),
})
const seats = list(seat, 5)
/** Who the coach says cleared the spot. Each seat once. The room checks that they answered. */
const coachReading: Check<Seat[] | 'unsure'> = (raw, at) =>
  raw === 'unsure' ? raw : new Set(seats(raw, at)).size < (raw as Seat[]).length ? fail(at, 'has a seat twice') : (raw as Seat[])
const reason = obj<Reason>({ word: text(MAX.short, 1), basis: oneOf('took-it-this-way', 'chose-it'), feel: maybe(oneOf('sure', 'guessing')) })

type Msg<K extends ClientMsg['type']> = Extract<ClientMsg, { type: K }>
type HelloSeat = Extract<ClientMsg, { seatCode: string }>
type HelloToken = Extract<ClientMsg, { token: string }>
const helloSeat = obj<HelloSeat>({ type: oneOf('hello'), seatCode: id })
const helloToken = obj<HelloToken>({ type: oneOf('hello'), token: id })

const clientMsg = tagged<ClientMsg, 'type'>('type', {
  hello: (raw, at) => ('token' in record(raw, at) ? helloToken(raw, at) : helloSeat(raw, at)),
  pick: obj<Msg<'pick'>>({ type: oneOf('pick'), habitId: id }),
  lock: obj<Msg<'lock'>>({ type: oneOf('lock'), roundId: id, draft: parseDraft }),
  seal: obj<Msg<'seal'>>({ type: oneOf('seal'), roundId: id, wording: text(MAX.wording, 1), goals: list(goal, MAX.goals, 1) }),
  reveal: obj<Msg<'reveal'>>({ type: oneOf('reveal'), roundId: id }),
  reason: obj<Msg<'reason'>>({ type: oneOf('reason'), roundId: id, reason }),
  next: obj<Msg<'next'>>({ type: oneOf('next'), roundId: id }),
  guess: obj<Msg<'guess'>>({ type: oneOf('guess'), roundId: id, aboutSeat: seat, draft: parseDraft }),
  'skip-guess': obj<Msg<'skip-guess'>>({ type: oneOf('skip-guess'), roundId: id }),
  'coach-reading': obj<Msg<'coach-reading'>>({ type: oneOf('coach-reading'), roundId: id, coachReading: orNull(coachReading) }),
  finish: obj<Msg<'finish'>>({
    type: oneOf('finish'), roundId: id, who: text(MAX.short), withWhat: text(MAX.short), when: text(MAX.short),
    skipIf: text(MAX.short), leftOpen: flag,
  }),
  'new-code': obj<Msg<'new-code'>>({ type: oneOf('new-code'), seat }),
})

// What the server may send. Same strictness: an extra field here is a leak.
const any = text()
const count = obj<Count>({ hits: whole(), rounds: whole(), series: whole(), from: any, to: any })
const timeWindow = orNull(oneOf('buy', 's0to20', 's20to40', 'after'))
const box = obj<RoundBox>({
  hit: flag, part: oneOf('early', 'later'), match: any, date: orNull(any), roundNumber: orNull(whole()), stood: orNull(point),
  event: any, patch: any, opponent: orNull(any), agent: any, weapon: orNull(any), comp: list(any), window: timeWindow,
})
const earlyBox: Check<RoundBox> = (raw, at) => {
  const b = box(raw, at)
  return b.part === 'early' ? b : fail(inside(at, 'part'), 'must be early before the reveal')
}
const side = oneOf('attack', 'defence')
const quality = oneOf('5hz', '1hz')
const earlyTable: Table<HabitEarly> = {
  id: any, team: any, map: any, side, agent: any, ability: any, patch: any, early: count, spot: list(point), spotLevel: level,
  cells: list(obj<Cell>({ x: num(), y: num(), level, count: whole() })), others: count,
  range: (raw, at) => list(num(0, 1), 2, 2)(raw, at) as [number, number], boxes: list(earlyBox),
  timing: obj<Habit['timing']>({ buy: whole(), s0to20: whole(), s20to40: whole(), after: whole() }),
  thin: flag, quality, roster: oneOf('same-five', 'changed', 'unknown'),
  byEye: obj<Habit['byEye']>({ confirmed: whole(), watched: whole() }),
}
const habitEarly = obj<HabitEarly>(earlyTable)
const habit = obj<Habit>({ ...earlyTable, boxes: list(box), later: count, state: oneOf('alive', 'unclear', 'dead') })
const scene = obj<PublicScene>({
  schema: oneOf(1), madeUp: flag, id: any, map: any, side, freezeSecond: num(0), quality, floor: oneOf('footsteps', 'hand'),
  players: list(obj<PublicScene['players'][number]>({
    seat: orNull(seat), agent: any, ours: flag, x: num(), y: num(), level, ageSeconds: num(0),
  })),
})
const notes = obj<Notes>({ habitId: any, text: any, early: count, spot: list(point), spotLevel: level })
const roundTable: Table<Round> = { id: any, scene, roundEndsAt: num(0), notes, wording: any, sealHash: any, sealedAt: any }
const round = obj<Round>(roundTable)
const plainAnswer = obj<Answer>({ ...draftTable, seat, roundId: any })
const answer: Check<Answer> = (raw, at) => holds(plainAnswer(raw, at), at)
const reading = obj<Reading>({
  owner: oneOf('nobody', 'one', 'many'), seats, usedAbility: seats,
  arrivals: list(obj<Reading['arrivals'][number]>({ seat, at: orNull(num(0)), cleared: flag }), 5),
  groups: list(seats, 5), uncoveredFor: num(0), goalsMet: list(flag), sure: flag,
})
const card = obj<Card>({ who: any, withWhat: any, when: any, skipIf: any, leftOpen: flag, early: count, later: count, others: count })
const shown = obj<Shown>({
  ...roundTable, kind: oneOf('first', 'new-words', 'same-words'), answers: list(answer, 5),
  seats: list(obj<Shown['seats'][number]>({
    seat, state: oneOf('answered', 'no-answer', 'locked-not-opened', 'opened-late', 'did-not-match', 'refused'),
  }), 5, 5),
  goals: list(goal), salt: any, entryAt: num(0), reading, habit,
  reasons: list(obj<Shown['reasons'][number]>({ seat, reason }), 5),
  coachReading: maybe(coachReading), feelCount: maybe(obj<NonNullable<Shown['feelCount']>>({ sure: whole(0, 5), guessing: whole(0, 5) })),
})

type Phase<K extends View['phase']> = Extract<View, { phase: K }>
const view = tagged<View, 'phase'>('phase', {
  lobby: obj<Phase<'lobby'>>({
    phase: oneOf('lobby'), seats: list(obj<Phase<'lobby'>['seats'][number]>({ seat, joined: flag, code: orNull(any) }), 5, 5),
    habits: orNull(list(habitEarly)),
  }),
  'waiting-for-coach': obj<Phase<'waiting-for-coach'>>({ phase: oneOf('waiting-for-coach') }),
  writing: obj<Phase<'writing'>>({
    phase: oneOf('writing'), roundId: any, scene, notes, habit: habitEarly, before: orNull(shown), seats: maybe(seats), habits: maybe(list(habitEarly)),
  }),
  drawing: obj<Phase<'drawing'>>({ phase: oneOf('drawing'), round, mine: orNull(answer), myReason: orNull(reason) }),
  'coach-waiting': obj<Phase<'coach-waiting'>>({
    phase: oneOf('coach-waiting'), round, lockedCount: whole(0, 5), reasonCount: whole(0, 5), revealFrom: any, goals: list(goal), habit: habitEarly,
  }),
  revealed: obj<Phase<'revealed'>>({ phase: oneOf('revealed'), now: shown, before: orNull(shown), control: orNull(shown) }),
  guessing: obj<Phase<'guessing'>>({
    phase: oneOf('guessing'), round, aboutSeat: seat, myGuess: orNull((raw, at) => parseDraft(raw, at)),
  }),
  finished: obj<Phase<'finished'>>({ phase: oneOf('finished'), line: any, card, mine: orNull(any) }),
})
type Reply<K extends ServerMsg['type']> = Extract<ServerMsg, { type: K }>
const serverMsg = tagged<ServerMsg, 'type'>('type', {
  welcome: obj<Reply<'welcome'>>({ type: oneOf('welcome'), role: oneOf<'coach' | 'screen' | Seat>('coach', 'screen', 1, 2, 3, 4, 5), token: any }),
  view: obj<Reply<'view'>>({ type: oneOf('view'), view }),
  refused: obj<Reply<'refused'>>({ type: oneOf('refused'), field: any, why: any, fix: any }),
  'new-code': obj<Reply<'new-code'>>({ type: oneOf('new-code'), seat, code: any }),
})

// A room with no server. Phones read these in Rust, so this keeps the shapes in types.ts and in Rust the same.
type Near<K extends NearbyMsg['type']> = Extract<NearbyMsg, { type: K }>
const five = list(orNull(any), 5, 5)
const nearbyMsg = () => tagged<NearbyMsg, 'type'>('type', {
  join: obj<Near<'join'>>({ type: oneOf('join'), seatCode: any, keyHash: any }),
  joined: obj<Near<'joined'>>({ type: oneOf('joined'), keyHashes: five }),
  key: obj<Near<'key'>>({ type: oneOf('key'), seat, phoneKey: any }),
  keys: obj<Near<'keys'>>({ type: oneOf('keys'), phoneKeys: five }),
  round: obj<Near<'round'>>({ type: oneOf('round'), round }),
  commit: obj<Near<'commit'>>({ type: oneOf('commit'), roundId: any, seat, hash: any, signature: any }),
  list: obj<Near<'list'>>({ type: oneOf('list'), roundId: any, hashes: five, signatures: five }),
  'list-signed': obj<Near<'list-signed'>>({ type: oneOf('list-signed'), roundId: any, seat, signature: any }),
  'all-signed': obj<Near<'all-signed'>>({ type: oneOf('all-signed'), roundId: any, signatures: five }),
  open: obj<Near<'open'>>({ type: oneOf('open'), roundId: any, seat, draft: parseDraft, secret: any }),
  reason: obj<Near<'reason'>>({ type: oneOf('reason'), roundId: any, seat, reason }),
  opened: obj<Near<'opened'>>({
    type: oneOf('opened'), roundId: any, arrows: list(obj<Near<'opened'>['arrows'][number]>({ answer, secret: any, late: flag }), 5),
  }),
  'coach-open': obj<Near<'coach-open'>>({ type: oneOf('coach-open'), roundId: any, goals: list(goal), salt: any }),
})

// The rounds that live rooms play, as they are uploaded. An unknown field is refused, so nothing can ride along.
const sceneRecord = obj<SceneRecord>({
  schema: oneOf(1), scene, habitId: id, spot: list(point, MAX.points, 3), spotLevel: level, similarId: id, entryAt: num(0, MAX.seconds),
  roundEndsAt: num(0, MAX.seconds), pickedBecause: text(256, 1), approvedBy: oneOf('coach', 'us'), approvedAt: any, use: oneOf('solo', 'room'),
})
export type RoundsFile = { madeUp: boolean; habits: Habit[]; scenes: SceneRecord[] }
const roundsFile = obj<RoundsFile>({ madeUp: flag, habits: list(habit, 500, 1), scenes: list(sceneRecord, 500, 2) })
export const parseRounds = (raw: unknown): RoundsFile => roundsFile(raw, '')

export const parseNearbyMsg = (raw: unknown): NearbyMsg => nearbyMsg()(raw, '')
export const parseClientMsg = (raw: unknown): ClientMsg => clientMsg(raw, '')
export const parseServerMsg = (raw: unknown): ServerMsg => serverMsg(raw, '')
