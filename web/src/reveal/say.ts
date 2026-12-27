// Every sentence the reveal can say. Each one comes from the reading, never from a guess.
import { ourTurret, perspective } from '../us.ts'
import { inSpot } from '@duck/reader'
import type { Answer, Card, Count, HabitEarly, Reading, Seat, Shown } from '@duck/contracts'
import { finalLine, goalResult } from '../local/lines.ts'
import { sourceWords } from '../ui/source.ts'
import { dates, share } from '../ui/words.ts'
import { stopsAt } from './replay.ts'

const people = (n: number) => (n === 1 ? '1 person' : `${n} people`)
export const and = (list: (string | number)[]) => (list.length < 2 ? String(list[0] ?? '') : `${list.slice(0, -1).join(', ')} and ${list.at(-1)}`)
export const seatsSay = (seats: Seat[]) => `${seats.length === 1 ? 'Seat' : 'Seats'} ${and(seats)}`

export const countPlans = (r: Reading) => {
  const n = r.groups.reduce((s, g) => s + g.length, 0)
  return n ? `${people(n)}, ${r.groups.length === 1 ? '1 plan' : `${r.groups.length} plans`}.` : 'Nobody answered.'
}
/** The same count for a screen reader. One person may have drawn every arrow, so it counts arrows. */
export const inArrows = (text: string) => text.replace(/\b(\d+) (?:people|person)\b/g, (_, n: string) => `${n} ${n === '1' ? 'arrow' : 'arrows'}`)
/** Somebody goes to the right place, but only after the entry is there. */
export const isLate = ({ reading: r, entryAt }: Pick<Shown, 'reading' | 'entryAt'>) => r.sure && r.owner === 'nobody' && r.arrivals.some((a) => a.at !== null && a.at > entryAt)

export function spotLine({ reading: r, entryAt }: Pick<Shown, 'reading' | 'entryAt'>): string {
  if (!r.sure) return 'Too close to call.'
  if (r.owner === 'many') return `${r.seats.length} people go to the same spot.`
  if (r.owner === 'one') return `Only seat ${r.seats[0]} gets there in time.`
  return isLate({ reading: r, entryAt }) ? 'Right place, but the entry gets there first.' : 'Nobody goes to that spot.'
}

export function goalLine({ reading: r, goals }: Pick<Shown, 'reading' | 'goals'>): string {
  const result = goalResult(r)
  if (result === 'uncertain') return 'A small wobble in one arrow would change this, so we do not score it.'
  return result === 'met' ? 'This matches an answer the coach marked.' : `This does not match ${goals.length === 1 ? 'the answer' : 'any answer'} the coach marked. The words left this open.`
}

export const openLine = (r: Reading) => (r.uncoveredFor > 0 ? `The spot stays open for ${r.uncoveredFor.toFixed(0)} s after the entry comes.` : 'The spot is covered when the entry comes.')

export const KIND = { first: 'First words', 'new-words': 'New words', 'same-words': 'Same words again' } as const

/** An ability used at a spot the habit has left. It says where it went, never that anybody did something wrong. */
export function spentLine({ reading: r, habit }: Pick<Shown, 'reading' | 'habit'>): string | null {
  if (habit.state !== 'dead' || !r.usedAbility.length) return null
  return r.usedAbility.length === 1 ? `Seat ${r.usedAbility[0]} used an ability here. It was spent where this habit has stopped.`
    : `${seatsSay(r.usedAbility)} used abilities here. They were spent where this habit has stopped.`
}

export type Tick = { seat: Seat; at: number; there: boolean }
/** One tick for each player who answered: when they reach the spot, or when they stop somewhere else. */
export const ticks = (s: Pick<Shown, 'answers' | 'reading'>): Tick[] =>
  s.answers.map((a) => {
    const at = s.reading.arrivals.find((x) => x.seat === a.seat)?.at ?? null
    return { seat: a.seat, at: at ?? stopsAt(a), there: at !== null }
  }).sort((a, b) => a.at - b.at || a.seat - b.seat)

