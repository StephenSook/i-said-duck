// Every sentence the reveal can say. Each one comes from the reading, never from a guess.
import { ourTurret, perspective } from '../us.ts'
import { inSpot } from '@duck/reader'
import type { Answer, Card, HabitEarly, Reading, Seat, Shown } from '@duck/contracts'
import { runLabel, SKIPPED, type RunSource } from '../local/recorded.ts'
import type { CoachReading, LocalShown } from '../local/room.ts'
import { calledNotClearing, clearedSeats, finalLine, goalResult, newPlan, type Evidence } from '../local/lines.ts'
import { answerSource, sourceWords, type Source } from '../ui/source.ts'
import { dates, mixedPatches, nice, share } from '../ui/words.ts'
import { stopsAt } from './replay.ts'

export const arrowCount = (n: number) => `${n} ${n === 1 ? 'arrow' : 'arrows'}`
export const and = (list: (string | number)[]) => (list.length < 2 ? String(list[0] ?? '') : `${list.slice(0, -1).join(', ')} and ${list.at(-1)}`)
export const seatsSay = (seats: Seat[]) => `${seats.length === 1 ? 'Seat' : 'Seats'} ${and(seats)}`

export const seatState = {
  answered: '', 'no-answer': 'no answer', refused: 'arrow refused',
  'opened-late': 'late arrow accepted', 'locked-not-opened': 'arrow still locked', 'did-not-match': 'arrow did not match the lock',
} satisfies Record<Shown['seats'][number]['state'], string>

export const countPlans = (r: Reading) => {
  const n = r.groups.reduce((s, g) => s + g.length, 0)
  return n ? `${arrowCount(n)}, ${r.groups.length === 1 ? '1 plan' : `${r.groups.length} plans`}.` : 'Nobody answered.'
}
export const stayedPut = (s: Pick<Shown, 'answers'>) => s.answers.length > 0 && s.answers.every(a => a.hold)

/** Said beside the title when the call asked for a seat and other seats cleared it. */
export function callLine(shown: Evidence) {
  const seat = calledNotClearing(shown)
  return seat ? `The call named Seat ${seat}.` : ''
}

export const coachCredit = 'The coach read it this way.'

function coachTitle(choice: CoachReading) {
  if (choice === 'unsure') return 'The coach cannot tell.'
  return choice.length ? seatsSay(choice) + ' cleared it.' : 'Nobody cleared it.'
}

export function ourLine(reading: Reading) {
  if (!reading.sure) return 'Our reading was too close to call.'
  const seats = clearedSeats({ reading })
  return 'Our reading was that ' + (seats.length ? seatsSay(seats) : 'nobody') + ' cleared it.'
}

export function jobTitle(shown: Evidence) {
  if (shown.coachReading) return coachTitle(shown.coachReading)
  const { answers, reading, goals } = shown
  const call = callLine(shown)
  if (!reading.groups.length || answers?.every(a => a.hold) && !call || goalResult(shown).status !== 'met') return ''
  const goal = goals.find((_, i) => reading.goalsMet[i])
  if (goal?.how === 'ignore') return 'Nobody spent anything here.'
  if (goal?.how === 'go-around') return 'Everybody kept clear.'
  const seats = reading.arrivals.filter(a => a.cleared && (!answers || answers.some(b => b.seat === a.seat))).map(a => a.seat).sort()
  return seats.length ? `${seatsSay(seats)} ${call ? 'cleared it' : seats.length === 1 ? 'has the job' : 'have the job'}.` : ''
}

export function resultLines(s: Evidence & Pick<Shown, 'answers'>) {
  const call = callLine(s)
  if (!s.coachReading && stayedPut(s) && !call) return { title: s.answers.length === 5 ? 'Nobody moved.' : `${s.answers.length} stayed put.` }
  const job = jobTitle(s)
  const count = countPlans(s.reading)
  return job ? { title: job, call: call || undefined, count } : { title: count }
}

export const resultTitle = (s: Shown) => resultLines(s).title

