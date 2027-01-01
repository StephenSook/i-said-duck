import { expect, test } from 'vitest'
import type { Answer } from '@duck/contracts'
import constants from '@duck/contracts/constants.json'
import { metresToSpot, pathLength, readArrows } from '@duck/reader'
import { distance, middle } from '../habits/cluster.ts'
import { practiceBalance } from '../../../scripts/practice_balance.ts'
import { hitsWall } from '../map/route.ts'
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
      const { counts, singlePlan } = practiceBalance([content], ({ scene, habitId }) => {
        const habit = content.habits.find(h => h.id === habitId)!
        return readLink('#' + new URLSearchParams({ round: scene.id, words: firstWords(habit) }))!.goals
      })
      expect(singlePlan).toBeNull()
      const { misses, wins } = counts.find(c => c.how === how)!
      expect(misses + wins).toBe(rounds.length)
      expect(misses).toBeGreaterThanOrEqual(Math.ceil(rounds.length / 3))
    })
  }
}

test('one arrow must work from the same seat to the same place in every scene', () => {
  const pond = practice(null, 'pond-1')
  const pair = { ...pond, scenes: pond.scenes.slice(0, 2) }
  expect(practiceBalance([pair]).singlePlan).toMatch(/one arrow.*pond-1, pond-2/i)
  const renamed = structuredClone(pair)
  for (const place of renamed.places['pond-2']!) place.name += ' elsewhere'
  expect(practiceBalance([renamed]).singlePlan).toBeNull()
  expect(practiceBalance([pair], r => [GOALS[r.scene.id === 'pond-1' ? 1 : 2]!.goal]).singlePlan)
    .toMatch(/one arrow.*pond-1, pond-2/i)
  // Nobody has to use the ability in an ignore round, so an arrow whose ability reaches nothing there still counts.
  const goal = (how: string) => [GOALS.find(g => g.goal.how === how)!.goal]
  const mixed = (madeUp: boolean) => practiceBalance([{ ...pond, madeUp }], r => goal(['pond-1', 'pond-2'].includes(r.scene.id) ? 'clear-with-ability' : 'ignore'))
  expect(mixed(false).singlePlan).toMatch(/one arrow/i)
  expect(mixed(true).singlePlan).toBeNull() // the known limit of our own sample
  expect(practiceBalance([]).singlePlan).toBeNull()
})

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
