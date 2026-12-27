import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import type { Draft, Reading } from '@duck/contracts'
import constants from '@duck/contracts/constants.json' with { type: 'json' }
import { metresToSpot } from '@duck/reader'
import { asDrawn } from '../../reader/cases/score.ts'
import { record, type Row } from '../../reader/cases/format.ts'
import { directory, files } from '../../scripts/seal_marks.ts'
import { LIMITS, draftFaults, plain, readingFaults, ringFaults, rounds, rust, type Asked } from './agree.ts'

// These drawings were opened long ago. They compare our two programs here, and are no check against people.
it('Rust and TypeScript read the 30 old drawings the same way', () => {
  const { rows } = JSON.parse(readFileSync(join(directory, files[1]), 'utf8')) as { rows: Row[] }
  expect(rows).toHaveLength(30)
  for (const row of rows) {
    const { spot, spotLevel, entryAt } = record(row.id)
    const asked = { answers: asDrawn(row.answers), spot, spotLevel, goals: [], deadline: entryAt }
    expect(readingFaults(rust.read(asked), plain(asked)), `drawing ${row.id}`).toEqual([])
    for (const a of asked.answers) expect([...draftFaults(a, LIMITS), ...ringFaults(a.path[0]!, a.leaveAt, LIMITS)], `drawing ${row.id}`).toEqual([])
  }
}, 30_000)

// The first of the 10,000 arrows. All of them take longer, so they have their own command: pnpm core:agree
it('Rust and TypeScript agree on the first 200 random arrows', () => {
  for (const asked of rounds(constants.seed, 200)) expect(readingFaults(rust.read(asked), plain(asked)), JSON.stringify(asked)).toEqual([])
}, 30_000)

it('every kind of broken drawing gets the same word from both', () => {
  const line = [{ x: 0, y: 0 }, { x: 5, y: 0 }]
  const base: Draft = { path: line, leaveAt: 0, stamp: null, endLevel: 0 }
  const used = (at: number) => ({ ...base, stamp: { ability: 'Drone', at } })
  const hold = { ...base, path: [line[0]!], hold: true as const }
  const flood = Array.from({ length: constants.maxPoints + 1 }, (_, i) => ({ x: i / 100, y: 0 }))
  const broken = [
    { ...base, path: [] }, { ...base, path: flood }, { ...base, path: [{ x: NaN, y: 0 }, line[1]!] }, { ...base, path: [line[0]!, { x: constants.maxCoordinate + 1, y: 0 }] },
    { ...base, leaveAt: -1 }, { ...base, leaveAt: 31 }, { ...base, leaveAt: NaN }, used(-0.1), used(1.1), used(NaN), { ...hold, leaveAt: 1 }, { ...hold, path: line },
  ]
  for (const draft of broken) expect([rust.check(draft, LIMITS), ...draftFaults(draft, LIMITS)]).toEqual(['empty'])
  const fine = [base, used(0), used(1), hold, { ...base, path: flood.slice(1) }]
  for (const draft of fine) expect([rust.check(draft, LIMITS), ...draftFaults(draft, LIMITS)]).toEqual(['ok'])
})

// A random arrow never needs the shakes, because the check with a spot 1 metre bigger or smaller speaks first.
// A path that doubles back does: a shake shortens the way out and moves the end at once. So look for the deadline where "sure" flips.
// It depends on how many of the 1,000 shakes went each way, so another random sequence moves it.
it.each([
  ['out and back', [[-60, 9], [36, 9], [23, 4]]],
  ['out and back from above', [[29, -70], [29, 15], [24, 3]]],
  ['from the other side', [[106, 9.5], [9, 9.5], [23, 3.5]]],
])('the 1,000 shakes decide at the same moment in both, %s', (_, points) => {
  const at = (deadline: number): Asked => ({
    answers: [{ seat: 1, roundId: 'made-up', path: points.map(([x, y]) => ({ x: x!, y: y! })), leaveAt: 0, stamp: null, endLevel: 0 }],
    spot: [{ x: 20, y: 0 }, { x: 26, y: 0 }, { x: 26, y: 6 }, { x: 20, y: 6 }], goals: [], deadline, spotLevel: 0,
  })
  const flip = (sure: (asked: Asked) => boolean) => {
    // Just after arriving it is too close to call, and a second later it is sure.
    let [low, high] = [plain(at(0)).arrivals[0]!.at! + 0.01, plain(at(0)).arrivals[0]!.at! + 1]
    expect([sure(at(low)), sure(at(high))]).toEqual([false, true])
    while (high - low > 1e-6) { const mid = (low + high) / 2; if (sure(at(mid))) high = mid; else low = mid }
    return high
  }
  const [ours, theirs] = [flip((a) => rust.read(a).sure), flip((a) => plain(a).sure)]
  expect(Math.abs(ours - theirs)).toBeLessThan(1e-5)
  // Without the shakes it would flip where a spot 1 metre smaller is still reached in time, which is sooner.
  const slack = metresToSpot(at(0).answers[0]!.path, at(0).spot, -constants.spotSlack)! / constants.runSpeed
  expect(theirs).toBeGreaterThan(slack + 1e-3)
}, 30_000)

it('the comparison sees one changed verdict, one second out of place and a missing field', () => {
  const [asked] = [...rounds(constants.seed, 40)].filter((a) => plain(a).arrivals.some((x) => x.at !== null))
  const right = plain(asked!)
  const { sure, ...missing } = right
  const later = right.arrivals.map((a) => ({ ...a, at: a.at === null ? null : a.at + constants.tolerance * 2 }))
  expect(readingFaults(right, right)).toEqual([])
  for (const wrong of [{ ...right, sure: !sure }, { ...right, seats: [5, 4, 3] }, { ...right, arrivals: later }, missing]) {
    expect(readingFaults(wrong as Reading, right).length).toBeGreaterThan(0)
  }
})
