// The sentences a finished session ends with. Pure text from contract types, so any room can use them.
import type { Card, ClientMsg, Habit, Point, Seat, Shown } from '@duck/contracts'
import { sameWords, words } from '@duck/contracts/words'
import { dates, share } from '../ui/words.ts'

type Spot = { name: string; at: Point }

const middle = (points: Point[]): Point => ({
  x: points.reduce((s, p) => s + p.x, 0) / points.length, y: points.reduce((s, p) => s + p.y, 0) / points.length,
})
/** The named place nearest to a point, worded so it fits inside a sentence. */
export function landmark(at: Point, places: Spot[]): string {
  const far = (p: Spot) => Math.hypot(p.at.x - at.x, p.at.y - at.y)
  return places.reduce((best, p) => (far(p) < far(best) ? p : best)).name.replace(/^The /, 'the ')
}
export const spotName = (spot: Point[], places: Spot[]) => landmark(middle(spot), places)

export const finalLine = (card: Card): string =>
  card.leftOpen ? 'Still open: nobody has this job.' : `${card.who} checks it with ${card.withWhat}, ${card.when}. Skip it if ${card.skipIf}.`

const goneLine = (later: Habit['later']): string =>
  `We rarely saw it set from this spot: ${share(later)}, ${dates(later)}. Skip this check unless you see it.`

export type Evidence = Pick<Shown, 'reading' | 'goals'> & Partial<Pick<Shown, 'answers' | 'wording'>>
type Verdict = { status: 'uncertain' | 'met' | 'missed'; canAssign: boolean; reason?: string }

// A single clear can settle the round even when another marked answer needs all five.
export function goalResult({ reading, goals, answers }: Evidence): Verdict {
  const met = (i: number) => reading.goalsMet[i] === true
  const clear = goals.some((g, i) => g.how === 'clear-with-ability' && met(i))
  const n = answers?.length ?? reading.arrivals.length
  if (!clear && n < 5 && goals.some(g => g.how !== 'clear-with-ability')) {
    return { status: 'uncertain', canAssign: goals.some((_, i) => met(i)),
      reason: n ? `${n} of 5 answered, too few to tell.` : 'Nobody answered, so there are too few to tell.' }
  }
  // The doorway report compares readings without the original paths.
  const around = goals.some((g, i) => g.how === 'go-around' && met(i))
  if (!answers && around && !goals.some((g, i) => g.how !== 'go-around' && met(i))) {
    return { status: 'uncertain', canAssign: false, reason: 'We need the paths to tell who moved.' }
  }
  const stayed = n === 5 && answers?.every(a => a.hold)
  const canAssign = goals.some((g, i) => met(i) && !(stayed && g.how === 'go-around'))
  if (!canAssign && stayed && goals.some(g => g.how === 'go-around')) {
    return { status: 'missed', canAssign, reason: 'All five stayed put, so nobody went around it.' }
  }
  return { status: !reading.sure ? 'uncertain' : canAssign ? 'met' : 'missed', canAssign }
}

// A number with a distance or a time after it is a measure, not a seat.
const NUMBER = String.raw`[1-5]\b(?![.,]\d| ?(?:m|meters?|metres?|s|secs?|seconds?)\b)`
const ONE_SEAT = new RegExp(String.raw`\b[Ss]eat (${NUMBER})`, 'g')
const MORE_SEATS = new RegExp(String.raw`\b[Ss]eats [1-5]\b|\b[Ss]eat [1-5](?:,? (?:and|or|to) | ?[,&/+-] ?)${NUMBER}`)

/** The one seat a call names, written as our own pages write it: "Seat 2" or "seat 2". */
export function calledSeat(wording: string): Seat | undefined {
  if (MORE_SEATS.test(wording)) return undefined
  const seats = new Set([...wording.matchAll(ONE_SEAT)].map(m => Number(m[1]) as Seat))
  return seats.size === 1 ? [...seats][0] : undefined
}

/** The seat the call named, when a clear met a marked answer and that seat was not among those who cleared. */
export function calledNotClearing(shown: Evidence): Seat | undefined {
  const { reading, goals, wording = '' } = shown
  const seat = calledSeat(wording)
  if (!seat || goalResult(shown).status !== 'met' || !goals.some((g, i) => g.how === 'clear-with-ability' && reading.goalsMet[i])) return undefined
  return reading.arrivals.some(a => a.seat === seat && a.cleared) ? undefined : seat
}

type Plan = Extract<ClientMsg, { type: 'finish' }>

