import type { Goal, Habit, RoundBox } from '@duck/contracts'
import { LATER_ROUNDS, OFTEN } from '../habits/rule.ts'
import { dates as period, day, share as fraction } from '@duck/contracts/lines'

export { day }
export const date = (s: unknown): s is string => typeof s === 'string' && /^[1-9]\d{3}-\d\d-\d\d$/.test(s)
  && Number.isFinite(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s
export const dates = (c: Habit['early']) => c.from ? period(c) : 'Dates unavailable'
// With no dates we never give a share, only how many rounds.
// noinspection RateWithoutCount
export const share = (c: Habit['early']) => c.from ? fraction(c) : `${c.hits} ${c.hits === 1 ? 'round' : 'rounds'}`

/** "recon-bolt" becomes "Recon bolt". Names people gave stay as they are. */
export const nice = (name: string) => (name && name === name.toLowerCase() ? name[0]!.toUpperCase() + name.slice(1).replaceAll('-', ' ') : name)

/** Notes are written with dates like 2030-01-10. People read Jan 10, 2030. */
export const readable = (text: string) => text.replace(/\b\d{4}-\d\d-\d\d\b/g, day)

export function patchNames(rows: RoundBox[], includeSingle = false) {
  const patches = [...new Set(rows.map(b => b.patch).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
  if (patches.length < 2) return includeSingle && patches.length ? `Patch ${patches[0]}` : ''
  return `${patches.length} patches, ${patches.join(patches.length === 2 ? ' to ' : ', ')}`
}

export function mixedPatches(boxes: RoundBox[], part: 'early' | 'later') {
  const names = patchNames(boxes.filter(b => b.part === part))
  return names ? '. ' + names : ''
}

/** Are the notes still true? Always with the count and the dates. */
export function habitLine(h: Pick<Habit, 'team' | 'ability' | 'state' | 'others' | 'later' | 'boxes'>): string {
  const thing = h.ability.toLowerCase()
  const count = `${share(h.later)}, ${dates(h.later)}${mixedPatches(h.boxes, 'later')}.`
  if (h.state === 'alive') return `${h.team} still set the ${thing} from this spot. ${count}`
  if (h.state === 'dead') return `${h.team} mostly stopped setting the ${thing} from this spot. ${count}`
  if (h.later.rounds < LATER_ROUNDS) return `Too few rounds to say if ${h.team} still do this. ${count}`
  if (100 * h.later.hits >= OFTEN * h.later.rounds) {
    return `Not clear. They still do it often, but less than twice as often as other teams. ${count} Other teams set it in ${share(h.others)}, ${dates(h.others)}.`
  }
  return `Not clear. They do it less than before, but not rarely. ${count}`
}

export const CARD_USE = 'Use this card the day before. Keep it out of the match.'

export const GOALS: { goal: Goal; say: string }[] = [
  { goal: { who: 'one', how: 'clear-with-ability', grade: 'best' }, say: 'One person clears it with an ability' },
  { goal: { who: 'any', how: 'go-around', grade: 'best' }, say: 'Everyone goes around it' },
  { goal: { who: 'any', how: 'ignore', grade: 'best' }, say: 'Nobody spends anything on it' },
]

export function goalWords(g: Goal) {
  return g.how === 'clear-with-ability' && g.who === 'any'
    ? 'At least one person clears it with an ability' : GOALS.find(x => x.goal.how === g.how)!.say
}

export function goalsUsed(goals: Goal[]) {
  const names = goals.map(goalWords)
  return (names.length === 1 ? 'Goal used: ' : 'Goals used: ') + names.join('. ') + '.'
}

/** In real rounds the time of the first attacker is a whole second, and often our estimate from earlier matches. */
export const about = (scene: { madeUp: boolean }) => scene.madeUp ? '' : 'about '

/** The time on this device, for "locked at". */
export const clock = (iso: string) => new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
