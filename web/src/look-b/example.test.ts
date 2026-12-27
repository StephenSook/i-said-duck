import { describe, expect, it } from 'vitest'
import { madeUp } from '../content.ts'
import { hitsWall } from '../map/route.ts'
import { countPlans, spotLine } from '../reveal/say.ts'
import { madeUpReveal, plansOf } from './example.ts'

const shown = madeUpReveal()

describe('the made-up reveal', () => {
  it('is marked as made up', () => expect(shown.scene.madeUp).toBe(true))
  it('reads as five people, three plans and nobody at the spot', () => {
    expect(countPlans(shown.reading)).toBe('5 people, 3 plans.')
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
    const rows = plansOf(shown)
    expect(rows).toHaveLength(3)
    expect(rows.flatMap((r) => r.seats).sort()).toEqual([1, 2, 3, 4, 5])
    expect(new Set(rows.map((r) => r.place)).size).toBe(3)
  })
})
