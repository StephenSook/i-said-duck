import { expect, test } from 'vitest'
import { countOf } from './count.ts'
import { join } from './join.ts'
import { files, shipped, soloFiles } from './testing.ts'
import { seasonOf } from '../source/season.ts'

const id = 'lanterns-courtyard-defence-trapwire'
const match = { date: '2031-03-06', agentPlayed: false }

test.each([
  { [id]: { ...match, date: '2031-02-29' } },
  { [id]: { ...match, date: '2031-03-04' } },
  { [id]: { ...match, agentPlayed: 'false' } },
  { missing: match },
  { [id]: { ...match, extra: true } },
  null, [],
].map(lastMatch => ({ lastMatch })))('both readers refuse a bad last match %j', ({ lastMatch }) => {
  const raw = files()
  const docs = soloFiles(false)
  Object.assign(raw.season, { lastMatch })
  Object.assign(docs.season, { lastMatch })
  expect(() => join(raw)).toThrow()
  expect(() => seasonOf(docs)).toThrow()
})

test('the last match can name a habit from either file', () => {
  const docs = soloFiles(false)
  const lastMatch = { [id]: match, [docs.habits.habits[0]!.id]: { ...match, agentPlayed: true } }
  docs.season.lastMatch = lastMatch
  expect(seasonOf(docs, true).data.lastMatch).toEqual(lastMatch)
})

test('the made-up files join into one set, and it says it is made up', () => {
  const data = shipped()
  expect(data.madeUp).toBe(true)
  expect(data.habits).toHaveLength(14)
  expect(Object.keys(data.worlds).sort()).toEqual(['Pondside', 'courtyard', 'rooftops'])
  expect(data.ready).toEqual(['geese-pondside-alarm', 'swans-pondside-alarm'])
})

test('every shipped count is the count of its boxes', () => {
  for (const h of shipped().habits) for (const part of ['early', 'later'] as const) expect(countOf(h.boxes, part)).toEqual(h[part])
})

test('one count that differs from its boxes stops everything', () => {
  const raw = files()
  raw.season.habits[0]!.early.hits += 1
  expect(() => join(raw)).toThrow(/do not match/)
})

test('a missing date or series that differs from the boxes stops everything too', () => {
  const raw = files()
  raw.season.habits[1]!.later.to = '2031-12-31'
  expect(() => join(raw)).toThrow(/do not match/)
})

test('a weapon view whose parts do not add up stops everything', () => {
  const raw = files()
  raw.weapons.weapons[0]!.kept += 1
  expect(() => join(raw)).toThrow(/do not match/)
})

test('a single counted file in the made-up set stops the whole season', () => {
  const raw = files()
  raw.season.madeUp = false
  expect(() => join(raw)).toThrow(/do not match/)
})

test('made-up files are never mixed with others, whichever file differs', () => {
  for (const name of ['season', 'answers', 'weapons', 'tried', 'maps'] as const) {
    const raw = files()
    raw[name].madeUp = false
    expect(() => join(raw), name).toThrow('The season files do not match.')
  }
  const { habitMadeUp } = join(files())
  expect(Object.values(habitMadeUp).length).toBeGreaterThan(0)
  expect(Object.values(habitMadeUp).every((v) => v === true)).toBe(true)
})
