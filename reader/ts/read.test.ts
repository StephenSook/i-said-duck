import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import constants from '@duck/contracts/constants.json' with { type: 'json' }
import type { Answer, Goal, Point, Seat } from '@duck/contracts'
import { isUsable, reachRadius, readArrows } from './read.ts'

const spot: Point[] = [{ x: 20, y: 0 }, { x: 26, y: 0 }, { x: 26, y: 6 }, { x: 20, y: 6 }]
const limits = { topSpeed: 6.75, roundEndsAt: 30 }
const arrow = (seat: Seat, path: Point[], more: Partial<Answer> = {}): Answer =>
  ({ seat, roundId: 'r1', path, leaveAt: 0, stamp: null, endLevel: 0, ...more })
const into = (seat: Seat, more: Partial<Answer> = {}) => arrow(seat, [{ x: 2, y: 3 }, { x: 23, y: 3 }], more)
const away = (seat: Seat) => arrow(seat, [{ x: 2, y: 3 }, { x: 2, y: 25 }])
const clear: Goal = { who: 'one', how: 'clear-with-ability', grade: 'best' }
const ignore: Goal = { who: 'any', how: 'ignore', grade: 'best' }
const around: Goal = { who: 'any', how: 'go-around', grade: 'best' }

describe('readArrows', () => {
  it('one arrow into the spot in time gives one', () => {
    const r = readArrows([into(1), away(2)], spot, [], 10)
    expect(r.owner).toBe('one')
    expect(r.seats).toEqual([1])
    expect(r.arrivals[0]!.at).toBeCloseTo(18 / 5.4, 3)
    expect(r.uncoveredFor).toBe(0)
  })
  it('none gives nobody, two gives many', () => {
    expect(readArrows([away(1)], spot, [], 10).owner).toBe('nobody')
    expect(readArrows([into(1), into(2)], spot, [], 10).owner).toBe('many')
  })
  it('one second late gives nobody, and the spot is open for that second', () => {
    const due = 18 / 5.4
    const r = readArrows([into(1, { leaveAt: 1 })], spot, [], due)
    expect(r.owner).toBe('nobody')
    expect(r.uncoveredFor).toBeCloseTo(1, 3)
    expect(r.arrivals[0]!.at).toBeCloseTo(due + 1, 3)
  })
  it('wrong_level_does_not_reach', () => {
    expect(readArrows([into(1, { endLevel: 0 })], spot, [], 10, { spotLevel: 1 }).owner).toBe('nobody')
    expect(readArrows([into(1, { endLevel: 1 })], spot, [], 10, { spotLevel: 1 }).owner).toBe('one')
  })
  it('walking in with no ability does not meet clear-with-ability', () => {
    expect(readArrows([into(1)], spot, [clear], 10).goalsMet).toEqual([false])
    expect(readArrows([into(1, { stamp: { ability: 'drone', at: 0.9 } })], spot, [clear], 10).goalsMet).toEqual([true])
  })
  it('two abilities do not meet a goal for one person', () => {
    const stamp = { ability: 'drone', at: 0.9 }
    expect(readArrows([into(1, { stamp }), into(2, { stamp })], spot, [clear], 10).goalsMet).toEqual([false])
  })
  it('spending an ability at the spot does not meet ignore', () => {
    expect(readArrows([into(1, { stamp: { ability: 'drone', at: 0.9 } })], spot, [ignore], 10).goalsMet).toEqual([false])
    expect(readArrows([into(1)], spot, [ignore], 10).goalsMet).toEqual([true])
  })
  it('go around means people move and nobody walks through', () => {
    expect(readArrows([away(1)], spot, [around], 10).goalsMet).toEqual([true])
    expect(readArrows([into(1)], spot, [around], 10).goalsMet).toEqual([false])
    expect(readArrows([], spot, [around], 10).goalsMet).toEqual([false])
  })
  it('an ability used after the entry has come does not count as cleared', () => {
    const r = readArrows([into(1, { leaveAt: 9, stamp: { ability: 'drone', at: 1 } })], spot, [clear], 10)
    expect(r.arrivals[0]!.cleared).toBe(false)
  })
  it('metres walked far from the spot still count towards the arrival', () => {
    const detour = [{ x: 2, y: 30 }, { x: 2, y: 20 }, { x: 10, y: 20 }, { x: 10, y: 3 }, { x: 23, y: 3 }]
    const r = readArrows([arrow(1, detour)], spot, [], 30)
    expect(r.arrivals[0]!.at).toBeCloseTo((10 + 8 + 17 + 10) / constants.runSpeed, 3)
  })
  it('one long step across the spot reaches it, though both its ends are outside', () => {
    const r = readArrows([arrow(1, [{ x: 2, y: 3 }, { x: 60, y: 3 }])], spot, [], 30)
    expect(r.arrivals[0]!.at).toBeCloseTo(18 / constants.runSpeed, 3)
  })
  it('groups people who go to the same place at the same time', () => {
    const r = readArrows([into(1), into(2), away(3), into(4, { leaveAt: 9 }), away(5)], spot, [], 10)
    expect(r.groups).toEqual([[1, 2], [3, 5], [4]])
  })
  it('an arrow that stops on the edge is not sure, one in the middle is', () => {
    expect(readArrows([into(1)], spot, [], 10).sure).toBe(true)
    expect(readArrows([arrow(1, [{ x: 2, y: 3 }, { x: 20.1, y: 3 }])], spot, [], 10).sure).toBe(false)
  })
  it('an ability marked before the path starts is timed from the start of the path', () => {
    const r = readArrows([into(1, { leaveAt: 12, stamp: { ability: 'drone', at: -9 } })], spot, [clear], 10)
    expect(r.arrivals[0]!.cleared).toBe(false)
  })
  it('stroke_never_changes_reading, and the same input gives the same answer', () => {
    const plain = readArrows([into(1), away(2)], spot, [clear], 10)
    expect(readArrows([into(1, { strokeMs: [0, 900] }), away(2)], spot, [clear], 10)).toEqual(plain)
  })
  // 20 drawings in four parts, because all of them in one test came close to its time limit on a busy machine.
  it.each([1, 2, 3, 4])('pauses while drawing never change the reading, for any drawing, part %i', () => {
    const drawing = fc.record({
      xs: fc.array(fc.tuple(fc.integer({ min: 0, max: 60 }), fc.integer({ min: 0, max: 40 })), { minLength: 2, maxLength: 12 }),
      gaps: fc.array(fc.integer({ min: 0, max: 9000 }), { minLength: 12, maxLength: 12 }), leaveAt: fc.integer({ min: 0, max: 20 }),
      visit: fc.nat({ max: 11 }), used: fc.double({ min: 0, max: 1, noNaN: true }),
    })
    fc.assert(fc.property(drawing, ({ xs, gaps, leaveAt, visit, used }) => {
      // Every drawing goes through the spot. Without this, almost none did, and a wrong arrival was not seen.
      const path = xs.map(([x, y], i) => (i === visit % xs.length ? { x: 23, y: 3 } : { x, y }))
      let ms = 0
      const strokeMs = path.map((_, i) => (ms += gaps[i]!))
      const read = (more: Partial<Answer>) => readArrows([arrow(1, path, { leaveAt, stamp: { ability: 'drone', at: used }, ...more }), away(2)], spot, [clear], 10)
      expect(read({ strokeMs })).toEqual(read({}))
    }), { numRuns: 5 })
  })
  it('order of answers changes nothing', () => {
    expect(readArrows([away(2), into(1)], spot, [], 10)).toEqual(readArrows([into(1), away(2)], spot, [], 10))
  })
})