export function needsOpen(plan: Plan, shown: Shown) {
  return !plan.leftOpen && !goalResult(shown).canAssign
    ? 'This plan does not match an answer you marked. Change the words, or tick "leave this open on purpose".' : null
}

export function planFault({ who, withWhat, when, skipIf }: Plan, shown: Shown) {
  if (!assignedSeat(who)) return { field: 'who', why: 'One person needs the job.', fix: 'Choose one seat.' }
  if (!withWhat.trim() || !when.trim()) return { field: 'who', why: 'The line needs who, with what, when, and when to skip it.', fix: 'Fill in all four.' }
  const cue = words(skipIf).join(' ')
  const copied = [who, withWhat, when, shown.wording].some(part => sameWords(part, cue))
  const enemy = /\b(they|their|theirs|them|enemy|enemies|opponents?|defenders?|attackers?|other team)\b/.test(cue)
  const device = /\b(alarm|box|trap|turret|wire|device|it is)\b/.test(cue)
  const named = [shown.habit.ability, shown.habit.team].some(name => (' ' + cue + ' ').includes(' ' + words(name).join(' ') + ' '))
  if (cue && !copied && (enemy || device || named)) return null
  return { field: 'skipIf', why: 'For "Skip it if", name one thing you can see about the other team.',
    fix: `Try "their ${shown.habit.ability.toLowerCase()} is gone".` }
}

/** The shared line goes to the card, print, picture, team chat and every phone. */
export function lastLine(card: Card, habit: Pick<Habit, 'state' | 'later'>, shown: Evidence): string {
  const line = habit.state === 'dead' ? goneLine(habit.later) : finalLine(card)
  return explainLine(line, card, shown)
}

// A saved or live line can arrive without the explanation, or already include it.
export function explainLine(line: string, card: Card, shown?: Evidence): string {
  if (!shown) return line
  const { status, reason } = goalResult(shown)
  const choice = card.leftOpen ? 'The coach left the job open.' : `The coach chose ${card.who}.`
  if (reason && !line.startsWith(reason)) return status === 'missed' ? `${reason} ${line}` : `${reason} ${choice} ${line}`
  if (reason || line.startsWith(choice)) return line
  if (status === 'uncertain') return `${choice} The drawing did not settle it. ${line}`
  const seat = assignedSeat(card.who)
  const visits = shown.reading.arrivals
  if (status === 'met' && !card.leftOpen && seat && visits?.length && !visits.some(a => a.seat === seat && a.cleared)) {
    return `${choice} ${line}`
  }
  return line
}

// Only a seat label assigns the job. A number in a sentence might be a time or a cue.
export function assignedSeat(who: string): Seat | undefined {
  const match = /^seat ([1-5])$/i.exec(who.trim())
  return match ? Number(match[1]) as Seat : undefined
}

/** One player's own line. It names a place they know, so nobody has to count seconds. */
export function playerLine(seat: Seat, card: Card, shown: Shown, places: Spot[]): string {
  const spot = spotName(shown.notes.spot, places)
  const mine = shown.answers.find((a) => a.seat === seat)
  const missing = shown.seats?.some(s => s.seat === seat && s.state === 'refused') ? 'Your arrow was refused.' : 'You did not draw this one.'
  const go = !mine ? missing : mine.hold ? 'Stay where you start, as you chose.' : `Go to ${landmark(mine.path.at(-1)!, places)}, as you drew it.`
  const there = mine && !mine.hold && landmark(mine.path.at(-1)!, places) === spot
  if (shown.habit.state === 'dead') return there ? `You drew ${spot}. Skip that check unless you see it.` : `Skip the check at ${spot} unless you see it. ${go}`
  if (card.leftOpen) return `Nobody has the job at ${spot} yet. ${go}`
  const job = `Check ${spot} with ${card.withWhat}, ${card.when}. Skip it if ${card.skipIf}.`
  const named = assignedSeat(card.who)
  if (named === seat) return `This is your job. ${job}`
  if (!named) return `Ask the coach who checks ${spot}.`
  if (there) return `You drew ${spot}. Leave the check to ${card.who}.`
  if (shown.reading.arrivals?.some(a => a.seat === seat && a.cleared)) return `Leave the check at ${spot} to ${card.who}. ${go}`
  // The call gave this seat the job, so a different seat on the card is a change for them.
  const same = calledNotClearing(shown) === seat ? '' : 'No change for you. '
  return `${same}${go} ${card.who} checks ${spot}.`
}