export function extraWalkers({ reading, coachReading }: Evidence) {
  if (coachReading === 'unsure') return ''
  if (coachReading) {
    const seats = reading.arrivals.filter(a => a.at !== null && !coachReading.includes(a.seat)).map(a => a.seat)
    return seats.length ? seatsSay(seats) + ' went there without clearing it.' : ''
  }
  const others = reading.arrivals.filter(a => a.at !== null && !a.cleared).length
  if (!others || !reading.arrivals.some(a => a.cleared)) return ''
  return reading.arrivals.some(a => a.cleared && a.at !== null) ? `${number[others]} more went too.` : `${number[others]} went there.`
}
/** Somebody goes to the right place, but only after the entry is there. */
export const isLate = ({ reading: r, entryAt }: Pick<Shown, 'reading' | 'entryAt'>) => r.sure && r.owner === 'nobody' && r.arrivals.some((a) => a.at !== null && a.at > entryAt)

type Result = { word: string; line: string; lit: Seat[]; outline?: boolean }

/** A clear can come from an ability without anyone walking into the spot. */
type SpotReading = Evidence & Pick<Shown, 'entryAt'>
export function spotResult(shown: SpotReading): Result {
  const { reading: r, entryAt, coachReading } = shown
  if (coachReading) {
    const lit = clearedSeats(shown)
    const word = coachReading === 'unsure' ? 'Not sure' : !lit.length ? 'No clear' : lit.length === 1 ? seatsSay(lit) : lit.length + ' cleared'
    return { word, line: coachTitle(coachReading), lit }
  }
  if (!r.groups.length) return { word: 'Nobody answered.', line: '', lit: [] }
  const { status, reason } = goalResult(shown)
  if (status === 'uncertain') return { word: 'Too close to call', line: reason ?? 'Too close to call.', lit: [] }
  const clears = r.arrivals.filter(a => a.cleared).map(a => a.seat)
  const lit = [...new Set([...r.seats, ...clears])].sort()
  if (lit.length > r.seats.length) {
    const walkers = r.seats.filter(seat => !clears.includes(seat))
    const cover = `${seatsSay(clears)} cover${clears.length === 1 ? 's' : ''} the spot with an ability.`
    const reach = walkers.length ? ` ${seatsSay(walkers)} reach${walkers.length === 1 ? 'es' : ''} the spot in time.` : ''
    return { word: 'Covered', line: cover + reach, lit }
  }
  if (r.owner === 'many') return { word: arrowCount(lit.length), line: `${seatsSay(lit)} reach the spot in time.`, lit }
  if (r.owner === 'one') return { word: `Seat ${lit[0]}`, line: `Only seat ${lit[0]} gets there in time.`, lit }
  if (isLate({ reading: r, entryAt })) {
    const late = r.arrivals.filter(a => a.at !== null && a.at > entryAt).map(a => a.seat)
    return { word: 'Attackers go in first', line: `${seatsSay(late)} reach${late.length === 1 ? 'es' : ''} the spot after the first attacker goes in.`, lit }
  }
  if (r.usedAbility.length) {
    const use = r.usedAbility.length === 1 ? 'uses an ability' : 'use abilities'
    return { word: 'Attackers go in first', line: `${seatsSay(r.usedAbility)} ${use} after the first attacker goes in.`, lit }
  }
  if (status === 'met') return { word: 'The spot', line: '', lit }
  return { word: 'Nobody took this job.', line: 'Nobody goes to that spot.', lit, outline: true }
}

export const spotLine = (s: SpotReading) => spotResult(s).line

const number = ['Nobody', 'One', 'Two', 'Three', 'Four', 'Five']

/** Walking into the spot and clearing it with an ability are separate facts. */
export function requestLine(shown: Evidence, alone: boolean) {
  if (shown.coachReading) return coachTitle(shown.coachReading)
  const { reading: r, goals } = shown
  const { status, reason } = goalResult(shown)
  if (reason || status === 'uncertain' || !goals.length) return reason ?? ''
  const asked = alone ? 'You asked for' : 'The coach asked for'
  const goal = goals.find((g, i) => r.goalsMet[i] && !(g.how === 'go-around' && shown.answers?.every(a => a.hold))) ?? goals[0]!
  if (goal.how === 'ignore') return `${asked} no abilities here. ${number[r.usedAbility.length]} used one.`
  if (goal.how === 'go-around') {
    if (status === 'met') return `${asked} a way around. They kept clear.`
    return `${asked} a way around. ${r.usedAbility.length ? 'An ability was used here.' : 'Someone went in.'}`
  }
  const clear = r.arrivals.filter(a => a.cleared).length
  const others = r.arrivals.filter(a => a.at !== null && !a.cleared).length
  const want = goal.who === 'one' ? 'one' : 'a clear'
  if (!clear) {
    if (!others) return `${asked} ${want}. Nobody went there.`
    return `${asked} ${want}. ${number[others]} went. ${r.usedAbility.length ? 'Nobody cleared it in time.' : 'Nobody used an ability there.'}`
  }
  return [`${asked} ${want}. ${number[clear]} cleared it.`, extraWalkers(shown), callLine(shown)].filter(Boolean).join(' ')
}

