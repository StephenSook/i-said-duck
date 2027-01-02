import { expect, test, vi } from 'vitest'
import { madeUp } from '../content.ts'
import { files, soloFiles } from '../habits/testing.ts'
import { openingFor } from '../local/opening.ts'
import { readLink } from '../local/useSteps.ts'
import * as source from './index.ts'
import { testResults } from './fields.ts'
import { seasonOf } from './season.ts'

function sample() {
  const { pond, ...rest } = files()
  return structuredClone({ ...rest, world: pond.world, places: { madeUp: true, places: madeUp.places }, scenes: madeUp.scenes, habits: { madeUp: true, habits: pond.habits } })
}

const repeatedResults = () => {
  const span = { people: 2, rounds: 8, from: '2030-02-01', to: '2030-02-03', countedBy: 'Made-up count' }
  return {
    madeUp: true,
    samePerson: { ...span, agreements: 3, pairs: 4 },
    otherPeople: { ...span, agreements: 15, pairs: 20 },
    coachTime: { ...span, withPageSeconds: 30, withoutPageSeconds: 45 },
  }
}

test('a complete breakdown must add up to the number tested', () => {
  const doc = sample()
  const habits = { total: 8, held: 3, faded: 2, unclear: 3, from: '2030-02-01', to: '2030-02-03', countedBy: 'Made-up count' }
  const tests = { madeUp: true, habits }
  Object.assign(doc.season, { tests })
  expect(seasonOf(doc).tests).toEqual(tests)
  for (const change of [{ faded: 1 }, { unclear: 4 }, { held: 2 }, { unclear: undefined }, { faded: -1, unclear: 6 }]) {
    Object.assign(doc.season, { tests: { ...tests, habits: { ...habits, ...change } } })
    expect(() => seasonOf(doc)).toThrow()
  }
})

test('the shipped documents pass every check together', () => {
  expect(seasonOf(sample()).content).toEqual({ ...madeUp, recorded: [] })
})

test('uploaded goals apply on both maps, old rounds stay clear and links can override', () => {
  const doc = soloFiles(true)
  doc.scenes[0]!.goal = 'ignore'
  doc.scenes[1]!.goal = 'clear-with-ability'
  doc.scenes[4]!.goal = 'go-around'
  const selected = vi.spyOn(source, 'selected', 'get').mockReturnValue(seasonOf(doc))
  try {
    expect(openingFor('pond-1').goal.how).toBe('ignore')
    expect(openingFor('pond-3').goal.how).toBe('clear-with-ability')
    expect(readLink('#round=roof-1&words=Go')!.goals.map(g => g.how)).toEqual(['go-around'])
    expect(readLink('#round=pond-1&words=Go&goals=clear-with-ability')!.goals.map(g => g.how)).toEqual(['clear-with-ability'])
  } finally { selected.mockRestore() }
})

test('only the three solo goal strings pass the exact field check', () => {
  const doc = sample()
  const first = doc.scenes[0]!
  first.goal = 'go-around'
  expect(seasonOf(doc).content.scenes[0]!.goal).toBe('go-around')
  for (const goal of ['clear', '', 'ignore ', null, false, 0, ['ignore'], { how: 'ignore' }]) {
    Object.assign(first, { goal })
    expect(() => seasonOf(doc)).toThrow()
  }
  Object.assign(first, { goal: 'ignore', extra: true })
  expect(() => seasonOf(doc)).toThrow()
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

test('the method scores need counts that fit, and both groups or none', () => {
  const methods = { from: '2030-02-01', to: '2030-02-03', countedBy: 'Made up', total: 20, simple: -2, raw: -3, model: -1 }
  const held = { simple: 15, raw: 12, model: 17 }
  const good = (more: object) => testResults({ madeUp: true, methods: { ...methods, ...more } })
  expect(good({})).toBe(true)
  expect(good({ inside: held, habits: { total: 17, inside: held } })).toBe(true)
  expect(good({ inside: held })).toBe(false)
  expect(good({ inside: { ...held, raw: 21 }, habits: { total: 17, inside: held } })).toBe(false)
  expect(good({ inside: held, habits: { total: 16, inside: held } })).toBe(false)
  // The habits are some of the 20 cases: not 21, and not with more misses than there are.
  expect(good({ inside: held, habits: { total: 21, inside: held } })).toBe(false)
  expect(good({ inside: held, habits: { total: 10, inside: { simple: 7, raw: 5, model: 6 } } })).toBe(false)
})

test('repeated-answer and coach-time results need complete, dated measurements', () => {
  expect(testResults(repeatedResults())).toBe(true)

  const changes: ((tests: ReturnType<typeof repeatedResults>) => void)[] = [
    tests => { delete (tests.samePerson as Partial<typeof tests.samePerson>).pairs },
    tests => { tests.otherPeople.agreements = tests.otherPeople.pairs + 1 },
    tests => { delete (tests.samePerson as Partial<typeof tests.samePerson>).from },
    tests => { tests.otherPeople.to = '2030-01-31' },
    tests => { delete (tests.coachTime as Partial<typeof tests.coachTime>).people },
    tests => { delete (tests.samePerson as Partial<typeof tests.samePerson>).rounds },
    tests => { tests.otherPeople.people = 1 },
    tests => { tests.coachTime.withPageSeconds = 0 },
    tests => { tests.coachTime.withoutPageSeconds = -1 },
    tests => { delete (tests.coachTime as Partial<typeof tests.coachTime>).withoutPageSeconds },
    tests => { delete (tests.coachTime as Partial<typeof tests.coachTime>).withPageSeconds },
  ]
  for (const change of changes) {
    const tests = repeatedResults()
    change(tests)
    expect(testResults(tests)).toBe(false)
  }
})

test('only a matching season supplies counted results with a source', async () => {
  const doc = JSON.parse(JSON.stringify(sample()).replaceAll('"madeUp":true', '"madeUp":false'))
  const habits = { total: 8, held: 3, from: '2030-02-01', to: '2030-02-03', countedBy: 'Second count' }
  doc.season.tests = { madeUp: false, habits }
  const season = seasonOf(doc)
  const { seasonTable, testTable } = await import('../../../scripts/test_table.ts')
  const fallback = testTable({ tests: doc.season.tests }, { ...habits, held: 5 })
  expect(fallback.rows[0]![2]).toBe('5 of 8 made-up habits')
  const table = seasonTable(fallback, season)
  expect(table.rows[0]).toEqual([fallback.rows[0]![0], 'Some held', '3 of 8 habits. Counted by Second count.', 'Feb 1, 2030 to Feb 3, 2030'])
  expect(table.rows.slice(1)).toEqual(fallback.rows.slice(1))
  for (const broken of [{ held: 9 }, { countedBy: '' }, { from: '2030-02-30' }, { extra: 1 }]) {
    doc.season.tests.habits = { ...habits, ...broken }
    expect(() => seasonOf(doc)).toThrow()
  }
  doc.season.tests = { madeUp: true, habits }
  expect(() => seasonOf(doc)).toThrow()
  // Without round pairs somebody plays the made-up rounds, but the counted results stay.
  doc.season.tests = { madeUp: false, habits }
  doc.season.permissions = { dates: true, opponents: true, singleRounds: true, roundPairs: false }
  delete doc.maps.examples
  doc.scenes = []
  doc.places.places = {}
  expect(seasonTable(fallback, seasonOf(doc)).rows[0]![2]).toBe('3 of 8 habits. Counted by Second count.')
})
