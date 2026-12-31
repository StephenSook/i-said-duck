// Every sentence the reveal can say. Each one comes from the reading, never from a guess.
import { openSeconds } from '../table/model.ts'
import { countFeel } from '../local/feel.ts'
import { ourTurret, perspective } from '../us.ts'
import { inSpot } from '@duck/reader'
import type { Answer, Card, HabitEarly, Reading, Seat, Shown } from '@duck/contracts'
import { runFacts, SKIPPED, type RunSource } from '../local/recorded.ts'
import type { CoachReading, LocalShown } from '../local/room.ts'
import { calledNotClearing, clearedSeats, finalLine, goalResult, newPlan, spotName, teamGoal, weWereSure, type Evidence } from '../local/lines.ts'
import type { World } from '../map/route.ts'
import { answerSource, sourceWords, type Source } from '../ui/source.ts'
import { dates, goalsUsed, goalWords, mixedPatches, nice, share } from '../ui/words.ts'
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
  if (!seat) return ''
  const did = clearedSeats(shown).filter(n => !shown.answers || shown.answers.some(a => a.seat === n))
  return did.length ? `The words named seat ${seat}. ${seatsSay(did)} did it.` : ''
}

export const coachCredit = 'The coach read it this way.'

function coachTitle(choice: CoachReading) {
  if (choice === 'unsure') return 'The coach cannot tell.'
  return choice.length ? seatsSay(choice) + ' cleared it.' : 'Nobody cleared it.'
}

export function ourLine(shown: Pick<Shown, 'reading'> & Partial<Evidence>) {
  const { reading, answers } = shown
  if (!weWereSure(shown)) return 'Our reading was too close to call.'
  const seats = clearedSeats({ reading, answers })
  return 'Our reading was that ' + (seats.length ? seatsSay(seats) : 'nobody') + ' cleared it.'
}

function clearTitle(shown: Evidence) {
  const seats = clearedSeats(shown).filter(seat => !shown.answers || shown.answers.some(a => a.seat === seat)).sort()
  if (!seats.length) return ''
  return `${seatsSay(seats)} ${callLine(shown) ? 'cleared it' : seats.length === 1 ? 'has the job' : 'have the job'}.`
}

export function jobTitle(shown: Evidence) {
  if (shown.coachReading) return coachTitle(shown.coachReading)
  const { status, team } = goalResult(shown)
  if (!shown.reading.groups.length || status !== 'met') return ''
  if (team === 'ignore') return 'Nobody spent anything here.'
  if (team === 'go-around') return 'Everybody kept clear.'
  return clearTitle(shown)
}

export function resultLines(s: Evidence & Pick<Shown, 'answers'>) {
  const call = callLine(s)
  if (!s.coachReading && stayedPut(s) && !call) return { title: s.answers.length === 5 ? 'Nobody moved.' : `${s.answers.length} stayed put.` }
  const job = jobTitle(s)
  const count = countPlans(s.reading)
  return job ? { title: job, call: call || undefined, count } : { title: count }
}

export const resultTitle = (s: Shown) => resultLines(s).title

