// Checks the file of rounds that live rooms play, before it is uploaded.
import { readFileSync } from 'node:fs'
import { MAX, ParseError, parseRounds, type RoundsFile } from '../contracts/src/parse.ts'
import { Refusal } from './pack_season.ts'

export const ROOMS_LIMIT = 1_000_000
const DAY = /^\d{4}-\d\d-\d\d$/
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

/** Dates are days, matches are M1, M2, and no other text may hold a time of day. Names of fields only, never what was in them. */
export function textFaults(value: unknown, at = ''): string[] {
  if (Array.isArray(value)) return value.flatMap((v) => textFaults(v, at))
  if (value && typeof value === 'object') return Object.entries(value).flatMap(([key, v]) => textFaults(v, key))
  if (typeof value !== 'string') return []
  const good = ['date', 'from', 'to', 'approvedAt'].includes(at) ? DAY.test(value)
    : at === 'match' ? /^M[1-9]\d{0,7}$/.test(value)
    : value.length <= 256 && !/\p{Cc}|\b\d{1,2}:\d\d\b/u.test(value)
  return good ? [] : [at]
}

/** `solo` holds every id of the public season. A live round must have none of them, because their answers are public. */
export function checkedRounds(path: string, solo: Set<string>, madeUp: boolean): { text: string; rounds: RoundsFile } {
  let raw: unknown
  let source: string
  try {
    source = new TextDecoder('utf-8', { fatal: true }).decode(readFileSync(path))
    raw = JSON.parse(source)
  } catch { throw new Refusal('Cannot read the rooms file as JSON.') }
  let rounds: RoundsFile
  try { rounds = parseRounds(raw) } catch (error) {
    // A field we do not know can be named after a person, so the place is given without it.
    const field = error instanceof ParseError && error.why !== 'is not one we know' ? error.field.replace(/\d+/g, '*') : 'an unknown field'
    throw new Refusal('Rooms file: check ' + field + '.')
  }
  const faults = [...new Set(textFaults(rounds))]
  if (faults.length) throw new Refusal('Rooms file: wrong text in ' + faults.join(', ') + '.')
  const { habits, scenes } = rounds
  const ids = [...habits.map((h) => h.id), ...scenes.map((s) => s.scene.id)]
  if (new Set(ids).size !== ids.length) throw new Refusal('Rooms file: an id is used twice.')
  if (ids.some((id) => solo.has(id))) throw new Refusal('Rooms file: a habit or round is also in the public season.')
  if (rounds.madeUp !== madeUp || scenes.some((s) => s.scene.madeUp !== madeUp)) throw new Refusal('Rooms file: madeUp is not the same as in the season.')
  for (const h of habits) if (!scenes.some((s) => s.habitId === h.id)) throw new Refusal('Rooms file: a habit has no round.')
  for (const s of scenes) {
    const habit = habits.find((h) => h.id === s.habitId)
    const pair = scenes.find((o) => o.scene.id === s.similarId)
    const seats = s.scene.players.flatMap((p) => p.seat ?? []).sort()
    if (s.use !== 'room' || !habit || !same(habit.spot, s.spot) || habit.spotLevel !== s.spotLevel || !pair || pair === s || pair.habitId !== s.habitId
      || !(s.entryAt > 0 && s.entryAt < s.roundEndsAt) || !same(seats, [1, 2, 3, 4, 5]) || s.scene.players.some((p) => p.ours !== (p.seat !== null)))
      throw new Refusal('Rooms file: a round does not agree with its habit, its pair or its seats.')
  }
  // A dot past the limits of a drawing would leave that player unable to lock anything.
  const far = [...habits.flatMap((h) => h.spot), ...scenes.flatMap((s) => s.scene.players)].some(({ x, y }) => Math.min(x, y) < 0 || Math.max(x, y) > MAX.metres)
  if (far) throw new Refusal('Rooms file: a player or a spot is off the map.')
  const text = JSON.stringify(rounds)
  if (Buffer.byteLength(text) > ROOMS_LIMIT) throw new Refusal('Rooms file: over ' + ROOMS_LIMIT + ' bytes.')
  return { text, rounds }
}
