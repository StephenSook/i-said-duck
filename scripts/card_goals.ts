// Regenerate with node scripts/card_goals.ts
import { writeFileSync } from 'node:fs'
import previous from '../apps/android/room/src/test/resources/last-line.json' with { type: 'json' }

const { now } = previous
const walk = { ...now.answers[0]!, stamp: null }
const shown = {
  ...now, habit: { ...now.habit, map: now.scene.map, side: 'attack', boxes: [] },
  answers: [walk, now.answers[1]!, { ...walk, seat: 3, path: [{ x: 36, y: 48 }, { x: 40, y: 47 }] }],
  seats: now.seats.map(s => s.seat === 3 ? { ...s, state: 'answered' } : s),
}
const hold = 'Stay where you start, as you chose.'
const away = 'Go to Low corner, as you drew it.'
const refused = 'Your arrow was refused.'
const missing = 'No arrow from you in this one.'
const go = ['Go to Low road, as you drew it.', hold, away, refused, missing]
const ignore = 'no ability here'
const around = 'a way around'
const clear = 'clear-with-ability'
const both = ['go-around', 'ignore']

function plan(who: string, withWhat: string, line: string, mine: string[]) {
  const card = { who, withWhat, when: 'when we go in', skipIf: 'they move it', leftOpen: false }
  const raw = who + ' checks it with ' + withWhat + ', when we go in. Skip it if they move it.'
  return { card, raw, line, mine }
}

export const sample = {
  madeUp: true, shown,
  live: [
    plan('Everyone', ignore, 'Nobody uses an ability here when we go in unless they move it.',
      go.map(move => 'Save your abilities at Low road. ' + move)),
    plan('Everyone', around, 'Everybody goes around it when we go in unless they move it.',
      go.map((move, i) => 'Stay clear of Low road. ' + (i === 0 ? 'Follow the path you drew.' : move))),
    plan("Coach's pick: Seat 2", 'a drone', 'The coach chose Seat 2. Seat 2 checks it with a drone, when we go in. Skip it if they move it.', [
      'You drew Low road. Leave the check to Seat 2.',
      'This is your job. Check Low road with a drone, when we go in. Skip it if they move it.',
      ...go.slice(2).map(move => 'No change for you. ' + move + ' Seat 2 checks Low road.'),
    ]),
  ],
  solo: [
    { goals: ['ignore'], count: 5, first: 'stay', team: ignore },
    { goals: [clear, 'go-around'], count: 5, first: 'walk', team: around },
    { goals: both, count: 5, first: 'stay', team: ignore },
    { goals: both, count: 5, first: 'walk', team: around },
    { goals: ['ignore', 'go-around'], count: 5, first: 'walk', team: ignore },
    { goals: ['go-around'], count: 5, first: 'stay', team: null },
    { goals: ['ignore'], count: 4, first: 'stay', team: null },
    { goals: ['ignore', clear], count: 1, first: 'clear', team: null },
  ],
}
if (import.meta.main) writeFileSync('content/made-up/card-goals.json', JSON.stringify(sample, null, 2) + '\n')