export function goalLine(shown: Evidence, big = false): string {
  const { goals } = shown
  const { status: result, reason } = goalResult(shown)
  if (reason) return reason
  if (big || !shown.reading.groups.length) return ''
  if (result === 'uncertain') return 'A small wobble in one arrow would change this, so we do not score it.'
  if (!shown.coachReading && result === 'met' && goals.some((g, i) => g.how === 'clear-with-ability' && g.who === 'one' && shown.reading.goalsMet[i])
    && shown.reading.arrivals.some(a => !a.cleared && a.at !== null)) return requestLine(shown, false)
  if (result === 'met') return ['This matches an answer the coach marked.', callLine(shown)].filter(Boolean).join(' ')
  return `This does not match ${goals.length === 1 ? 'the answer' : 'any answer'} the coach marked. The words left this open.`
}

export function openLine(r: Reading) {
  if (!r.sure || !r.groups.length) return ''
  const time = r.uncoveredFor < 1 ? 'less than 1 s' : sec(r.uncoveredFor)
  return r.uncoveredFor > 0 ? `The spot stays open for ${time} after the first attacker goes in.` : 'The spot is covered when the first attacker goes in.'
}

export const KIND = { first: 'First words', 'new-words': 'New words', 'same-words': 'Same words again' } as const

