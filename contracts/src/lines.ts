// The line a session ends with. The room, saved sessions and every page use this file, so they cannot disagree.
import type { Card, Count, Habit } from './types.ts'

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

/** The plan, or the skip line when the habit is dead. It holds the later count, so it is only for after the reveal. */
export const endLine = (card: Card, habit: Pick<Habit, 'state' | 'later'>): string =>
  habit.state === 'dead' && !newPlan(card) ? goneLine(habit.later) : finalLine(card)
