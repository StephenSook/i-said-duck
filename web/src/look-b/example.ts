import constants from '@duck/contracts/constants.json'
import type { Notes, Point, PublicScene, Seat, Shown } from '@duck/contracts'
import { pathLength } from '@duck/reader'
import { madeUp } from '../content.ts'
import { share } from '../ui/words.ts'

export const FIRST_WORDS = 'Somebody clear the alarm box before we go in.'

/** The scene and the habit line for the first screen. No arrows: those only ever come from somebody who drew them. */
export function firstLook(): { scene: PublicScene; notes: Notes } {
  const { scene, spot, habitId } = madeUp.scenes[0]!
  const habit = madeUp.habits.find((h) => h.id === habitId)!
  return { scene, notes: { habitId, text: `${habit.team} set the ${habit.ability.toLowerCase()} here in ${share(habit.early)}.`, early: habit.early, spot, spotLevel: habit.spotLevel } }
}

const at = (x: number, y: number): Point => ({ x, y })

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
