import type { Answer, Goal, Place } from '@duck/contracts'
import constants from '@duck/contracts/constants.json' with { type: 'json' }
import { metresToSpot, pathLength, readArrows } from '@duck/reader'
import type { Content, PracticeRecord } from '../web/src/content.ts'
import { middle } from '../web/src/habits/cluster.ts'
import { route } from '../web/src/map/route.ts'
import { GOALS } from '../web/src/ui/words.ts'

const uploaded = (round: PracticeRecord) => [(GOALS.find(g => g.goal.how === round.goal) ?? GOALS[0]!).goal]

// Keep only the same seat, destination and ability choice that won every earlier round.
function winningArrows({ scene, spot, entryAt, spotLevel }: PracticeRecord, places: Place[], goals: Goal[], madeUp: boolean, previous?: Set<string>) {
  const winners = new Set<string>()
  for (const place of places) for (const { seat } of scene.players) {
    if (!seat) continue
    const path = place.routeFrom[seat]
    const length = pathLength(path)
    if (!length || length > constants.runSpeed * entryAt) continue
    for (const stamp of [null, { ability: 'Drone', at: 1 }]) {
      const key = JSON.stringify([seat, place.name, place.level, !!stamp])
      if (previous && !previous.has(key)) continue
      const arrow = { seat, path, roundId: scene.id, leaveAt: 0, endLevel: place.level, stamp }
      const read = readArrows([arrow], spot, goals, entryAt, { spotLevel })
      // An ability that reaches nothing still leaves the same arrow. Our own sample has one such plan, to The corner with a Drone,
      // and both apps carry that sample. So only match files are held to this.
      const counted = !madeUp || read.usedAbility.length === Number(!!stamp)
      if (read.sure && counted && read.goalsMet.some(Boolean)) winners.add(key)
    }
  }
  return winners
}

// Each plan makes the same moves whatever goal the round asks for.
export function practiceBalance(examples: Content[], goalsFor: (round: PracticeRecord) => Goal[] = uploaded) {
  const counts = GOALS.map(({ goal }) => ({ how: goal.how, misses: 0, wins: 0 }))
  const ids: string[] = []
  let winners: Set<string> | undefined
  for (const { scenes, places, world, madeUp } of examples) for (const round of scenes) {
    if (round.use !== 'solo') continue
    const { scene, spot, spotLevel, entryAt } = round
    const goals = goalsFor(round)
    ids.push(scene.id)
    if (!winners || winners.size) winners = winningArrows(round, places[scene.id]!, goals, madeUp, winners)
    const centre = middle(spot)
    const robots = scene.players.flatMap(({ seat, x, y, level }) => seat
      ? [{ seat, level, start: { x, y }, path: route({ x, y }, centre, world) }] : [])
    if (robots.length !== 5) throw Error('Each practice needs five seats.')
    const closest = robots.filter(r => r.path.length).sort((a, b) => pathLength(a.path) - pathLength(b.path))[0]
    const detour = places[scene.id]!.find(p => robots.every(({ seat }) => {
      const path = p.routeFrom[seat]
      return pathLength(path) > 0 && pathLength(path) <= constants.runSpeed * entryAt &&
        metresToSpot(path, spot, constants.abilityReach) === null
    }))
    for (const count of counts) {
      const clear = count.how === 'clear-with-ability'
      const around = count.how === 'go-around'
      if ((around && !detour) || (clear && !closest)) continue
      const answers: Answer[] = robots.map(r => ({
        seat: r.seat, roundId: scene.id, leaveAt: 0,
        ...around ? { path: detour!.routeFrom[r.seat], endLevel: detour!.level, stamp: null }
        : clear && r === closest
          ? { path: r.path, endLevel: spotLevel, stamp: { ability: 'Drone', at: 1 } }
          : { path: [r.start], endLevel: r.level, stamp: null, hold: true as const },
      }))
      const read = readArrows(answers, spot, goals, entryAt, { spotLevel })
      // An uncertain or unplayable plan cannot count toward the required misses.
      if (!read.sure || read.usedAbility.length !== (clear ? 1 : 0) || (around && read.arrivals.some(a => a.at !== null))) continue
      if (read.goalsMet.some(Boolean)) count.wins++
      else count.misses++
    }
  }
  const singlePlan = winners?.size ? `One arrow to the same place wins every scene: ${ids.join(', ')}.` : null
  return { total: ids.length, counts, singlePlan }
}
