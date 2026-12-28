// The sentences a finished session ends with. Pure text from contract types, so any room can use them.
import type { Card, ClientMsg, Habit, Point, Seat, Shown } from '@duck/contracts'
import { sameWords, words } from '@duck/contracts/words'
import type { LocalShown } from './room.ts'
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

// A finished live view can have no round. Keep the plan in the four nonempty card fields.
export const teamPlans = {
  ignore: { withWhat: 'no ability here', line: 'Nobody uses an ability here' },
  'go-around': { withWhat: 'a way around', line: 'Everybody goes around it' },
}
type TeamGoal = keyof typeof teamPlans
type Job = Pick<Card, 'leftOpen' | 'who' | 'withWhat'>

export function teamGoal(card: Job): TeamGoal | undefined {
  if (card.leftOpen || card.who !== 'Everyone') return
  if (card.withWhat === teamPlans.ignore.withWhat) return 'ignore'
  if (card.withWhat === teamPlans['go-around'].withWhat) return 'go-around'
}

export function cardJob(team: TeamGoal | undefined, { who, withWhat }: Pick<Card, 'who' | 'withWhat'>, pick: boolean) {
  if (!team) return { who, withWhat }
  if (!pick) return { who: 'Everyone', withWhat: teamPlans[team].withWhat }
  const seat = assignedSeat(who)
  return { who: seat ? `Coach's pick: Seat ${seat}` : '', withWhat }
}

const picked = (who: string) => /^Coach's pick: (Seat [1-5])$/.exec(who)?.[1]
export const newPlan = (card: Job) => !card.leftOpen && !!(teamGoal(card) || picked(card.who))

export function finalLine(card: Card): string {
  if (card.leftOpen) return 'Still open: nobody has this job.'
  const team = teamGoal(card)
  if (team) return `${teamPlans[team].line} ${card.when.trim()} unless ${card.skipIf.trim()}.`
  const choice = picked(card.who)
  const who = choice ? `The coach chose ${choice}. ${choice}` : card.who
  return `${who} checks it with ${card.withWhat}, ${card.when}. Skip it if ${card.skipIf}.`
}

const goneLine = (later: Habit['later']): string =>
  `We rarely saw it set from this spot: ${share(later)}, ${dates(later)}. Skip this check unless you see it.`

export type Evidence = Pick<LocalShown, 'reading' | 'goals' | 'coachReading'> & Partial<Pick<Shown, 'answers' | 'wording'>>
type Verdict = { status: 'uncertain' | 'met' | 'missed'; canAssign: boolean; reason?: string; team?: TeamGoal }

export function clearedSeats({ reading, coachReading }: Pick<LocalShown, 'reading' | 'coachReading'>): Seat[] {
  return coachReading === 'unsure' ? [] : coachReading ?? reading.arrivals?.filter(a => a.cleared).map(a => a.seat) ?? []
}

// A single clear can settle the round even when another marked answer needs all five.
export function goalResult({ reading, goals, answers, coachReading }: Evidence): Verdict {
  if (coachReading === 'unsure') return { status: 'uncertain', canAssign: false, reason: 'The coach cannot tell.' }
  const sure = !!coachReading || reading.sure
  const met = (i: number) => {
    if (!coachReading) return reading.goalsMet[i] === true
    const goal = goals[i]!
    if (goal.how === 'clear-with-ability') return goal.who === 'one' ? coachReading.length === 1 : coachReading.length > 0
    // Nobody clearing does not tell us whether everyone went around or saved an ability.
    return !coachReading.length && reading.goalsMet[i] === true
  }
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
  const first = goals.find((g, i) => met(i) && !(stayed && g.how === 'go-around'))?.how
  const canAssign = !!first
  if (!canAssign && stayed && goals.some(g => g.how === 'go-around')) {
    return { status: 'missed', canAssign, reason: 'All five stayed put, so nobody went around it.' }
  }
  if (sure && !clear && first && first !== 'clear-with-ability') return { status: 'met', canAssign, team: first }
  return { status: !sure ? 'uncertain' : canAssign ? 'met' : 'missed', canAssign }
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
export function lastLine(card: Card, habit: Pick<Habit, 'state' | 'later'>, shown: Evidence): string {
  let line = finalLine(card)
  if (habit.state === 'dead') line = (card.leftOpen ? line + ' ' : '') + goneLine(habit.later)
  return explainLine(line, card, shown)
}

// A saved or live line can arrive without the explanation, or already include it.
export function explainLine(line: string, card: Card, shown?: Evidence): string {
  if (newPlan(card)) return finalLine(card)
  if (!shown) return line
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
  const missing = refused ? 'Your arrow was refused.' : 'You did not draw this one.'
  const destination = mine && !mine.hold ? landmark(mine.path.at(-1)!, places) : null
  const move = destination ? `Go to ${destination}` : 'Stay where you start'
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
