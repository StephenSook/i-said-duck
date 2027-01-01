import { expect, test } from 'vitest'
import { facts } from '../docs/facts.json' with { type: 'json' }
import { seasonTable, testTable } from './test_table.ts'

const span = { from: '2030-02-01', to: '2030-02-03', total: 8 }
const tests = {
  madeUp: true,
  habits: { ...span, held: 5 },
  methods: { ...span, simple: -1, raw: -3, model: -2 },
  luck: { ...span, round: 6, team: 4, match: 3 },
  doorway: { ...span, advice: 2, metres: 1 },
  arrows: { ...span, agreed: 7, target: 6 },
  words: { ...span, sameWords: 3, newWords: 5 },
}
const people = { rounds: 8, from: span.from, to: span.to, countedBy: 'Made-up count' }
const measured = {
  madeUp: true,
  samePerson: { ...people, agreements: 3, pairs: 4, people: 2 },
  otherPeople: { ...people, agreements: 8, pairs: 12, people: 4 },
  coachTime: { ...people, withPageSeconds: 30, withoutPageSeconds: 45, people: 3 },
}

test('the selected sample replaces the example and names every outcome', () => {
  const habits = { ...tests.habits, faded: 2, unclear: 1, countedBy: 'habits.py' }
  const { rows } = seasonTable(testTable({}), { tests: { madeUp: true, habits } })
  expect(rows[0]?.[2]).toContain('5 of 8 made-up habits held. 2 faded. 1 unclear. Counted by habits.py.')
  expect(rows[0]?.[3]).toBe('Feb 1, 2030 to Feb 3, 2030')
})

test('one unclear habit is not a loss', () => {
  const habits = { ...span, total: 1, held: 0, faded: 0, unclear: 1, countedBy: 'habits.py' }
  const luck = { ...span, total: 1, countedBy: 'habits.py', round: 1, team: 0, match: 0 }
  const { rows } = seasonTable(testTable({}), { tests: { madeUp: true, habits, luck } })
  expect(rows[0]?.[1]).toBe('Not clear yet')
  expect(rows[2]?.[2]).toContain('Of 1 made-up habit,')
})

test('hidden dates give totals without a rate', () => {
  const habits = { ...tests.habits, from: '', to: '', faded: 2, unclear: 1, countedBy: 'habits.py' }
  const { rows } = seasonTable(testTable({}), { tests: { madeUp: true, habits } })
  expect(rows[0]?.[2]).toContain('8 made-up habits tested. 5 held. 2 faded. 1 unclear.')
  expect(rows[0]?.[3]).toBe('Dates unavailable')
})

test('a file with all six results gives the numbers and both dates for each', () => {
  const { rows } = testTable({ tests })
  expect(rows.map(row => row[2])).toEqual([
    '5 of 8 made-up habits', '8 cases. Simple -1, plain -3, model -2.',
    'Of 8 habits, 6 by round, 4 by team per match, 3 by match. Rounds in one match are linked, so counting them separately makes luck look less likely than it is.',
    '2 of 8 moves by 1 m', '7 of 8 drawings. Goal 6.',
    'Met the goal with new words 5 of 8 times, same words 3 of 8.',
  ])
  for (const row of rows) {
    expect(row[1]).not.toContain('Not tested yet')
    expect(row[3]).toBe('Feb 1, 2030 to Feb 3, 2030')
  }
})

test('agreement and the time of the coach appear once they are measured, with every count and date', () => {
  const { rows } = testTable({ tests: measured })
  expect(rows.slice(6).map(row => row.slice(1))).toEqual([
    ['3 of 4 pairs matched', 'Same words twice, with other rounds between. 2 people, 8 rounds.', 'Feb 1, 2030 to Feb 3, 2030'],
    ['8 of 12 pairs matched', 'Same words. 4 people, 8 rounds. Two arrows can differ and both be fair.', 'Feb 1, 2030 to Feb 3, 2030'],
    ['30 seconds with this page, 45 without', 'The middle time. 3 people, 8 rounds of the same kind.', 'Feb 1, 2030 to Feb 3, 2030'],
  ])
  for (const key of ['samePerson', 'otherPeople', 'coachTime']) {
    const one = testTable({ tests: { madeUp: true, [key]: measured[key as 'coachTime'] } }).rows
    expect(one).toHaveLength(7)
    expect(one[6]![1]).not.toContain('Not tested yet')
  }
})