export function extraWalkers(shown: Evidence) {
  const { reading, coachReading } = shown
  if (coachReading === 'unsure') return ''
  if (coachReading) {
    const seats = reading.arrivals.filter(a => a.at !== null && !coachReading.includes(a.seat)).map(a => a.seat)
    return seats.length ? seatsSay(seats) + ' went there without clearing it.' : ''
  }
  const clears = clearedSeats(shown)
  const others = reading.arrivals.filter(a => a.at !== null && !clears.includes(a.seat)).length
  if (!others || !clears.length) return ''
  return reading.arrivals.some(a => clears.includes(a.seat) && a.at !== null) ? `${number[others]} more went too.` : `${number[others]} went there.`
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
  const clears = clearedSeats(shown)
  const lit = [...new Set([...r.seats, ...clears])].sort()
  if (lit.length > r.seats.length) {
    const walkers = r.seats.filter(seat => !clears.includes(seat))
    const cover = `${seatsSay(clears)} cover${clears.length === 1 ? 's' : ''} the spot with an ability.`
    const reach = walkers.length ? ` ${seatsSay(walkers)} reach${walkers.length === 1 ? 'es' : ''} the spot in time.` : ''
    return { word: 'Covered', line: cover + reach, lit }
  }
  if (r.owner === 'many') return { word: `${lit.length} reach it`, line: `${seatsSay(lit)} reach the spot in time.`, lit }
  if (r.owner === 'one') return { word: `Seat ${lit[0]}`, line: `Only seat ${lit[0]} gets there in time.`, lit }
  if (r.usedAbility.length && (reason || !shown.goals.some(g => g.how === 'clear-with-ability'))) {
    return { word: 'No clear', line: reason ?? usedHere(r.usedAbility), lit }
  }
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

const usedHere = (seats: Seat[]) => `${seatsSay(seats)} used ${seats.length === 1 ? 'an ability' : 'abilities'} here.`

// A path can cross the spot on its way somewhere else. Only a clear takes the posted job.
export function jobLine(s: LocalShown) {
  const { answers, reading, coachReading } = s
  if (!answers.length) return 'Nobody answered.'
  if (coachReading === 'unsure') return coachTitle(coachReading)
  if (coachReading) return `The coach says ${coachReading.length ? seatsSay(coachReading) : 'nobody'} cleared it.`
  const { status, reason } = goalResult(s)
  if (reason) return reason
  if (status === 'uncertain') return 'Too close to call.'
  if (status === 'met') return jobTitle(s)
  const used = reading.usedAbility
  if (!s.goals.some(g => g.how === 'clear-with-ability')) {
    if (used.length) return usedHere(used)
    return `${seatsSay(reading.arrivals.filter(a => a.at !== null).map(a => a.seat))} went in.`
  }
  const title = clearTitle(s)
  if (title) return title
  const stops = reading.seats.filter(seat => answers.some(a => a.seat === seat && inSpot(a.path.at(-1)!, s.notes.spot)))
  if (stops.length) return `${seatsSay(stops)} ${stops.length === 1 ? 'goes' : 'go'} to the spot without clearing it.`
  if (isLate(s)) {
    const late = reading.arrivals.filter(a => a.at !== null && a.at > s.entryAt).map(a => a.seat)
    return `${seatsSay(late)} ${late.length === 1 ? 'gets' : 'get'} there late.`
  }
  if (used.length) return `${seatsSay(used)} ${used.length === 1 ? 'uses an ability' : 'use abilities'} late.`
  return answers.length === 5 ? 'Nobody has the job.' : 'Nobody who answered has the job.'
}

export function jobChange(before: LocalShown, after: LocalShown, control?: LocalShown | null) {
  const clause = (s: LocalShown) => jobLine(s).replace(/^./, c => c.toLowerCase())
  const first = clause(before)
  const last = clause(after)
  if (!control && first === last) {
    if (!before.answers.length) return 'Nobody answered either time.'
    if (JSON.stringify(before.goals) === JSON.stringify(after.goals)) {
      if (goalResult(before).status !== 'uncertain') return 'No change: ' + last
      if (first === 'too close to call.' && before.goals.some(g => g.how === 'clear-with-ability')) return 'Neither round tells us who has the job.'
    }
  }
  const past = first.replace(/ (has|have) the job\./, ' had the job.')
  const next = (line: string) => first.endsWith(' the job.') ? line.replace(' the job.', ' it.') : line
  const middle = control ? ` Same words again: ${next(clause(control))}` : ''
  return `Before: ${past}${middle} After: ${next(last)}`
}

const number = ['Nobody', 'One', 'Two', 'Three', 'Four', 'Five']

function matchedGoal(shown: Evidence, result: ReturnType<typeof goalResult>) {
  if (result.status !== 'met') return
  const clear = clearedSeats(shown).length
  return shown.goals.find(g => g.how === (result.team ?? 'clear-with-ability') && (g.who === 'any' || clear === 1))
}

export function doneMeans(shown: Shown, world: World, card?: Card) {
  const spot = shown.scene.map === world.name && world.places.length && shown.notes.spot.length
    ? spotName(shown.notes.spot, world.places) : 'the spot'
  const met = matchedGoal(shown, goalResult(shown))
  // The coach can give another job than the one the round met. Then only a goal that fits that job may stand beside it.
  const job = card && !card.leftOpen && card.who && shown.habit.id !== ourTurret ? teamGoal(card) ?? 'clear-with-ability' : null
  const goals = (met ? [met] : shown.goals).filter(g => !job || g.how === job)
  if (!goals.length) return ''
  const words = goals.map(g => goalWords(g).toLowerCase().replace(/\bit\b/, () => spot))
  const side = shown.habit.id === ourTurret ? ', for the attackers' : ''
  return `Done means${side}: ${words.join(' or ')}.`
}

/** Walking into the spot and clearing it with an ability are separate facts. */
export function requestLine(shown: Evidence, alone: boolean) {
  if (shown.coachReading) return coachTitle(shown.coachReading)
  const { reading: r, goals } = shown
  const result = goalResult(shown)
  const { status, reason } = result
  if (reason || status === 'uncertain' || !goals.length) return reason ?? ''
  const asked = alone ? 'You asked for' : 'The coach asked for'
  const clear = clearedSeats(shown).length
  const goal = matchedGoal(shown, result) ?? goals[0]!
  if (goal.how === 'ignore') return `${asked} no abilities here. ${number[r.usedAbility.length]} used one.`
  if (goal.how === 'go-around') {
    if (status === 'met') return `${asked} a way around. They kept clear.`
    return `${asked} a way around. ${r.usedAbility.length ? 'An ability was used here.' : 'Someone went in.'}`
  }
  const want = goal.who === 'one' ? 'one' : 'a clear'
  if (!clear) {
    const others = r.arrivals.filter(a => a.at !== null).length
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
  const clears = clearedSeats(shown)
  if (!shown.coachReading && result === 'met' && clears.length === 1 && goals.some(g => g.how === 'clear-with-ability' && g.who === 'one')
    && shown.reading.arrivals.some(a => !clears.includes(a.seat) && a.at !== null)) return requestLine(shown, false)
  if (result === 'met') return ['This matches an answer the coach marked.', callLine(shown)].filter(Boolean).join(' ')
  return `This does not match ${goals.length === 1 ? 'the answer' : 'any answer'} the coach marked. The words left this open.`
}

export function openLine(r: Reading, shown?: Shown) {
  if (!weWereSure(shown ?? { reading: r }) || !r.groups.length) return ''
  const open = shown ? openSeconds(shown) : r.uncoveredFor
  const time = open < 1 ? 'less than 1 s' : Math.round(open) + ' s'
  return open > 0 ? `The spot stays open for ${time} after the first attacker goes in.` : 'The spot is covered when the first attacker goes in.'
}

export const KIND = { first: 'First words', 'new-words': 'New words', 'same-words': 'Same words again' } as const

/** An ability used at a spot the habit has left. It says where it went, never that anybody did something wrong. */
export function spentLine(shown: Pick<Shown, 'reading' | 'habit'> & Partial<Shown>): string | null {
  const { reading: r, habit } = shown
  if (!weWereSure(shown) || habit.state !== 'dead' || !r.usedAbility.length) return null
  return `${usedHere(r.usedAbility)} ${r.usedAbility.length === 1 ? 'It was' : 'They were'} spent where this habit has stopped.`
}

/** The one time a page gives an arrow. If it ends in the spot, when it got there. If not, when it stops. */
export const headAt = (s: Pick<Shown, 'reading' | 'notes'>, a: Answer) =>
  (inSpot(a.path.at(-1)!, s.notes.spot) ? s.reading.arrivals.find((x) => x.seat === a.seat)?.at : null) ?? stopsAt(a)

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
  rounds.toSorted((a, b) => b.reading.groups.length - a.reading.groups.length || openSeconds(b) - openSeconds(a))

type CardRound = Pick<Shown, 'habit' | 'scene' | 'answers'> & Partial<Pick<LocalShown, 'coachReading' | 'reading' | 'goals' | 'wording' | 'reasons' | 'feelCount'>>

export function feelLine(round: CardRound) {
  const { answers, reasons, reading, goals } = round
  const { sure, guessing } = round.feelCount ?? countFeel(answers, reasons)
  const count = guessing || sure
  const missing = answers.length - guessing - sure
  if (!count || missing < 0) return ''
  const what = guessing ? 'guessing' : 'sure'
  const match = guessing && reading && goals && goalResult({ ...round, reading, goals }).status === 'met'
  return [
    `${count} of ${answers.length} ${count === 1 ? 'was' : 'were'} ${what}.`,
    missing && `${missing} did not say.`,
    match && 'The arrows match, but not everyone was sure.',
  ].filter(Boolean).join(' ')
}

export type CardRecording = RunSource & { wording: string; comparison?: string | null }

export function cardCaption(s: CardRound, alone: boolean, sawBefore?: boolean, recording?: CardRecording, line = '') {
  const round = recording?.rounds?.[0]?.shown ?? s
  const call = round.reading && round.goals ? callLine({ ...round, reading: round.reading, goals: round.goals }) : ''
  if (!recording) {
    const group = [call, feelLine(s), groupLine(s, alone, sawBefore)].filter(Boolean).join('\n')
    if (!s.coachReading || !s.reading || line.startsWith(coachCredit)) return group
    return [coachCredit + ' ' + coachTitle(s.coachReading), ourLine({ ...s, reading: s.reading }), group].join('\n')
  }
  const visitor = recording.comparison === null ? SKIPPED : recording.comparison ? `You\n${recording.comparison}` : ''
  return [call, `${runFacts(recording)} "${recording.wording}"`, round.goals && goalsUsed(round.goals), feelLine(round), visitor].filter(Boolean).join('\n')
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
    sourceWords(lineSource(s, alone, card)), line, cardCaption(s, alone, sawBefore, recording, line),
    ...(gone ? [answered] : []), ...(gone && !card.leftOpen ? [`Our plan was: ${finalLine(card)}`] : []),
    counted, ...habitCounts(habit, card).map(([name, what, c, period]) => `${name}: ${what && what + ' in '}${share(c)}, ${period}`),
    ...(s.scene.madeUp ? ['Made-up teams, map and counts.'] : []),
  ].join('\n')
}

export function summary(s: LocalShown) {
  if (s.coachReading) return [coachCredit, coachTitle(s.coachReading), callLine(s), ourLine(s)].filter(Boolean).join(' ')
  const { title, call, count } = resultLines(s)
  return [title, call, count ?? goalResult(s).reason ?? spotLine(s)].filter(Boolean).join(' ')
}

/** One line for each word somebody acted on. It says who read the words that way and who picked a move of their own. */
export function wordLines({ answers, reasons }: Pick<Shown, 'answers' | 'reasons'>): string[] {
  const told = reasons.filter(r => answers.some(a => a.seat === r.seat)).toSorted((a, b) => a.seat - b.seat)
  const words = [...new Set(told.map(r => r.reason.word.toLowerCase()))]
  return words.map(word => {
    const seats = (basis: Shown['reasons'][number]['reason']['basis']) =>
      told.filter(r => r.reason.word.toLowerCase() === word && r.reason.basis === basis).map(r => r.seat)
    const took = seats('took-it-this-way'), chose = seats('chose-it')
    return [`"${word}":`, took.length && seatsSay(took) + ' took it this way.', chose.length && seatsSay(chose) + (chose.length === 1 ? ' chose this move.' : ' chose these moves.')].filter(Boolean).join(' ')
  })
}
