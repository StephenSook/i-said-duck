import type { Answer } from '@duck/contracts'
import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { clockEnd, runTime, shareAt, stopsAt } from './replay.ts'

const answer = (more: Partial<Answer> = {}): Answer => ({ seat: 1, roundId: 'r', path: [{ x: 0, y: 0 }, { x: 27, y: 0 }, { x: 54, y: 0 }], leaveAt: 2, stamp: null, endLevel: 0, ...more })

describe('clockEnd', () => {
  const round = { entryAt: 8, roundEndsAt: 19 }
  it('runs to the end of the round', () => expect(clockEnd({ ...round, answers: [answer()] })).toBe(19))
  it('keeps the whole time the spot can stay open', () => expect(clockEnd({ entryAt: 8, roundEndsAt: 17, answers: [] })).toBe(18))
  it('waits for somebody who leaves late, so the last arrow is drawn to its end', () => {
    const late = answer({ leaveAt: 13 })
    const end = clockEnd({ ...round, answers: [answer(), late] })
    expect(end).toBeCloseTo(23)
    expect(shareAt(late, null, end)).toBe(1)
  })
})

describe('shareAt', () => {
  it('walks at one speed when nothing is known about the finger', () => {
    const a = answer()
    expect(stopsAt(a)).toBeCloseTo(12)
    expect([0, 2, 7, 12, 40].map((t) => shareAt(a, null, t))).toEqual([0, 0, 0.5, 1, 1])
  })
  it('a pause of the finger shows in the replay', () => {
    // One second to the middle, eight seconds of waiting there, one second to the end.
    const a = answer({ path: [{ x: 0, y: 0 }, { x: 27, y: 0 }, { x: 27, y: 0 }, { x: 54, y: 0 }], strokeMs: [0, 1000, 9000, 10000] })
    expect(shareAt(a, null, 4)).toBeCloseTo(0.5)
    expect(shareAt(a, null, 10)).toBeCloseTo(0.5)
    expect(shareAt(a, null, 11.5)).toBeGreaterThan(0.6)
  })
  it('a path made with one tap walks evenly, it does not jump', () => {
    expect(shareAt(answer({ path: [{ x: 0, y: 0 }, { x: 54, y: 0 }], strokeMs: [0, 0] }), null, 7)).toBeCloseTo(0.5)
  })
  it('somebody who stays put never moves', () => expect(shareAt(answer({ path: [{ x: 3, y: 3 }], leaveAt: 0, hold: true }), 0, 5)).toBe(0))
  it('for any drawing: never backwards, and leaving, reaching the spot and stopping keep the seconds of the reading', () => {
    return fc.assert(fc.property(
      fc.array(fc.tuple(fc.integer({ min: 0, max: 70 }), fc.integer({ min: 0, max: 50 }), fc.integer({ min: 0, max: 4000 })), { minLength: 2, maxLength: 20 }),
      fc.integer({ min: 0, max: 12 }), fc.double({ min: 0.05, max: 0.95, noNaN: true }),
      (points, leaveAt, part) => {
        let ms = 0
        const a = answer({ path: points.map(([x, y]) => ({ x, y })), strokeMs: points.map(([, , gap], i) => (ms += i ? gap : 0)), leaveAt })
        fc.pre(runTime(a) > 1)
        const reached = leaveAt + part * runTime(a)
        expect(shareAt(a, reached, leaveAt)).toBe(0)
        expect(shareAt(a, reached, reached)).toBeCloseTo(part, 5)
        expect(shareAt(a, reached, stopsAt(a) + 0.001)).toBe(1)
        let last = 0
        for (let t = leaveAt; t < stopsAt(a); t += 0.25) {
          const now = shareAt(a, reached, t)
          expect(now).toBeGreaterThanOrEqual(last - 1e-9)
          last = now
        }
      },
    ))
  })
})