test('a result that is not complete never shows a number', () => {
  for (const [key, broken] of [['samePerson', { pairs: undefined }], ['samePerson', { agreements: 5 }], ['otherPeople', { people: 1 }],
    ['coachTime', { withoutPageSeconds: undefined }], ['coachTime', { withPageSeconds: 0 }], ['coachTime', { to: undefined }]] as const) {
    const { rows } = testTable({ tests: { madeUp: true, [key]: { ...measured[key], ...broken } } })
    expect(rows).toHaveLength(7)
    expect(rows[6]!.slice(1)).toEqual(['Not tested yet', 'The result is not complete.', ''])
  }
})

test('the AI result needs the score, date and marker together', () => {
  const file = { madeUp: true, facts }
  const check = testTable(file).rows[4]!
  expect(check[1]).toContain('Not tested yet with people')
  expect(check[2]).toMatch(/AI.*missed.*made-up drawings/)
  for (const id of ['score', 'scored-on', 'marker']) {
    const rest = facts.filter(f => f.id !== id)
    for (const broken of [rest, [...rest, { id, say: {} }], [...facts, { id, say: '' }]]) {
      expect(testTable({ ...file, facts: broken }).rows[4]).toEqual(testTable({}).rows[4])
    }
  }
})

test('no results still gives six questions, and tells a private result from no test', () => {
  for (const file of [null, {}, { facts: [] }, { tests: [] }, { tests: { ...tests, madeUp: false } }]) {
    const { rows } = testTable(file)
    expect(rows).toHaveLength(6)
    for (const [i, [question, answer, next, date]] of rows.entries()) {
      expect(question).toMatch(/\?$/)
      // The method test and the luck check ran on match data, so they never say "not tested".
      const ran = i === 1 || i === 2
      expect(answer).toBe(ran ? 'Tested, not shown yet' : 'Not tested yet')
      expect(next).toMatch(ran ? /^We ran it on match data\./ : /^Needs /)
      expect(date).toBe('')
    }
  }
})

test('a loss stays visible, including a count of zero', () => {
  const { rows } = testTable({ tests: { ...tests, words: { ...span, sameWords: 4, newWords: 0 } } })
  expect(rows[5]?.[1]).toBe('New words did worse')
  expect(rows[5]?.[2]).toContain('0 of 8')
  expect(testTable({ tests: { ...tests, methods: { ...tests.methods, model: -0.5 } } }).rows[1]?.[1]).toContain('lost')
})

test('the three methods show how often each range held, and a method that lost says so', () => {
  const methods = { ...span, total: 20, simple: -2, raw: -3, model: -1, inside: { simple: 15, raw: 12, model: 17 }, habits: { total: 10, inside: { simple: 7, raw: 5, model: 8 } } }
  const row = testTable({ tests: { ...tests, methods } }).rows[1]!
  expect(row[1]).toBe('No. Our model scored highest')
  expect(row[2]).toBe('Each method gave a range for the later rounds. Of 20 defence cases, the real count fell inside 17 times for our model, 15 for the simple count and 12 for the plain rate. We aimed for 9 in 10. On the 10 habits alone: 8, 7 and 5.')
  expect(testTable({ tests: { ...tests, methods: { ...methods, simple: -0.5 } } }).rows[1]![1]).toBe('Yes, it scored highest')
  expect(testTable({ tests: { ...tests, methods: { ...methods, simple: -1 } } }).rows[1]![1]).toBe('No, the best score was a tie')
  // More than were tried is no result. The short line with the scores stays.
  expect(testTable({ tests: { ...tests, methods: { ...methods, inside: { ...methods.inside, raw: 21 } } } }).rows[1]![2]).not.toContain('21')
})

test('only the broken row falls back, with no bad count or date', () => {
  const good = testTable({ tests }).rows
  const empty = testTable({}).rows
  for (const broken of [null, '8', [], ...[
    { advice: 9 }, { advice: -1 }, { advice: 1.5 }, { advice: '2' }, { total: 0 },
    { total: NaN }, { total: Infinity }, { metres: {} }, { from: '2030-02-30' },
    { to: '2029-01-01' }, { to: null }, { from: ['2030-02-01'] },
  ].map(change => ({ ...tests.doorway, ...change }))]) {
    const { rows } = testTable({ tests: { ...tests, doorway: broken } })
    expect(rows).toEqual(good.with(3, empty[3]!))
  }
})
