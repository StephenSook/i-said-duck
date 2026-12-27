import { expect, test } from '@playwright/test'
import { runTime, shareAt } from '../src/reveal/replay.ts'

test('a two second stop stays two seconds when a short stroke takes longer to run', () => {
  const answer = {
    madeUp: true, seat: 1 as const, roundId: 'sample', leaveAt: 2, stamp: null, endLevel: 0,
    path: [0, 27, 27, 54].map(x => ({ x, y: 0 })), strokeMs: [0, 1000, 3000, 4000],
  }
  const middle = answer.leaveAt + runTime(answer) / 2
  const at = (offset: number) => shareAt(answer, null, middle + offset)
  expect(at(-1.1)).toBeLessThan(0.5)
  expect(at(-1)).toBeCloseTo(0.5)
  expect(at(1)).toBeCloseTo(0.5)
  expect(at(1.1)).toBeGreaterThan(0.5)

  // Reaching the spot pins the beginning of this wait to the arrival time.
  const afterArrival = (seconds: number) => shareAt(answer, middle, middle + seconds)
  expect(afterArrival(0)).toBeCloseTo(0.5)
  expect(afterArrival(2)).toBeCloseTo(0.5)
  expect(afterArrival(2.1)).toBeGreaterThan(0.5)
})
