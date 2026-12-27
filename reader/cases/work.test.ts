import { expect, it } from 'vitest'
import { readArrows } from '../ts/read.ts'
import type { Point } from '@duck/contracts'

const spot = [{ x: 0, y: -3 }, { x: 6, y: -3 }, { x: 6, y: 3 }, { x: 0, y: 3 }]

// Only a full shaken prefix measures the long horizontal first step with a nonzero rise.
function sums(path: Point[], deadline: number) {
  const drawing = { madeUp: true, path, seat: 1, roundId: 'practice', leaveAt: 0, endLevel: 0, stamp: null } as const
  const dx = path[1]!.x - path[0]!.x
  const hypot = Math.hypot
  let count = 0
  Math.hypot = (x, y) => {
    if (Math.abs(x - dx) < 1 && y !== 0 && Math.abs(y) < 1) count++
    return hypot(x, y)
  }
  try {
    readArrows([drawing], spot, [], deadline)
    return count
  } finally {
    Math.hypot = hypot
  }
}

it('rarely adds a normal drawing again, but does add a close one', () => {
  expect(sums([{ x: 80, y: -6 }, { x: -2, y: -6 }, { x: -2, y: 0 }, { x: 1.5, y: 0 }], 89 / 5.4 - 0.01)).toBeGreaterThan(0)
  const path = [{ x: -40, y: 0 }, ...Array.from({ length: 99 }, (_, i) => ({ x: -30 + i / 3, y: 0 }))]
  expect(sums(path, 10)).toBeLessThan(5)
})
