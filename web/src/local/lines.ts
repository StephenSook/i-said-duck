// The sentences a finished session ends with. Pure text from contract types, so any room can use them.
import type { Card, ClientMsg, Habit, Seat, Shown } from '@duck/contracts'
import { clearedSeats, coachNote, endLine, finalLine, goalResult, newPlan, picked, teamGoal, teamPlans, weWereSure, type TeamGoal } from '@duck/contracts/lines'
import { sameWords, words } from '@duck/contracts/words'
import type { LocalShown } from './room.ts'
import { landmark, nameAt, OPEN_GROUND, spotName, type Spot } from '../map/describe.ts'

export { clearedSeats, finalLine, goalResult, newPlan, teamGoal, teamPlans, weWereSure }
export { landmark, spotName }

export function cardJob(team: TeamGoal | undefined, { who, withWhat }: Pick<Card, 'who' | 'withWhat'>, pick: boolean) {
  if (!team) return { who, withWhat }
  if (!pick) return { who: 'Everyone', withWhat: teamPlans[team].withWhat }
  const seat = assignedSeat(who)
  return { who: seat ? `Coach's pick: Seat ${seat}` : '', withWhat }
}

export type Evidence = Pick<LocalShown, 'reading' | 'goals' | 'coachReading'> & Partial<Pick<Shown, 'answers' | 'wording'>>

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
  const { wording = '' } = shown
  const seat = calledSeat(wording)
  const result = goalResult(shown)
  if (!seat || result.status !== 'met' || result.team) return undefined
  return clearedSeats(shown).includes(seat) ? undefined : seat
}

type Plan = Extract<ClientMsg, { type: 'finish' }>

export function needsOpen(plan: Plan, shown: LocalShown) {
  if (!plan.leftOpen && shown.coachReading === 'unsure') return 'The coach cannot tell. Leave the job open.'
  return !plan.leftOpen && !goalResult(shown).canAssign
    ? 'This plan does not match an answer you marked. Change the words, or tick "leave this open on purpose".' : null
}

export function planFault(plan: Plan, shown: Shown) {
  const { who, withWhat, when, skipIf } = plan
  const team = teamGoal(plan)
  if (newPlan(plan)) {
    const expected = goalResult(shown).team
    if (!expected || (team && team !== expected)) return { field: 'who', why: 'That plan does not match this round.', fix: 'Choose the plan again.' }
  }
  if (team && !when.trim()) return { field: 'when', why: 'When does this plan apply?', fix: 'Give a time.' }
  if (!team && !assignedSeat(who)) return { field: 'who', why: 'One person needs the job.', fix: 'Choose one seat.' }
  if (!withWhat.trim() || !when.trim()) return { field: 'who', why: 'The line needs who, with what, when, and when to skip it.', fix: 'Fill in all four.' }
  const cue = words(skipIf).join(' ')
  const copied = [who, withWhat, when, shown.wording].some(part => sameWords(part, cue))
  const enemy = /\b(they|their|theirs|them|enemy|enemies|opponents?|defenders?|attackers?|other team)\b/.test(cue)
  const device = /\b(alarm|box|trap|turret|wire|device|it is)\b/.test(cue)
  const named = [shown.habit.ability, shown.habit.team].some(name => (' ' + cue + ' ').includes(' ' + words(name).join(' ') + ' '))
  if (cue && !copied && (enemy || device || named)) return null
  return { field: 'skipIf', why: `For "${team ? 'Change this if' : 'Skip it if'}", name one thing you can see about the other team.`,
    fix: `Try "their ${shown.habit.ability.toLowerCase()} is gone".` }
}

/** The shared line goes to the card, print, picture, team chat and every phone. */
export function lastLine(card: Card, habit: Pick<Habit, 'state' | 'later'>, shown: Evidence, recorded = false): string {
  return explainLine(recorded && card.leftOpen ? finalLine(card) : endLine(card, habit), card, shown)
}

// A saved or live line can arrive without the explanation, or already include it.
export function explainLine(line: string, card: Card, shown?: Evidence): string {
  if (!shown || (shown.coachReading && line.startsWith(coachNote(shown)))) return line
  if (newPlan(card)) return finalLine(card)
  const { status, reason } = goalResult(shown)
  if (card.leftOpen) {
    const why = reason ?? (status === 'uncertain' ? 'The drawing did not settle it.' : '')
    return why && !line.startsWith(why) ? `${why} ${line}` : line
  }
  const choice = `The coach chose ${card.who}.`
  if (reason && !line.startsWith(reason)) return status === 'missed' ? `${reason} ${line}` : `${reason} ${choice} ${line}`
  if (reason || line.startsWith(choice)) return line
  if (status === 'uncertain') return `${choice} The drawing did not settle it. ${line}`
  const seat = assignedSeat(card.who)
  const visits = shown.reading.arrivals
  if (status === 'met' && seat && visits?.length && !clearedSeats(shown).includes(seat)) {
    return `${choice} ${line}`
  }
  return line
}

// Only a seat label assigns the job. A number in a sentence might be a time or a cue.
export function assignedSeat(who: string): Seat | undefined {
  const match = /^seat ([1-5])$/i.exec(picked(who) ?? who.trim())
  return match ? Number(match[1]) as Seat : undefined
}

/** One player's own line. It names a place they know, so nobody has to count seconds. */
export function playerLine(seat: Seat, card: Card, shown: Shown, places: Spot[]): string {
  const spot = spotName(shown.notes.spot, places)
  const mine = shown.answers.find((a) => a.seat === seat)
  const refused = shown.seats?.some(s => s.seat === seat && s.state === 'refused')
  const missing = refused ? 'Your arrow was refused.' : 'No arrow from you in this one.'
  const destination = mine && !mine.hold ? nameAt(mine.path.at(-1)!, places).replace(/\bThe /, 'the ') : null
  const move = !destination ? 'Stay where you start' : destination === OPEN_GROUND ? 'Go to open ground'
    : destination.startsWith('Near ') ? 'Go near ' + destination.slice(5) : `Go to ${destination}`
  if (card.leftOpen) return mine ? move + '.' : missing
  const go = !mine ? missing : move + (mine.hold ? ', as you chose.' : ', as you drew it.')
  const there = destination === spot
  const team = teamGoal(card)
  if (team === 'ignore') return `Save your abilities at ${spot}. ${go}`
  if (team === 'go-around') return `Stay clear of ${spot}. ${there ? 'Follow the path you drew.' : go}`
  const choice = picked(card.who)
  if (shown.habit.state === 'dead' && !choice) return there ? `You drew ${spot}. Skip that check unless you see it.` : `Skip the check at ${spot} unless you see it. ${go}`
  const job = `Check ${spot} with ${card.withWhat}, ${card.when}. Skip it if ${card.skipIf}.`
  const named = assignedSeat(card.who)
  if (named === seat) return `${mine ? '' : refused ? missing + ' ' : 'No answer. '}This is your job. ${job}`
  if (!named) return `Ask the coach who checks ${spot}.`
  const who = choice ?? card.who
  if (there) return `You drew ${spot}. Leave the check to ${who}.`
  if (clearedSeats(shown).includes(seat)) return `Leave the check at ${spot} to ${who}. ${go}`
  // The call gave this seat the job, so a different seat on the card is a change for them.
  const same = calledNotClearing(shown) === seat ? '' : 'No change for you. '
  return `${same}${go} ${who} checks ${spot}.`
}