/** The second beside an arrowhead. An arrow that ends in the spot says when it got there. One that only runs through it says when it stops. */
export const headAt = (s: Pick<Shown, 'reading' | 'notes'>, a: Answer) =>
  (inSpot(a.path.at(-1)!, s.notes.spot) ? s.reading.arrivals.find((x) => x.seat === a.seat)?.at : null) ?? stopsAt(a)

const sec = (n: number) => `${Math.round(n)} s`
/** Who reaches the spot first, and the gap to the next one or to the entry. */
export function firstLine(s: Pick<Shown, 'answers' | 'reading' | 'entryAt'>): string {
  const [first, next] = ticks(s).filter((t) => t.there)
  if (!first) return 'Nobody reaches the spot.'
  const lead = Math.round(s.entryAt) - Math.round(first.at)
  const entry = lead > 0 ? `${lead} s before the entry` : lead < 0 ? `${-lead} s after the entry` : 'together with the entry'
  const gap = next ? ` Seat ${next.seat} comes ${Math.round(next.at) === Math.round(first.at) ? 'at the same time' : `${Math.round(next.at) - Math.round(first.at)} s later`}.` : ''
  return `Seat ${first.seat} is there first, at ${sec(first.at)}, ${entry}.${gap}`
}

const WHEN = { buy: 'before the round started', s0to20: 'in the first 20 seconds', s20to40: 'between second 20 and second 40', after: 'after second 40' } as const
/** When they set it in the early rounds. Always with the count and the dates. */
export function whenLine({ timing, early, ability, id }: Pick<HabitEarly, 'timing' | 'early' | 'ability'> & { id?: string }): string {
  const [when, hits] = (Object.keys(WHEN) as (keyof typeof WHEN)[]).map((k) => [k, timing[k]] as const).reduce((best, x) => (x[1] > best[1] ? x : best))
  return `${id === ourTurret ? 'We' : 'They'} set the ${ability.toLowerCase()} ${WHEN[when]} in ${hits} of ${early.rounds} rounds, ${dates(early)}.`
}

/** How many people, how many rounds, live or recorded, and if they saw this round before. */
export function groupLine(s: Pick<Shown, 'answers'>, alone: boolean, sawBefore: boolean): string {
  const who = alone ? 'All five are you' : people(s.answers.length)
  return `${who}. 1 round, played live, not a recording. ${sawBefore ? (alone ? 'You saw this round before.' : 'This group saw this round before.') : (alone ? 'You had not seen this round before.' : 'This group had not seen this round before.')}`
}

/** The round where people split the most comes first. After that, the one that left the spot open longest. */
export const worstFirst = <T extends Pick<Shown, 'reading'>>(rounds: T[]): T[] =>
  rounds.toSorted((a, b) => b.reading.groups.length - a.reading.groups.length || b.reading.uncoveredFor - a.reading.uncoveredFor)

const count = (name: string, c: Count) => `${name}: ${share(c)}, ${dates(c)}`
/** The card as plain text for a team chat. Every count keeps its dates. */
export function cardText(line: string, card: Card, s: Pick<Shown, 'habit' | 'scene'>, alone = false): string {
  const { habit } = s
  const gone = habit.state === 'dead'
  const counted = sourceWords({ from: 'counted', madeUp: s.scene.madeUp })
  const answered = sourceWords({ from: 'answered', by: alone ? 'you' : 'team' })
  return [
    ...(habit.id === ourTurret ? [perspective(alone), 'Our change near Bakery door'] : []),
    `${habit.team} on ${habit.map}, ${habit.side}. For the day before, not for the match.`,
    gone ? counted : answered, line, ...(gone && !card.leftOpen ? [answered, `Our plan was: ${finalLine(card)}`] : []),
    counted, count('Before', card.early), count('After', card.later), count('Other teams', card.others),
    ...(s.scene.madeUp ? ['Made-up teams on a made-up map.'] : []),
  ].join('\n')
}

/** In the other team's seats, count drawings even when one person fills every seat. */
export function summary(s: Shown) {
  const text = countPlans(s.reading) + ' ' + spotLine(s)
  return s.habit.id === ourTurret ? inArrows(text) : text
}