/** An ability used at a spot the habit has left. It says where it went, never that anybody did something wrong. */
export function spentLine({ reading: r, habit }: Pick<Shown, 'reading' | 'habit'>): string | null {
  if (!r.sure || habit.state !== 'dead' || !r.usedAbility.length) return null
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

/** The one time a page gives an arrow. If it ends in the spot, when it got there. If not, when it stops. */
export const headAt = (s: Pick<Shown, 'reading' | 'notes'>, a: Answer) =>
  (inSpot(a.path.at(-1)!, s.notes.spot) ? s.reading.arrivals.find((x) => x.seat === a.seat)?.at : null) ?? stopsAt(a)

const sec = (n: number) => `${Math.round(n)} s`
/** Who reaches the spot first, and the gap to the next one or to the entry. */
export function firstLine(s: Pick<Shown, 'answers' | 'reading' | 'entryAt'>): string {
  if (!s.answers.length) return 'Nobody answered.'
  const arrivals = ticks(s).filter((t) => t.there)
  const first = arrivals[0]
  if (!first) return 'Nobody reaches the spot.'
  const tied = arrivals.filter((t) => t.at - first.at < 0.05)
  const next = arrivals[tied.length]
  const lead = s.entryAt - first.at
  const gapWords = (seconds: number) => seconds < 1 ? 'less than 1 s' : sec(seconds)
  const entry = lead === 0 ? 'as the first attacker goes in' : `${gapWords(Math.abs(lead))} ${lead > 0 ? 'before' : 'after'} the first attacker goes in`
  const gap = next ? ` Seat ${next.seat} comes ${gapWords(next.at - first.at)} later.` : ''
  const who = tied.length === 1 ? `Seat ${first.seat} is there first` : `${seatsSay(tied.map(t => t.seat))} reach the spot together`
  return `${who}, at ${sec(first.at)}, ${entry}.${gap}`
}

const WHEN = { buy: 'before the round started', s0to20: 'in the first 20 seconds', s20to40: 'between second 20 and second 40', after: 'after second 40' } as const
/** When they set it in the early rounds. Always with the count and the dates. */
export function whenLine({ timing, early, ability, id, boxes }: HabitEarly): string {
  const [when, hits] = (Object.keys(WHEN) as (keyof typeof WHEN)[]).map((k) => [k, timing[k]] as const).reduce((best, x) => (x[1] > best[1] ? x : best))
  return `${id === ourTurret ? 'We' : 'They'} set the ${ability.toLowerCase()} ${WHEN[when]} in ${hits} of ${early.rounds} rounds, ${dates(early)}${mixedPatches(boxes, 'early')}.`
}

export function groupLine({ answers, kind }: Pick<Shown, 'answers'> & Partial<Pick<Shown, 'kind'>>, alone: boolean, sawBefore?: boolean, recorded = false): string {
  const n = answers.length
  const mode = recorded ? 'recorded' : 'live'
  const seats = `${n} ${n === 1 ? 'seat' : 'seats'} answered.`
  if (alone) {
    const seen = sawBefore === undefined ? 'We do not know if you saw it before.' : sawBefore ? 'You saw this round before.'
      : kind && kind !== 'first' ? 'A different round.' : 'Your first look in this session.'
    if (!n) return `Nobody answered. 1 round alone. ${seen}`
    return `1 person alone. ${n === 5 ? 'All five are you.' : seats} 1 round. ${seen}`
  }
  const repeat = sawBefore ? ' This browser has shown this round before.' : ''
  if (!n) return `Nobody answered. 1 ${mode} round.${repeat}`
  return `${seats} 1 ${mode} round.${repeat} We do not know how many people played or who saw it before.`
}

/** The round where plans split the most comes first. After that, the one that left the spot open longest. */
export const worstFirst = <T extends Pick<Shown, 'reading'>>(rounds: T[]): T[] =>
  rounds.toSorted((a, b) => b.reading.groups.length - a.reading.groups.length || b.reading.uncoveredFor - a.reading.uncoveredFor)

type CardRound = Pick<Shown, 'habit' | 'scene' | 'answers'> & Partial<Pick<LocalShown, 'coachReading' | 'reading'>>

export type CardRecording = RunSource & { wording: string; comparison: string | null }

export function cardCaption(s: CardRound, alone: boolean, sawBefore?: boolean, recording?: CardRecording) {
  if (!recording) {
    const group = groupLine(s, alone, sawBefore)
    if (!s.coachReading || !s.reading) return group
    return [coachCredit + ' ' + coachTitle(s.coachReading), ourLine(s.reading), group].join('\n')
  }
  const seen = recording.sawRoundBefore ? ' They saw this round before.' : ''
  const visitor = recording.comparison ? `You\n${recording.comparison}` : SKIPPED
  return `${runLabel(recording)} "${recording.wording}"${seen}\n${visitor}`
}

export function lineSource({ habit, scene, answers }: CardRound, alone: boolean, card: Card): Source {
  if (habit.id === ourTurret && !alone && answers.length > 0) return { from: 'answered', by: 'coach' }
  if (habit.state === 'dead' && !newPlan(card)) return { from: 'counted', madeUp: scene.madeUp }
  return answerSource(alone, answers.length)
}

export function habitCounts({ team, ability, boxes }: HabitEarly, card: Card) {
  const habit = `${team} set the ${ability.toLowerCase()} here`
  return [
    ['Early', habit, card.early, dates(card.early) + mixedPatches(boxes, 'early')],
    ['Later', habit, card.later, dates(card.later) + mixedPatches(boxes, 'later')],
    ['Other teams', '', card.others, dates(card.others)],
  ] as const
}
/** The card as plain text for a team chat. Every count keeps its dates. */
export function cardText(line: string, card: Card, s: CardRound, alone = false, sawBefore?: boolean, recording?: CardRecording): string {
  const { habit } = s
  const gone = habit.state === 'dead' && !newPlan(card)
  const counted = sourceWords({ from: 'counted', madeUp: s.scene.madeUp })
  const answered = sourceWords(answerSource(alone, s.answers.length))
  return [
    ...(habit.id === ourTurret ? [perspective(alone, s.answers.length), 'Our change near Bakery door'] : []),
    `${habit.team} on ${nice(habit.map)}, ${habit.side}. For the day before, not for the match.`,
    sourceWords(lineSource(s, alone, card)), line, cardCaption(s, alone, sawBefore, recording),
    ...(gone ? [answered] : []), ...(gone && !card.leftOpen ? [`Our plan was: ${finalLine(card)}`] : []),
    counted, ...habitCounts(habit, card).map(([name, what, c, period]) => `${name}: ${what && what + ' in '}${share(c)}, ${period}`),
    ...(s.scene.madeUp ? ['Made-up teams on a made-up map.'] : []),
  ].join('\n')
}

export function summary(s: LocalShown) {
  if (s.coachReading) return [coachCredit, coachTitle(s.coachReading), callLine(s), ourLine(s.reading)].filter(Boolean).join(' ')
  const { title, call, count } = resultLines(s)
  return [title, call, count ?? goalResult(s).reason ?? spotLine(s)].filter(Boolean).join(' ')
}
