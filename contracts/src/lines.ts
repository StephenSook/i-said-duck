// What a round came to, and the line a session ends with. The room, saved sessions and every page use this file, so they cannot disagree.
import type { Card, Count, Habit, Seat, Shown } from './types.ts'
import { clearsGoal, steadyClears } from './droneReach.ts'

const calendar = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })
export const day = (iso: string) => calendar.format(new Date(`${iso}T12:00:00Z`))
export const dates = (c: Count) => (c.from === c.to ? day(c.from) : `${day(c.from)} to ${day(c.to)}`)
export const share = (c: Count) => `${c.hits} of ${c.rounds} rounds`

// A finished live view can have no round. Keep the plan in the four nonempty card fields.
export const teamPlans = {
  ignore: { withWhat: 'no ability here', line: 'Nobody uses an ability here' },
  'go-around': { withWhat: 'a way around', line: 'Everybody goes around it' },
}
export type TeamGoal = keyof typeof teamPlans
type Job = Pick<Card, 'leftOpen' | 'who' | 'withWhat'>

export function teamGoal(card: Job): TeamGoal | undefined {
  if (card.leftOpen || card.who !== 'Everyone') return
  if (card.withWhat === teamPlans.ignore.withWhat) return 'ignore'
  if (card.withWhat === teamPlans['go-around'].withWhat) return 'go-around'
}

export const picked = (who: string) => /^Coach's pick: (Seat [1-5])$/.exec(who)?.[1]
export const newPlan = (card: Job) => !card.leftOpen && !!(teamGoal(card) || picked(card.who))

/** The plan as the coach wrote it. */
export function finalLine(card: Card): string {
  if (card.leftOpen) return 'Still open: nobody has this job.'
  const team = teamGoal(card)
  if (team) return `${teamPlans[team].line} ${card.when.trim()} unless ${card.skipIf.trim()}.`
  const choice = picked(card.who)
  const who = choice ? `The coach chose ${choice}. ${choice}` : card.who
  return `${who} checks it with ${card.withWhat}, ${card.when}. Skip it if ${card.skipIf}.`
}

const goneLine = (later: Count): string =>
  `We rarely saw it set from this spot: ${share(later)}, ${dates(later)}. Skip this check unless you see it.`

/** The plan. When the habit is dead, the skip line takes its place, or follows a job left open. It holds the later count, so it is only for after the reveal. */
export const endLine = (card: Card, habit: Pick<Habit, 'state' | 'later'>): string =>
  habit.state !== 'dead' || newPlan(card) ? finalLine(card) : (card.leftOpen ? finalLine(card) + ' ' : '') + goneLine(habit.later)

/** The marked answers can be read without the arrows, but then nobody can tell who moved. */
type Arrows = Pick<Shown, 'reading' | 'coachReading'> & Partial<Pick<Shown, 'answers'>>
type Evidence = Arrows & Pick<Shown, 'goals'> & {
  habit?: Pick<Habit, 'ability'>
  notes?: Pick<Shown['notes'], 'spot' | 'spotLevel'>
  entryAt?: number
}
type Verdict = { status: 'uncertain' | 'met' | 'missed'; canAssign: boolean; reason?: string; team?: TeamGoal }

export function clearedSeats({ reading, answers, coachReading }: Arrows): Seat[] {
  if (coachReading) return coachReading === 'unsure' ? [] : coachReading
  return reading.arrivals?.filter(a => a.cleared && (!answers ||
    answers.some(answer => answer.seat === a.seat && answer.stamp?.ability.toLowerCase() === 'drone'))).map(a => a.seat) ?? []
}

function toolReason({ reading, answers, habit }: Evidence) {
  const timely = clearedSeats({ reading })
  const uses = answers?.filter(a => timely.includes(a.seat) && ['smoke', 'flash'].includes(a.stamp?.ability.toLowerCase() ?? ''))
  if (!uses?.length) return
  const who = named(uses.map(a => a.seat).sort())
  const device = habit?.ability?.toLowerCase() ?? 'device'
  const tool = uses[0]!.stamp!.ability.toLowerCase()
  if (uses.every(a => a.stamp!.ability.toLowerCase() === tool)) {
    return `${who} ${uses.length === 1 ? 'uses' : 'use'} a ${tool}. A ${tool} does not find the ${device}.`
  }
  return `${who} use a smoke or a flash. Neither finds the ${device}.`
}

/** Could a drone at the edge of its reach change a marked answer? Without the arrows and the spot, nobody can check. */
function steady({ answers, goals, notes, entryAt }: Partial<Evidence>): boolean {
  if (!answers?.length || !goals || !notes?.spot?.length || entryAt == null || !answers.every(a => a.path?.length)) return true
  return steadyClears(answers, goals, notes, entryAt)
}

/** Was our own reading sure, before any correction? */
export const weWereSure = (shown: Pick<Shown, 'reading'> & Partial<Evidence>) => shown.reading.sure && steady(shown)

// A single clear can settle the round even when another marked answer needs all five.
export function goalResult(shown: Evidence): Verdict {
  const { reading, goals, answers, coachReading } = shown
  if (coachReading === 'unsure') return { status: 'uncertain', canAssign: false, reason: 'The coach cannot tell.' }
  const sure = !!coachReading || reading.sure
  const count = clearedSeats(shown).length
  const met = (i: number) => {
    const goal = goals[i]!
    if (goal.how === 'clear-with-ability' && (answers || coachReading)) return clearsGoal(goal, count)
    // Nobody clearing does not tell us whether everyone went around or saved an ability.
    return !coachReading?.length && reading.goalsMet[i] === true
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
  if (!coachReading && !steady(shown)) return { status: 'uncertain', canAssign }
  if (!canAssign && stayed && goals.some(g => g.how === 'go-around')) {
    return { status: 'missed', canAssign, reason: 'All five stayed put, so nobody went around it.' }
  }
  if (sure && !clear && first && first !== 'clear-with-ability') return { status: 'met', canAssign, team: first }
  if (!coachReading && !canAssign && !count && goals.some(g => g.how === 'clear-with-ability')) {
    const reason = toolReason(shown)
    if (reason) return { status: sure ? 'missed' : 'uncertain', canAssign, reason }
  }
  return { status: !sure ? 'uncertain' : canAssign ? 'met' : 'missed', canAssign }
}

const named = (seats: Seat[]) => `${seats.length === 1 ? 'Seat' : 'Seats'} ${seats.join(', ').replace(/, (\d)$/, ' and $1')}`
/** Says that the coach changed our reading, and what our reading was. Empty when she did not. */
export function coachNote(shown: Arrows & Partial<Evidence>): string {
  const { reading, answers, coachReading } = shown
  if (!coachReading) return ''
  const ours = clearedSeats({ reading, answers })
  const hers = coachReading === 'unsure' ? 'The coach cannot tell.' : `${coachReading.length ? named(coachReading) : 'Nobody'} cleared it.`
  const first = weWereSure(shown) ? `Our reading was that ${ours.length ? named(ours) : 'nobody'} cleared it.` : 'Our reading was too close to call.'
  return `The coach read it this way. ${hers} ${first}`
}

/** What a room and its saved session end with. A finished screen gets no round, so a correction is said here. */
export const roomEnd = (card: Card, shown: Shown): string => [coachNote(shown), endLine(card, shown.habit)].filter(Boolean).join(' ')
