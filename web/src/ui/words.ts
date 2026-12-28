import type { Count, Goal, Habit, RoundBox } from '@duck/contracts'

/** "recon-bolt" becomes "Recon bolt". Names people gave stay as they are. */
export const nice = (name: string) => (name && name === name.toLowerCase() ? name[0]!.toUpperCase() + name.slice(1).replaceAll('-', ' ') : name)

const calendar = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })
export const day = (iso: string) => calendar.format(new Date(`${iso}T12:00:00Z`))
export const dates = (c: Count) => (c.from === c.to ? day(c.from) : `${day(c.from)} to ${day(c.to)}`)
/** Notes are written with dates like 2030-01-10. People read Jan 10, 2030. */
export const readable = (text: string) => text.replace(/\b\d{4}-\d\d-\d\d\b/g, day)
export const share = (c: Count) => `${c.hits} of ${c.rounds} rounds`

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
export function habitLine(h: Pick<Habit, 'team' | 'ability' | 'state' | 'later' | 'boxes'>): string {
  const thing = h.ability.toLowerCase()
  const count = `${share(h.later)}, ${dates(h.later)}${mixedPatches(h.boxes, 'later')}.`
  if (h.state === 'alive') return `${h.team} still set the ${thing} from this spot. ${count}`
  if (h.state === 'dead') return `${h.team} mostly stopped setting the ${thing} from this spot. ${count}`
  return `Too few rounds to say if ${h.team} still do this. ${count}`
}

export const CARD_USE = 'Use this card the day before. Keep it out of the match.'

export const GOALS: { goal: Goal; say: string }[] = [
  { goal: { who: 'one', how: 'clear-with-ability', grade: 'best' }, say: 'One person clears it with an ability' },
  { goal: { who: 'any', how: 'go-around', grade: 'best' }, say: 'Everyone goes around it' },
  { goal: { who: 'any', how: 'ignore', grade: 'best' }, say: 'Nobody spends anything on it' },
]

/** The time on this device, for "locked at". */
export const clock = (iso: string) => new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