describe('too close to call', () => {
  const stop = (x: number, more: Partial<Answer> = {}) => arrow(1, [{ x: 2, y: 3 }, { x, y: 3 }], more)
  const sure = (a: Answer, goals: Goal[] = [], deadline = 10) => readArrows([a], spot, goals, deadline).sure
  it('a spot 1 metre bigger or smaller must give the same answer', () => {
    expect(sure(stop(18.2))).toBe(true) // 1.8 m short
    expect(sure(stop(19.1))).toBe(false) // 0.9 m short, more than a finger can shake it
    expect(sure(stop(20.9))).toBe(false) // 0.9 m inside
    expect(sure(stop(21.9))).toBe(true) // 1.9 m inside
  })
  it('it also covers arriving just in time, because a smaller spot takes longer to reach', () => {
    expect(sure(stop(23), [], 18 / 5.4 + 0.1)).toBe(false)
    expect(sure(stop(23), [], 18 / 5.4 + 0.3)).toBe(true)
  })
  it('it also covers the answer she marked, when an ability was used at the very edge of its reach', () => {
    const short = (at: number) => arrow(1, [{ x: 2, y: 3 }, { x: 12, y: 3 }], { stamp: { ability: 'drone', at } })
    const near = arrow(1, [{ x: 2, y: 3 }, { x: 16.5, y: 3 }], { stamp: { ability: 'drone', at: 1 } }) // 3.5 m from the spot, reach is 3
    expect(readArrows([near], spot, [clear], 10).goalsMet).toEqual([false])
    expect(sure(near, [clear])).toBe(false)
    expect(sure(near)).toBe(true) // with no answer marked, nothing on screen would change
    expect(sure(short(1), [clear])).toBe(true)
  })
})

