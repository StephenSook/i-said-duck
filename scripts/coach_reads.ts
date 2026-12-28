// Regenerate with node scripts/coach_reads.ts
import { writeFileSync } from 'node:fs'

const ours = 'Our reading was that Seat 1 cleared it.'
const missed = 'This does not match the answer the coach marked. The words left this open.'
const matched = 'This matches an answer the coach marked.'
const unsure = 'The coach cannot tell.'
const open = 'Still open: nobody has this job.'
const nobody = 'Nobody cleared it.'
const walker = 'Seat 1 went there without clearing it.'
const base = { count: 2, drone: true, ignore: false, ours, walkers: walker, goal: missed, line: open, assign: false }
const team = { ...base, count: 5, ignore: true, seats: [], title: nobody, spot: 'No clear' }

const sample = {
  madeUp: true, words: 'Seat 1, clear the box.', credit: 'The coach read it this way.',
  cases: [
    { ...base, seats: [2], title: 'Seat 2 cleared it.', spot: 'Seat 2', goal: matched + ' The call named Seat 1.',
      assign: true, line: 'Seat 2 checks it with a drone, before anyone goes in. Skip it if you see it is not there.' },
    { ...base, seats: [2, 1], title: 'Seats 1 and 2 cleared it.', spot: '2 cleared', walkers: '' },
    { ...base, seats: [], title: nobody, spot: 'No clear' },
    { ...base, seats: null, title: unsure, spot: 'Not sure', goal: unsure, walkers: '', line: unsure + ' The coach left the job open. ' + open },
    team,
    { ...team, drone: false, ours: 'Our reading was that nobody cleared it.', goal: matched, assign: true,
      line: 'Nobody uses an ability here when we go in unless they move it.' },
  ],
}
if (import.meta.main) writeFileSync('content/made-up/coach-reads.json', JSON.stringify(sample, null, 2) + '\n')
