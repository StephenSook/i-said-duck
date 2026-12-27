// The arrows here are for this test only. A page only ever shows arrows that somebody drew.
import type { Answer, Point, Seat, Shown } from '@duck/contracts'
import { readArrows } from '@duck/reader'
import { describe, expect, it } from 'vitest'
import { madeUp } from '../content.ts'
import { hitsWall } from '../map/route.ts'
import { newRoom, viewFor } from '../local/room.ts'
import { share } from '../ui/words.ts'
import { plansOf } from './plans.ts'
import { countPlans, spotLine } from './say.ts'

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

function madeUpReveal(): Shown {
  const roundId = 'made-up-example'
  const { scene, spot, spotLevel, entryAt, roundEndsAt } = record
  const answers: Answer[] = ([1, 2, 3, 4, 5] as const).map((seat) => ({ seat, roundId, path: PATHS[seat], leaveAt: 0, stamp: null, endLevel: 0 }))
  const goals: Shown['goals'] = [{ who: 'one', how: 'clear-with-ability', grade: 'best' }]
  const habit = madeUp.habits.find((h) => h.id === record.habitId)!
  return {
    id: roundId, kind: 'first', scene, roundEndsAt, wording: 'Somebody clear the alarm box before we go in.', sealHash: '', sealedAt: '', salt: '', goals, entryAt, answers, habit, reasons: [],
    notes: { habitId: habit.id, text: `${habit.team} set the ${habit.ability.toLowerCase()} here in ${share(habit.early)}.`, early: habit.early, spot, spotLevel },
    seats: answers.map(({ seat }) => ({ seat, state: 'answered' })),
    reading: readArrows(answers, spot, goals, entryAt, { spotLevel }),
  }
}

const shown = madeUpReveal()

describe('the reveal of a made-up test round', () => {
  it('has a first look with a made-up scene and no arrows', () => {
    const first = viewFor('coach', newRoom(madeUp, { revealAfter: 0 }))
    if (first.phase !== 'writing') throw new Error(first.phase)
    expect(first.scene.madeUp).toBe(true)
    expect(Object.keys(first).filter((k) => /answer|reading|arrow|path/i.test(k))).toEqual([])
    expect(JSON.stringify(first)).not.toMatch(/"path"|"answers"|"leaveAt"/)
  })
  it('reads as five arrows, three plans and nobody at the spot', () => {
    expect(countPlans(shown.reading)).toBe('5 arrows, 3 plans.')
    expect(shown.reading).toMatchObject({ owner: 'nobody', sure: true })
    expect(spotLine(shown)).toBe('Nobody goes to that spot.')
  })
  it('every arrow starts on its own dot and never goes through a wall', () => {
    for (const a of shown.answers) {
      const dot = shown.scene.players.find((p) => p.seat === a.seat)!
      expect(a.path[0]).toEqual({ x: dot.x, y: dot.y })
      a.path.slice(1).forEach((p, i) => expect(hitsWall(a.path[i]!, p, madeUp.world.walls), `seat ${a.seat} step ${i}`).toBe(false))
    }
  })
  it('gives one row per plan, and every seat is in exactly one row', () => {
    const rows = plansOf(shown, madeUp.world)
    expect(rows).toHaveLength(3)
    expect(rows.flatMap((r) => r.seats).sort()).toEqual([1, 2, 3, 4, 5])
    expect(new Set(rows.map((r) => r.place)).size).toBe(3)
  })
  it('says near when a plan stops short of a place, and open ground when nothing is close', () => {
    const place = madeUp.world.places.find((p) => p.name === 'Garden')!
    const one = (x: number, y: number, hold?: true) => plansOf({ ...shown, answers: [{ ...shown.answers[0]!, path: [at(6, 6), at(x, y)], ...(hold ? { hold } : {}) }], reading: { ...shown.reading, groups: [[1]] } }, { ...madeUp.world, places: [place] })[0]!
    expect(one(place.at.x, place.at.y).place).toBe('Garden')
    expect(one(place.at.x - 6, place.at.y).place).toBe('Near Garden')
    expect(one(place.at.x - 20, place.at.y).place).toBe('Open ground')
    expect(one(6, 6, true)).toMatchObject({ place: 'Stays put', second: 0 })
  })
  it('gives a group the name of a place only when each of them earns it alone', () => {
    const named = (...ends: Point[]) => plansOf({
      ...shown, answers: ends.map((end, i) => ({ ...shown.answers[i]!, path: [at(7, 21), at(25, 22), end] })), reading: { ...shown.reading, groups: [ends.map((_, i) => (i + 1) as Seat)] },
    }, madeUp.world)[0]!.place
    const [above, below] = [at(35.85, 16.85), at(35.85, 21.75)]
    expect([named(above), named(below)]).toEqual(['Near The corner', 'Near The corner'])
    expect(named(above, below)).toBe('Near The corner')
    const corner = madeUp.world.places.find((p) => p.name === 'The corner')!.at
    expect(named(corner, at(corner.x + 1, corner.y))).toBe('The corner')
    expect(named(corner, above)).toBe('Near The corner')
  })
})
