import * as fc from 'fast-check'
import { readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import { BROKEN, REAL, play, type Event, type Rule } from './judge.ts'

// The reader is slow and is not what these tests are about. Every other line is the room's real code.
vi.mock('@duck/reader', async (real) => ({
  ...(await real<typeof import('@duck/reader')>()),
  readArrows: () => ({ owner: 'nobody', seats: [], usedAbility: [], arrivals: [], groups: [], uncoveredFor: 0, goalsMet: [false], sure: true }),
}))

const saved = Object.keys(BROKEN).map((name) => ({ name, ...(JSON.parse(readFileSync(`spec/traces/${name}.json`, 'utf8')) as { breaks: Rule; steps: Event[] }) }))

describe('the failures TLA+ found', () => {
  it.each(saved)('$name breaks a room with that fault, by the same rule', ({ name, breaks, steps }) => {
    expect([...play(steps, BROKEN[name]).broken]).toEqual([breaks])
  })
  it.each(saved)('$name does not break the real room', ({ steps }) => expect([...play(steps).broken]).toEqual([]))
})

describe('10,000 random orders under the same four rules', () => {
  const coach = fc.constantFrom('Seal', 'Reveal', 'NextRound', 'Finish', 'Wait', 'Seal', 'Wait', 'Reveal', 'NextRound').map((step): Event => ({ step, seat: 0, try: 0, drawnFor: 0 }))
  const arrive = fc.record({ step: fc.constant('Arrive'), seat: fc.integer({ min: 1, max: 5 }), try: fc.integer({ min: 1, max: 2 }), drawnFor: fc.integer({ min: 1, max: 3 }) })
  const orders = fc.array(fc.oneof(coach, arrive), { minLength: 1, maxLength: 40, size: 'max' })
  const seed = 20261226

  it('the real room keeps every rule', async () => {
    let taken = 0
    let second = 0
    await fc.assert( // without await, fast-check 5 would pass whatever it found
      fc.property(orders, (events) => {
      const end = play(events, REAL)
      taken += end.taken
      if (end.state.now.id !== 'round-1' && end.taken) second++
      expect([...end.broken]).toEqual([])
    }), { numRuns: 10_000, seed })
    expect(taken).toBeGreaterThan(10_000) // the orders really do lock arrows
    console.log(`${taken} arrows taken, ${second} orders reached new words with answers`)
    expect(second).toBeGreaterThan(500) // and really do reach new words
  }, 60_000)
  it.each(saved)('and finds the planted $name', async ({ name, breaks }) => {
    const found = new Set<Rule>()
    for (const events of await fc.sample(orders, { numRuns: 2000, seed })) for (const rule of play(events, BROKEN[name]).broken) found.add(rule)
    expect([...found]).toContain(breaks)
  }, 30_000)
})
