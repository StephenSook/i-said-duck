import { expect, test } from 'vitest'
import type { Answer } from '@duck/contracts'
import constants from '@duck/contracts/constants.json'
import { metresToSpot, pathLength, readArrows } from '@duck/reader'
import { distance, middle } from '../habits/cluster.ts'
import { hitsWall, route } from '../map/route.ts'
import { examples, practice } from './courtyard.ts'
import { linkOf, readLink } from './useSteps.ts'
import { newRoom } from './setup.ts'
import { GOALS } from '../ui/words.ts'
import { firstWords } from '../ui/Sentence.tsx'
import { ourTurret } from '../us.ts'

// The robots never choose the goal they are scored against.
for (const content of [...examples, practice(ourTurret)]) {
  for (const how of ['clear-with-ability', 'ignore', 'go-around'] as const) {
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
        const detour = content.places[scene.id]!.find(p => robots.every(({ seat }) => {
          const path = p.routeFrom[seat]
          return pathLength(path) > 0 && pathLength(path) <= constants.runSpeed * entryAt &&
            metresToSpot(path, spot, constants.abilityReach) === null
        }))
        const answers: Answer[] = robots.map(r => ({
          seat: r.seat, roundId: scene.id, leaveAt: 0,
          ...how === 'go-around' ? { path: detour!.routeFrom[r.seat], endLevel: detour!.level, stamp: null }
          : how === 'clear-with-ability' && r === closest
            ? { path: r.path, endLevel: spotLevel, stamp: { ability: 'Drone', at: 1 } }
            : { path: [r.start], endLevel: r.level, stamp: null, hold: true as const },
        }))
        const read = readArrows(answers, spot, link.goals, entryAt, { spotLevel })
        expect(read.sure).toBe(true)
        if (how === 'go-around') expect(read.arrivals.every(a => a.at === null)).toBe(true)
        expect(read.usedAbility).toHaveLength(how === 'clear-with-ability' ? 1 : 0)
        return !read.goalsMet.some(Boolean)
      })
      expect(misses.length).toBeGreaterThanOrEqual(Math.ceil(rounds.length / 3))
    })
  }
}

test.each([
  ['pond-1', 'clear-with-ability', 'The corner'],
  ['pond-3', 'go-around', 'Top stairs'],
  ['roof-1', 'clear-with-ability', 'Roof hatch'],
  ['roof-3', 'go-around', 'Chimney'],
  ['court-1', 'ignore', 'Old oak'],
  ['court-3', 'clear-with-ability', 'Our turret'],
] as const)('%s and its partner have a playable opening and keep a coach override', (id, how, place) => {
  const content = practice(null, id)
  const first = content.scenes.find(r => r.scene.id === id)!
  const pair = content.scenes.find(r => r.scene.id === first.similarId)!
  expect(pair.similarId).toBe(id)
  for (const { scene, spot, spotLevel, entryAt } of [first, pair]) {
    const goals = readLink('#round=' + scene.id + '&words=Go')!.goals
    expect(goals.map(g => g.how)).toEqual([how])
    const room = newRoom(content, { sceneId: scene.id })
    room.phase = 'drawing'
    room.now.wording = 'Change the plan.'
    room.now.goals = [GOALS[0]!.goal]
    expect(readLink(linkOf({ room, side: '' }))!.goals).toEqual(room.now.goals)
    const target = content.places[scene.id]!.find(p => p.name === place)!
    const walks: Answer[] = scene.players.flatMap(({ seat, x, y }) => {
      if (!seat) return []
      const path = target.routeFrom[seat]
      expect(path[0]).toEqual({ x, y })
      expect(path.at(-1)).toEqual(target.at)
      expect(path.some((p, i) => i && hitsWall(path[i - 1]!, p, content.world.walls))).toBe(false)
      if (how !== 'clear-with-ability') {
        expect(metresToSpot(path, spot, constants.abilityReach)).toBeNull()
        expect(pathLength(path) / constants.runSpeed).toBeLessThanOrEqual(entryAt)
      }
      return [{ seat, roundId: scene.id, path, endLevel: target.level, leaveAt: 0, stamp: null }]
    })
    expect(walks).toHaveLength(5)
    if (how === 'clear-with-ability') {
      const closest = walks.reduce((a, b) => pathLength(a.path) <= pathLength(b.path) ? a : b)
      closest.stamp = { ability: 'Drone', at: 1 }
    } else {
      const enemy = scene.players.find(p => !p.ours)!
      expect(distance(enemy, target.at)).toBeLessThan(4)
      if (how === 'ignore') {
        // Even at top speed nobody can spend an ability here and join that fight in time.
        const centre = middle(spot)
        const reach = Math.max(...spot.map(p => distance(p, centre))) + constants.abilityReach
        for (const walk of walks) {
          const via = distance(walk.path[0]!, centre) + distance(centre, target.at) - 2 * reach
          expect(via / constants.topSpeed).toBeGreaterThan(entryAt)
        }
      }
    }
    expect(readArrows(walks, spot, goals, entryAt, { spotLevel })).toMatchObject({ sure: true, goalsMet: [true] })
  }
})