describe('staying put', () => {
  const hold = (seat: Seat, at: Point = { x: 2, y: 3 }, more: Partial<Answer> = {}) => arrow(seat, [at], { hold: true, ...more })
  it('is a real answer, so ignore and go around can be met by it', () => {
    expect(readArrows([hold(1)], spot, [ignore, around, clear], 10).goalsMet).toEqual([true, true, false])
    expect(readArrows([], spot, [ignore, around, clear], 10).goalsMet).toEqual([false, false, false])
  })
  it('a plain dot is not an answer, so it meets nothing', () => {
    expect(readArrows([arrow(1, [{ x: 2, y: 3 }])], spot, [ignore, around], 10).goalsMet).toEqual([false, false])
  })
  it('an ability spent at the spot, or somebody walking in, still breaks them', () => {
    const near = hold(1, { x: 18, y: 3 }, { stamp: { ability: 'drone', at: 0 } })
    expect(readArrows([near], spot, [ignore, around, clear], 10).goalsMet).toEqual([false, false, true])
    expect(readArrows([hold(1), into(2)], spot, [ignore, around], 10).goalsMet).toEqual([true, false])
  })
  it('standing in the spot already covers it from the first second', () => {
    const r = readArrows([hold(1, { x: 23, y: 3 })], spot, [around], 10)
    expect(r).toMatchObject({ owner: 'one', seats: [1], uncoveredFor: 0, goalsMet: [false] })
    expect(r.arrivals[0]!.at).toBe(0)
  })
  it('everyone who stays has the same plan, and it is not the plan of somebody who walks a little', () => {
    const r = readArrows([hold(1), hold(2, { x: 2, y: 30 }), arrow(3, [{ x: 2, y: 3 }, { x: 4, y: 3 }])], spot, [], 10)
    expect(r.groups).toEqual([[1, 2], [3]])
  })
})

describe('plans', () => {
  // Marked by hand before the code was run: who a person looking at the map would put together.
  const to = (seat: Seat, path: [number, number][], more: Partial<Answer> = {}) => arrow(seat, path.map(([x, y]) => ({ x, y })), more)
  const drone = { stamp: { ability: 'drone', at: 0.95 } }
  it('two people through the same door to the same place are one plan, though they start apart', () => {
    expect(readArrows([to(1, [[2, 10], [14, 3], [23, 3]]), to(2, [[4, 0], [14, 3], [22, 4]])], spot, [], 10).groups).toEqual([[1, 2]])
  })
  it('the same place from the other side is another plan', () => {
    expect(readArrows([to(1, [[3, 3], [23, 3]]), to(2, [[43, 3], [23, 3]])], spot, [], 10).groups).toEqual([[1], [2]])
  })
  it('a few steps to the same place are one plan, from whichever side they are taken', () => {
    expect(readArrows([to(1, [[5, 29], [12, 33]]), to(2, [[15, 25], [12, 33]])], spot, [], 10).groups).toEqual([[1, 2]])
    expect(readArrows([to(1, [[4, 29], [12, 33]]), to(2, [[30, 33], [12, 33]])], spot, [], 10).groups).toEqual([[1, 2]])
  })
  it('the same place much later is another plan', () => {
    expect(readArrows([to(1, [[3, 3], [23, 3]]), to(2, [[3, 5], [23, 4]], { leaveAt: 5 })], spot, [], 10).groups).toEqual([[1], [2]])
  })
  it('the same walk with an ability at the spot is another plan', () => {
    expect(readArrows([to(1, [[3, 3], [23, 3]]), to(2, [[3, 5], [23, 4]], drone)], spot, [], 10).groups).toEqual([[1], [2]])
  })
  it('five people, three plans, biggest group first', () => {
    const list = [to(1, [[2, 3], [23, 3]]), to(2, [[2, 6], [23, 4]]), to(3, [[2, 3], [2, 25]]), to(4, [[4, 3], [4, 25]]), to(5, [[2, 0], [22, 3]])]
    const r = readArrows([...list.slice(0, 4), arrow(5, [{ x: 2, y: 0 }], { hold: true })], spot, [], 10)
    expect(r.groups).toEqual([[1, 2], [3, 4], [5]])
    expect(readArrows(list, spot, [], 10).groups).toEqual([[1, 2, 5], [3, 4]])
  })
})

