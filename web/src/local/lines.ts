// The sentences a finished session ends with. Pure text from contract types, so any room can use them.
import type { Card, ClientMsg, Habit, Point, Reading, Seat, Shown } from '@duck/contracts'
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

export const goneLine = (later: Habit['later']): string =>
  `We rarely saw it set from this spot: ${share(later)}, ${dates(later)}. Skip this check unless you see it.`

export const goalResult = (reading: Reading) =>
  !reading.sure ? 'uncertain' : reading.goalsMet.some(Boolean) ? 'met' : 'missed'

type Plan = Extract<ClientMsg, { type: 'finish' }>

export function needsOpen(plan: Plan, shown: Shown) {
  return !plan.leftOpen && !shown.goals.some((_, i) => shown.reading.goalsMet[i])
    ? 'This plan does not match an answer you marked. Change the words, or tick "leave this open on purpose".' : null
}

export function planFault({ who, withWhat, when, skipIf }: Plan, shown: Shown) {
  if (!assignedSeat(who)) return { field: 'who', why: 'One person needs the job.', fix: 'Choose one seat.' }
  if (!withWhat.trim() || !when.trim()) return { field: 'who', why: 'The line needs who, with what, when, and when to skip it.', fix: 'Fill in all four.' }
  const cue = words(skipIf).join(' ')
  const copied = [who, withWhat, when, shown.wording].some(part => sameWords(part, cue))
  const own = /\b(we|our|us|seat|i|my|ours|your)\b/.test(cue)
  const multiple = /\b(and|or|then)\b/.test(cue) || /[;.!?]\s*\S/.test(skipIf)
  const enemy = /\b(they|their|enemy|opponent|enemies|opponents|defender|defenders)\b/.test(cue)
  const device = cue.includes(shown.habit.ability.toLowerCase()) || /\b(it|alarm|box|trap|turret|wire)\b/.test(cue)
  const visible = /\b(gone|missing|empty|moved|broken|destroyed|elsewhere|absent|not there|isn't there|no|removed)\b/.test(cue)
  const action = /\b(move|moves|place|places|put|puts|set|sets|leave|leaves|rotate|rotates|push|pushes|show|shows|cross|crosses|smoke|smokes|at|by|behind|near)\b/.test(cue)
  if (!copied && !own && !multiple && ((device && visible) || (enemy && (visible || action)))) return null
  return { field: 'skipIf', why: 'For "Skip it if", name one thing you can see about the other team.',
    fix: `Try "their ${shown.habit.ability.toLowerCase()} is gone".` }
}

/** The shared line goes to the card, print, picture, team chat and every phone. */
export function lastLine(card: Card, habit: Pick<Habit, 'state' | 'later'>, reading: Reading): string {
  const line = habit.state === 'dead' ? goneLine(habit.later) : finalLine(card)
  if (goalResult(reading) !== 'uncertain') return line
  const choice = card.leftOpen ? 'The coach left the job open.' : `The coach chose ${card.who}.`
  return `${choice} The drawing did not settle it. ${line}`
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
  const go = !mine ? 'You did not draw this one.' : mine.hold ? 'Stay where you start, as you chose.' : `Go to ${landmark(mine.path.at(-1)!, places)}, as you drew it.`
  const there = mine && !mine.hold && landmark(mine.path.at(-1)!, places) === spot
  if (shown.habit.state === 'dead') return there ? `You drew ${spot}. Skip that check unless you see it.` : `Skip the check at ${spot} unless you see it. ${go}`
  if (card.leftOpen) return `Nobody has the job at ${spot} yet. ${go}`
  const job = `Check ${spot} with ${card.withWhat}, ${card.when}. Skip it if ${card.skipIf}.`
  const named = assignedSeat(card.who)
  if (named === seat) return `This is your job. ${job}`
  if (!named) return `Ask the coach who checks ${spot}.`
  if (there) return `You drew ${spot} too. Leave it to ${card.who}.`
  return `No change for you. ${go} ${card.who} checks ${spot}.`
}
