// Every sentence the reveal can say. Each one comes from the reading, never from a guess.
import { ourTurret, perspective } from '../us.ts'
import { inSpot } from '@duck/reader'
import type { Answer, Card, Count, HabitEarly, Reading, Seat, Shown } from '@duck/contracts'
import { finalLine, goalResult } from '../local/lines.ts'
import { answerSource, sourceWords, type Source } from '../ui/source.ts'
import { dates, share } from '../ui/words.ts'
import { stopsAt } from './replay.ts'

export const arrowCount = (n: number) => `${n} ${n === 1 ? 'arrow' : 'arrows'}`
export const and = (list: (string | number)[]) => (list.length < 2 ? String(list[0] ?? '') : `${list.slice(0, -1).join(', ')} and ${list.at(-1)}`)
export const seatsSay = (seats: Seat[]) => `${seats.length === 1 ? 'Seat' : 'Seats'} ${and(seats)}`

export const countPlans = (r: Reading) => {
  const n = r.groups.reduce((s, g) => s + g.length, 0)
  return n ? `${arrowCount(n)}, ${r.groups.length === 1 ? '1 plan' : `${r.groups.length} plans`}.` : 'Nobody answered.'
}
/** Somebody goes to the right place, but only after the entry is there. */
export const isLate = ({ reading: r, entryAt }: Pick<Shown, 'reading' | 'entryAt'>) => r.sure && r.owner === 'nobody' && r.arrivals.some((a) => a.at !== null && a.at > entryAt)

export function spotLine({ reading: r, entryAt }: Pick<Shown, 'reading' | 'entryAt'>): string {
  if (!r.sure) return 'Too close to call.'
  if (r.owner === 'many') return `${arrowCount(r.seats.length)} go to the same spot.`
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
  const arrivals = ticks(s).filter((t) => t.there)
  const first = arrivals[0]
  if (!first) return 'Nobody reaches the spot.'
  const tied = arrivals.filter((t) => t.at - first.at < 0.05)
  const next = arrivals[tied.length]
  const lead = s.entryAt - first.at
  const gapWords = (seconds: number) => seconds < 1 ? 'less than 1 s' : sec(seconds)
  const entry = lead === 0 ? 'together with the entry' : `${gapWords(Math.abs(lead))} ${lead > 0 ? 'before' : 'after'} the entry`
  const gap = next ? ` Seat ${next.seat} comes ${gapWords(next.at - first.at)} later.` : ''
  const who = tied.length === 1 ? `Seat ${first.seat} is there first` : `${seatsSay(tied.map(t => t.seat))} reach the spot together`
  return `${who}, at ${sec(first.at)}, ${entry}.${gap}`
}

const WHEN = { buy: 'before the round started', s0to20: 'in the first 20 seconds', s20to40: 'between second 20 and second 40', after: 'after second 40' } as const
/** When they set it in the early rounds. Always with the count and the dates. */
export function whenLine({ timing, early, ability, id }: Pick<HabitEarly, 'timing' | 'early' | 'ability'> & { id?: string }): string {
  const [when, hits] = (Object.keys(WHEN) as (keyof typeof WHEN)[]).map((k) => [k, timing[k]] as const).reduce((best, x) => (x[1] > best[1] ? x : best))
  return `${id === ourTurret ? 'We' : 'They'} set the ${ability.toLowerCase()} ${WHEN[when]} in ${hits} of ${early.rounds} rounds, ${dates(early)}.`
}

export function groupLine(s: Pick<Shown, 'answers'>, alone: boolean, sawBefore: boolean): string {
  const n = s.answers.length
  const who = alone && n === 5 ? 'All five are you.' : n ? `${n} ${n === 1 ? 'seat' : 'seats'} answered.` : 'Nobody answered.'
  const repeat = alone ? (sawBefore ? ' You saw this round before.' : ' You had not seen this round before.') : sawBefore ? ' This browser has shown this round before.' : ''
  return `${who} 1 round, played live, not a recording.${repeat}`
}

/** The round where plans split the most comes first. After that, the one that left the spot open longest. */
export const worstFirst = <T extends Pick<Shown, 'reading'>>(rounds: T[]): T[] =>
  rounds.toSorted((a, b) => b.reading.groups.length - a.reading.groups.length || b.reading.uncoveredFor - a.reading.uncoveredFor)

type CardRound = Pick<Shown, 'habit' | 'scene' | 'answers'>

export function lineSource({ habit, scene, answers }: CardRound, alone: boolean): Source {
  if (habit.id === ourTurret && !alone && answers.length > 0) return { from: 'answered', by: 'coach' }
  if (habit.state === 'dead') return { from: 'counted', madeUp: scene.madeUp }
  return answerSource(alone, answers.length)
}

const count = (name: string, c: Count) => `${name}: ${share(c)}, ${dates(c)}`
/** The card as plain text for a team chat. Every count keeps its dates. */
export function cardText(line: string, card: Card, s: CardRound, alone = false): string {
  const { habit } = s
  const gone = habit.state === 'dead'
  const counted = sourceWords({ from: 'counted', madeUp: s.scene.madeUp })
  const answered = sourceWords(answerSource(alone, s.answers.length))
  return [
    ...(habit.id === ourTurret ? [perspective(alone, s.answers.length), 'Our change near Bakery door'] : []),
    `${habit.team} on ${habit.map}, ${habit.side}. For the day before, not for the match.`,
    sourceWords(lineSource(s, alone)), line, ...(gone ? [answered] : []), ...(gone && !card.leftOpen ? [`Our plan was: ${finalLine(card)}`] : []),
    counted, count('Before', card.early), count('After', card.later), count('Other teams', card.others),
    ...(s.scene.madeUp ? ['Made-up teams on a made-up map.'] : []),
  ].join('\n')
}

export function summary(s: Shown) {
  return countPlans(s.reading) + ' ' + spotLine(s)
}