describe('isUsable', () => {
  const draft = (path: Point[], leaveAt = 0) => ({ path, leaveAt, stamp: null, endLevel: 0 })
  it('empty_is_refused', () => expect(isUsable(draft([]), limits)).toBe('empty'))
  it('staying put is ok only when it says so, from one dot, with no wait', () => {
    const dot = { path: [{ x: 1, y: 1 }], leaveAt: 0, stamp: null, endLevel: 0 }
    expect(isUsable({ ...dot, hold: true }, limits)).toBe('ok')
    expect(isUsable({ ...dot, hold: true, stamp: { ability: 'smoke', at: 0 } }, limits)).toBe('ok')
    expect(isUsable(dot, limits)).toBe('too-short')
    expect(isUsable({ ...dot, hold: true, leaveAt: 3 }, limits)).toBe('empty')
    expect(isUsable({ ...dot, hold: true, path: [{ x: 1, y: 1 }, { x: 9, y: 1 }] }, limits)).toBe('empty')
    expect(isUsable({ ...dot, hold: true, path: [] }, limits)).toBe('empty')
    expect(isUsable({ ...dot, hold: true, path: [{ x: NaN, y: 1 }] }, limits)).toBe('empty')
    expect(isUsable({ ...dot, hold: true, stamp: { ability: 'smoke', at: 2 } }, limits)).toBe('empty')
  })
  it('a dot is too short', () => expect(isUsable(draft([{ x: 1, y: 1 }, { x: 1.2, y: 1 }]), limits)).toBe('too-short'))
  it('a scribble is a scribble', () => {
    const loops = Array.from({ length: 120 }, (_, i) => ({ x: 5 + Math.cos(i / 3), y: 5 + Math.sin(i / 3) }))
    expect(isUsable(draft(loops), limits)).toBe('scribble')
  })
  it('too far means nobody could run it before the round ends', () => {
    const long = [{ x: 0, y: 0 }, { x: 100, y: 0 }]
    expect(isUsable(draft(long), limits)).toBe('ok')
    expect(isUsable(draft(long, 20), limits)).toBe('too-far')
  })
  it('late but possible is ok', () => expect(isUsable(draft([{ x: 0, y: 0 }, { x: 30, y: 0 }], 12), limits)).toBe('ok'))
  it('leaving before the freeze, or after the round, is refused', () => {
    const long = [{ x: 0, y: 0 }, { x: 400, y: 0 }]
    expect(isUsable(draft(long, -100), limits)).toBe('empty')
    expect(isUsable(draft([{ x: 0, y: 0 }, { x: 5, y: 0 }], 31), limits)).toBe('empty')
    expect(reachRadius(-100, limits)).toBeCloseTo(202.5)
  })
  it('an ability off the path is refused', () => {
    for (const at of [-1, 1.5, NaN, Infinity]) {
      expect(isUsable({ ...draft([{ x: 0, y: 0 }, { x: 5, y: 0 }]), stamp: { ability: 'drone', at } }, limits)).toBe('empty')
    }
  })
  it('a flood of points or a point far off any map is refused', () => {
    const flood = Array.from({ length: 5000 }, (_, i) => ({ x: i / 100, y: 0 }))
    expect(isUsable(draft(flood), limits)).toBe('empty')
    expect(isUsable(draft([{ x: 0, y: 0 }, { x: 1e12, y: 0 }]), limits)).toBe('empty')
  })
  it('numbers that are not numbers are refused', () => expect(isUsable(draft([{ x: NaN, y: 0 }, { x: 5, y: 0 }]), limits)).toBe('empty'))
})

it('the reach ring shrinks as you wait', () => {
  expect(reachRadius(0, limits)).toBeCloseTo(202.5)
  expect(reachRadius(30, limits)).toBe(0)
})
