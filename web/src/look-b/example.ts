// A made-up round for the reveal, so the page can be seen before anyone has drawn. The page always says it is made up.
// Only the arrows are invented here. The counts come from the same reader that reads real drawings.
import constants from '@duck/contracts/constants.json'
import type { Answer, Point, Seat, Shown } from '@duck/contracts'
import { pathLength, readArrows } from '@duck/reader'
import { madeUp } from '../content.ts'
import { share } from '../ui/words.ts'

export const FIRST_WORDS = 'Somebody clear the alarm box before we go in.'

const record = madeUp.scenes[0]!
const at = (x: number, y: number): Point => ({ x, y })
/** A hand draws curves, not corners. Every given point stays on the line. */
function curved(points: Point[]): Point[] {
  const out = [points[0]!]
  for (let i = 1; i < points.length; i++) {
    const [a, b, c, d] = [points[Math.max(0, i - 2)]!, points[i - 1]!, points[i]!, points[Math.min(points.length - 1, i + 1)]!]
    for (let k = 1; k <= 8; k++) {
      const t = k / 8
      const on = (p: number, q: number, r: number, s: number) => 0.5 * (2 * q + (r - p) * t + (2 * p - 5 * q + 4 * r - s) * t * t + (3 * q - p - 3 * r + s) * t * t * t)
      out.push(k === 8 ? c : at(on(a.x, b.x, c.x, d.x), on(a.y, b.y, c.y, d.y)))
    }
  }
  return out
}
const PATHS: Record<Seat, Point[]> = {
  1: curved([at(6, 6), at(14, 7), at(19.6, 10.6), at(24.2, 16.2), at(30.6, 16.8), at(34.2, 12), at(36.2, 5.8)]),
  2: curved([at(7, 21), at(16, 20.6), at(25, 19.4), at(31.2, 18.2), at(35.6, 13), at(40.7, 5.8)]),
  3: curved([at(5, 29), at(6.4, 32), at(6.6, 35.4)]),
  4: curved([at(15, 25), at(12.2, 30), at(11.5, 35.4)]),
  5: curved([at(19, 34), at(21.2, 28), at(25.4, 22.4), at(32, 21.4), at(35.3, 16.4), at(41, 12.6), at(47, 13.4), at(50.8, 18), at(51.5, 23.6)]),
}

export function madeUpReveal(): Shown {
  const roundId = 'made-up-example'
  const { scene, spot, spotLevel, entryAt } = record
  const answers: Answer[] = ([1, 2, 3, 4, 5] as const).map((seat) => ({ seat, roundId, path: PATHS[seat], leaveAt: 0, stamp: null, endLevel: 0 }))
  const goals: Shown['goals'] = [{ who: 'one', how: 'clear-with-ability', grade: 'best' }]
  const habit = madeUp.habits.find((h) => h.id === record.habitId)!
  return {
    id: roundId, kind: 'first', scene, wording: FIRST_WORDS, sealHash: '', sealedAt: '', salt: '', goals, entryAt, answers, habit, reasons: [],
    notes: { habitId: habit.id, text: `${habit.team} set the ${habit.ability.toLowerCase()} here in ${share(habit.early)}.`, early: habit.early, spot },
    seats: answers.map(({ seat }) => ({ seat, state: 'answered' })),
    reading: readArrows(answers, spot, goals, entryAt, { spotLevel }),
  }
}

export type Plan = { place: string; seats: Seat[]; second: number }

/** One row for each plan: where it ends, who went, and when the last of them gets there. */
export function plansOf(shown: Shown): Plan[] {
  return shown.reading.groups.map((seats) => {
    const group = shown.answers.filter((a) => seats.includes(a.seat))
    const ends = group.map((a) => a.path[a.path.length - 1]!)
    const middle = at(ends.reduce((s, p) => s + p.x, 0) / ends.length, ends.reduce((s, p) => s + p.y, 0) / ends.length)
    const near = (p: { at: Point }) => Math.hypot(p.at.x - middle.x, p.at.y - middle.y)
    const place = madeUp.world.places.reduce((best, p) => (near(p) < near(best) ? p : best))
    return {
      seats, place: near(place) < 9 ? place.name : 'Open ground',
      second: Math.max(...group.map((a) => a.leaveAt + pathLength(a.path) / constants.runSpeed)),
    }
  })
}
