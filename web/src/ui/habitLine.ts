import type { Habit } from '@duck/contracts'
import { LATER_ROUNDS, OFTEN } from '../habits/rule.ts'
import { dates, mixedPatches, share } from './words.ts'

/** Are the notes still true? Always with the count and the dates. */
export function habitLine(h: Pick<Habit, 'team' | 'ability' | 'state' | 'others' | 'later' | 'boxes'>): string {
  const thing = h.ability.toLowerCase()
  const count = `${share(h.later)}, ${dates(h.later)}${mixedPatches(h.boxes, 'later')}.`
  const others = h.others.rounds ? ` Other teams set it in ${share(h.others)}, ${dates(h.others)}.` : ''
  if (h.state === 'alive') return `${h.team} still set the ${thing} from this spot. ${count}${others}`
  if (h.state === 'dead') return `${h.team} mostly stopped setting the ${thing} from this spot. ${count}`
  if (h.later.rounds < LATER_ROUNDS) return `Too few rounds to say if ${h.team} still do this. ${count}`
  if (100 * h.later.hits >= OFTEN * h.later.rounds) {
    return `Not clear. They still do it often, but less than twice as often as other teams. ${count}${others}`
  }
  return `Not clear. They do it less than before, but not rarely. ${count}`
}
