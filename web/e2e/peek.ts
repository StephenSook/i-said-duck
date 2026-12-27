// Reads everything one screen ever received and lists what it should not have had before the reveal.
import type { Role, Seat } from '@duck/contracts'

/** Every seat draws to a place with its own odd number in it, so one arrow can be found inside any text. */
export const mark = (seat: Seat) => Number(`2${seat}.3${seat}7`)

export function leaks(role: Role, heard: string[]): string[] {
  const text = heard.join('\n')
  const found: string[] = []
  for (const seat of [1, 2, 3, 4, 5] as Seat[]) if (seat !== role && text.includes(String(mark(seat)))) found.push(`the arrow of seat ${seat}`)
  if (role === 'coach') return found
  if (/clear-with-ability|go-around|goalsMet|"goals"/.test(text)) found.push('the good answers')
  if (/"later"|"state":"(alive|dead|unclear)"|"part":"later"/.test(text)) found.push('a later count')
  if (/entryAt/.test(text)) found.push('when the entry comes')
  if (/lockedCount|reasonCount/.test(text)) found.push('how many have locked')
  return found
}
