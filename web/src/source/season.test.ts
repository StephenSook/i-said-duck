import { expect, test } from 'vitest'
import { madeUp } from '../content.ts'
import { files } from '../habits/testing.ts'
import { seasonOf } from './season.ts'

function sample() {
  const { pond, ...rest } = files()
  return structuredClone({ ...rest, world: pond.world, places: { madeUp: true, places: madeUp.places }, scenes: madeUp.scenes, habits: { madeUp: true, habits: pond.habits } })
}

test('the shipped documents pass every check together', () => {
  expect(seasonOf(sample()).content).toEqual({ ...madeUp, recorded: [] })
})

test('old seasons still open, new ones keep the reviewer and check missing movement', () => {
  const doc = sample()
  for (const item of Object.values(doc.weapons.mainPlayer)) delete item.missingMovement
  expect(seasonOf(doc).content.scenes[0]!.approvedBy).toBe('us')
  for (const who of ['agent', 'person', 'coach'] as const) {
    for (const r of doc.scenes) r.approvedBy = who
    expect(seasonOf(doc).content.scenes.every(r => r.approvedBy === who)).toBe(true)
  }
  doc.scenes[0]!.approvedBy = 'agent'
  expect(() => seasonOf(doc)).toThrow()
  doc.scenes[0]!.approvedBy = 'coach'
  const first = Object.values(doc.weapons.mainPlayer)[0]!
  first.missingMovement = first.mainPlayerRounds + first.someoneElseRounds
  expect(() => seasonOf(doc)).toThrow()
})

test('bad fields anywhere in a set refuse the whole season', () => {
  const changes: ((d: ReturnType<typeof sample>) => void)[] = [
    d => { d.places.madeUp = false },
    d => { d.maps.maps[0]!.madeUp = false },
    d => { d.scenes[0]!.scene.madeUp = false },
    d => { d.habits.madeUp = false },
    d => { d.scenes[0]!.scene.players[0]!.ageSeconds = 3 },
    d => { d.scenes[0]!.scene.players[0]!.seat = 2 },
    d => { d.scenes[0]!.use = 'room' },
    d => { d.scenes[0]!.spot[0]!.x++ },
    d => { d.scenes[0]!.approvedAt = '2030-02-29' },
    d => { d.habits.habits[0]!.timing.buy++ },
    d => { d.habits.habits[0]!.others.series = -1 },
    d => { d.habits.habits[0]!.boxes[0]!.date = null },
    d => { d.habits.habits[0]!.cells[0]!.x = 900 },
    d => { d.answers.answers[0]!.from.x = Infinity },
    d => { d.answers.answers[0]!.agent = 'Fixer' },
    d => { d.season.habits[0]!.boxes[0]!.opponent = d.season.habits[0]!.team },
    d => { d.season.habits[0]!.boxes[0]!.agent = 'Scout' },
    d => { d.season.habits[0]!.agent = 'Scout' },
    d => { d.weapons.weapons[0]!.agents[1]!.agent = d.weapons.weapons[0]!.agents[0]!.agent },
    d => { d.weapons.weapons[0]!.team = 'Absent' },
    d => { d.tried.abilities.push({ ...d.tried.abilities[0]!, ability: 'Odin' }) },
    d => { d.weapons.weapons[0]!.held.hits = 0.5 },
    d => { d.season.habits[0]!.id = d.habits.habits[0]!.id },
    d => { d.tried.tried[0]!.ability = 'Unknown' },
    d => { d.tried.oldNotes[0]!.habitId = 'absent' },
    d => { Object.assign(d.scenes[0]!.scene, { extra: true }) },
  ]
  for (const change of changes) {
    const set = sample()
    change(set)
    expect(() => seasonOf(set), String(change)).toThrow()
  }
})
