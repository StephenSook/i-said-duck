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
  it('order of answers changes nothing', () => {
    expect(readArrows([away(2), into(1)], spot, [], 10)).toEqual(readArrows([into(1), away(2)], spot, [], 10))
  })
})

describe('isUsable', () => {
  const draft = (path: Point[], leaveAt = 0) => ({ path, leaveAt, stamp: null, endLevel: 0 })
  it('empty_is_refused', () => expect(isUsable(draft([]), limits)).toBe('empty'))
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
