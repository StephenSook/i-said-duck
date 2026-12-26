// Every sentence the reveal can say. Each one comes from the reading, never from a guess.
import type { Reading, Shown } from '@duck/contracts'

const people = (n: number) => (n === 1 ? '1 person' : `${n} people`)

export const countPlans = (r: Reading) => {
  const n = r.groups.reduce((s, g) => s + g.length, 0)
  return `${people(n)}, ${r.groups.length === 1 ? '1 plan' : `${r.groups.length} plans`}.`
}

export function spotLine({ reading: r, entryAt }: Pick<Shown, 'reading' | 'entryAt'>): string {
  if (!r.sure) return 'Too close to call.'
  if (r.owner === 'many') return `${r.seats.length} people go to the same spot.`
  if (r.owner === 'one') return `Only seat ${r.seats[0]} gets there in time.`
  const late = r.arrivals.some((a) => a.at !== null && a.at > entryAt)
  return late ? 'Right place, but the entry gets there first.' : 'Nobody goes to that spot.'
}

export function goalLine({ reading: r, goals }: Pick<Shown, 'reading' | 'goals'>): string {
  if (!r.sure) return 'A small wobble in one arrow would change this, so we do not score it.'
  return r.goalsMet.some(Boolean) ? 'This matches an answer the coach marked.' : `This does not match ${goals.length === 1 ? 'the answer' : 'any answer'} the coach marked. The words left this open.`
}

export const openLine = (r: Reading) => (r.uncoveredFor > 0 ? `The spot stays open for ${r.uncoveredFor.toFixed(0)} s after the entry comes.` : 'The spot is covered when the entry comes.')

export const KIND = { first: 'First words', 'new-words': 'New words', 'same-words': 'Same words again' } as const
