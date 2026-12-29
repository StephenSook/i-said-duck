import { expect, test } from 'vitest'
import type { Answer } from '@duck/contracts'
import { pathLength, readArrows } from '@duck/reader'
import { middle } from '../habits/cluster.ts'
import { route } from '../map/route.ts'
import { examples, practice } from './courtyard.ts'
import { readLink } from './useSteps.ts'
import { firstWords } from '../ui/Sentence.tsx'
import { ourTurret } from '../us.ts'

// Five test robots use the opening goals. One takes the shortest walk and clears, or all five hold.
// The coach may change them later. Neither robot gets to choose its own goal.
for (const content of [...examples, practice(ourTurret)]) {
  for (const how of ['clear-with-ability', 'ignore'] as const) {
    test(`${content.world.name}: always choosing ${how} must miss at least one round in three`, () => {
      expect(content.madeUp).toBe(true)
      const rounds = content.scenes.filter(r => r.use === 'solo')
      expect(rounds.length).toBeGreaterThan(0)
      const misses = rounds.filter(({ scene, habitId, spot, spotLevel, entryAt }) => {
        const habit = content.habits.find(h => h.id === habitId)!
        const link = readLink('#' + new URLSearchParams({ round: scene.id, words: firstWords(habit) }))!
        const robots = scene.players.flatMap(({ seat, x, y, level }) => seat
          ? [{ seat, level, start: { x, y }, path: route({ x, y }, middle(spot), content.world) }] : [])
        expect(robots).toHaveLength(5)
        const closest = robots.reduce((a, b) => pathLength(a.path) <= pathLength(b.path) ? a : b)
        const answers: Answer[] = robots.map(r => ({
          seat: r.seat, roundId: scene.id, leaveAt: 0,
          ...how === 'clear-with-ability' && r === closest
            ? { path: r.path, endLevel: spotLevel, stamp: { ability: 'Drone', at: 1 } }
            : { path: [r.start], endLevel: r.level, stamp: null, hold: true as const },
        }))
        const read = readArrows(answers, spot, link.goals, entryAt, { spotLevel })
        expect(read.sure).toBe(true)
        expect(read.usedAbility).toHaveLength(how === 'clear-with-ability' ? 1 : 0)
        return !read.goalsMet.some(Boolean)
      })
      expect(misses.length).toBeGreaterThanOrEqual(Math.ceil(rounds.length / 3))
    })
  }
}
