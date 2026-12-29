import { expect, test } from 'vitest'
import { madeUp } from '../content.ts'
import { soloFiles } from '../habits/testing.ts'
import { hitsWall, insideWall } from '../map/route.ts'
import type { Documents } from './fields.ts'
import { seasonOf } from './season.ts'

test('an old season stays on its one practice floor, even with two opponents', () => {
  const season = seasonOf(soloFiles(false))
  expect(season.content).toEqual({ ...madeUp, recorded: [] })
  expect(season.examples).toEqual([season.content])
})

test('each floor gets only its own pairs, counts and walks', () => {
  const season = seasonOf(soloFiles(true))
  expect(season.examples.map(c => c.world.name)).toEqual(['Pondside', 'rooftops'])
  expect(season.content).toEqual({ ...madeUp, recorded: [] })
  const roof = season.examples[1]!
  expect(roof.habits.map(h => h.team)).toEqual(['Kettles'])
  expect(roof.recorded).toEqual([])
  expect(roof.scenes).toHaveLength(4)
  expect(roof.scenes[0]!.scene.players).not.toEqual(roof.scenes[1]!.scene.players)
  expect(season.data.ready).toContain(roof.habits[0]!.id)
  expect(Object.keys(roof.places)).toEqual(roof.scenes.map(r => r.scene.id))
  for (const { scene, approvedBy } of roof.scenes) {
    expect(scene.madeUp && roof.madeUp).toBe(true)
    expect(approvedBy).toBe('agent')
    expect(scene.players.some(p => roof.world.walls.some(w => insideWall(p, w)))).toBe(false)
    for (const place of roof.places[scene.id]!) for (const walk of Object.values(place.routeFrom)) {
      expect(walk.some((p, i) => i > 0 && hitsWall(walk[i - 1]!, p, roof.world.walls))).toBe(false)
    }
  }
})

const roofHabit = (d: Documents) => d.season.habits.find(h => h.id === d.scenes.at(-1)!.habitId)!

const plant: Record<string, (d: Documents) => void> = {
  floor: d => { d.scenes.at(-1)!.scene.map = d.world.name },
  pair: d => { d.scenes.at(-1)!.similarId = d.scenes[0]!.scene.id },
  duplicate: d => { d.scenes.at(-1)!.scene.id = d.scenes[0]!.scene.id },
  seat: d => { d.scenes.at(-1)!.scene.players[0]!.seat = 2 },
  review: d => { d.scenes.at(-1)!.approvedBy = 'coach' },
  source: d => { d.scenes.at(-1)!.scene.madeUp = false },
  unknown: d => { Object.assign(d.maps.examples!.at(-1)!, { private: true }) },
  spot: d => { d.scenes.at(-1)!.spot[0]!.x++ },
  place: d => { d.places.places['roof-1'] = d.places.places['pond-1']! },
  walk: d => { d.places.places['roof-2']![0]!.routeFrom[1][0]!.x++ },
  wall: d => { d.places.places['roof-2']![0]!.routeFrom[1].splice(1, 0, { x: 35, y: 10 }) },
  extra: d => { d.places.places.spare = d.places.places['roof-1']! },
  habit: d => { d.scenes.at(-1)!.habitId = d.scenes[0]!.habitId },
  map: d => { d.maps.examples!.at(-1)!.map = d.world.name },
  missing: d => { delete d.maps.examples },
  repeated: d => { d.maps.examples!.push(d.maps.examples![0]!) },
  count: d => { roofHabit(d).early.hits++ },
  period: d => { roofHabit(d).later.from = d.habits.habits[0]!.later.from },
  others: d => { roofHabit(d).others = d.habits.habits[0]!.others },
  dates: d => { d.maps.examples![0]!.others.to = d.maps.examples!.at(-1)!.others.to },
  boxes: d => { roofHabit(d).boxes[0]!.date = d.habits.habits[0]!.early.from },
}
test.each(Object.keys(plant))('one bad %s refuses the whole season', key => {
  const doc = soloFiles(true)
  expect(seasonOf(doc).examples).toHaveLength(2)
  plant[key]!(doc)
  expect(() => seasonOf(doc)).toThrow()
})
