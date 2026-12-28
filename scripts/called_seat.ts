// Regenerate with node scripts/called_seat.ts
import { writeFileSync } from 'node:fs'
import type { Seat } from '@duck/contracts'

const named: [string, Seat][] = [
  ['Seat 2, clear the alarm box before we go in.', 2], ['Somebody, or seat 4, clear it.', 4], ['Clear it, Seat 5', 5],
  ['Seat 2, clear it. Then seat 2 stays.', 2], ['Seat 2, wait 2 seconds, then clear it.', 2], ['Seat 2, 3 seconds after me, clear it.', 2],
  ['Seat 1, check the corner.', 1], ['Seat 3, wait.', 3], ['Seat 2 and 3 metres back.', 2],
  ['(seat 5)', 5], ['éSeat 2!', 2],
]
const unnamed = [
  'Somebody clear the alarm box before we go in.', 'Wait 2 seconds.', 'Seat 2 meters back.', 'Seat 2 metres back.', 'Seat 2m back.',
  'Seat 2.5 back.', 'Seat two, clear it.', 'SEAT 2, clear it.', 'Player 2, clear it.', 'Backseat 2 clears it.', 'Seat 12, clear it.', 'Seat 6, clear it.',
  'Seat 2 and seat 3, clear it.', 'Seats 2 and 3, clear it.', 'Seat 2 and 3, clear it.', 'Seat 2 or 3 clears it.', 'Seat 1, 2 and 4 go.',
  'Seat 2/3 clears it.', 'Seat 2-3 clear it.', 'Seat 1 waits. Seats 3 and 4 go.',
  'Seat 2,5 back.', 'Seat 2 secs later.', 'Seat 2 to 4', 'Seat 2, or 3', 'Seat 2+3', 'Seat 2 & 3',
  'Seat  2', 'Seat 0', 'Seat 2a', 'Seat 2_1', 'Seat 2 and 1 drone', 'Check the corner.',
]

export const sample = {
  madeUp: true,
  cases: [...named.map(([wording, seat]) => ({ wording, seat })), ...unnamed.map(wording => ({ wording, seat: null }))],
}

if (import.meta.main) writeFileSync('content/made-up/called-seat.json', JSON.stringify(sample, null, 2) + '\n')
