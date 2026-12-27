// The line on the screen is a drawing of the path somebody drew. The path itself is what gets read, and it never changes.
// A curve is kept only when it is honest: same start, same end, never through a wall, never more than a finger's width away,
// and in the spot at exactly the same moments as the path. If no curve can do that, the path is drawn as it is.
import constants from '@duck/contracts/constants.json'
import type { Point } from '@duck/contracts'
import { inSpot, pathLength } from '@duck/reader'
import { touchesWall, inWorld, type World } from './route.ts'

/** Points, and how far along the path each one is, 0 to 1. A dot on the curve is always as far along as a dot on the path. */
export type Drawn = { points: Point[]; shares: number[] }

const STEPS = 96
/** Half the width of an arrow on the map. A curve keeps this far from walls and from a spot that the path does not enter. */
const LINE = 0.5
/** The share of the path by which a bend may cross the edge of the spot at another moment than the path. `inStep` then takes even that away. */
const SLACK = 0.02
/** Two shares this close are the same moment. */
const SAME = 1e-7

const between = (a: Point, b: Point, t: number): Point => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t })
const far = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)

export function asDrawn(path: Point[]): Drawn {
  const all = pathLength(path)
  let gone = 0
  return { points: path, shares: path.map((p, i) => { if (i) gone += far(path[i - 1]!, p); return i === path.length - 1 ? 1 : all ? gone / all : 0 }) }
}

/** Where a dot is after this share of the path. */
export function pointOn({ points, shares }: Drawn, share: number): Point {
  if (share >= 1) return points.at(-1)!
  const i = shares.findIndex((s) => s >= share)
  if (i <= 0) return points[0]!
  const [from, to] = [shares[i - 1]!, shares[i]!]
  return between(points[i - 1]!, points[i]!, to > from ? (share - from) / (to - from) : 1)
}
/** The line so far. */
export const upTo = (d: Drawn, share: number): Point[] => share >= 1 ? d.points : [...d.points.filter((_, i) => d.shares[i]! < share), pointOn(d, share)]

/** The same line without its last bit, measured along it. A line shorter than that keeps only its start. */
export function cutBack(points: Point[], long: number): Point[] {
  let left = long
  for (let i = points.length - 1; i > 0; i--) {
    const step = far(points[i]!, points[i - 1]!)
    if (step > left) return [...points.slice(0, i), between(points[i]!, points[i - 1]!, left / step)]
    left -= step
  }
  return points.slice(0, 1)
}

/**
 * The end of a path, for an arrowhead this long: where it stops, and the point behind it that the head points away from.
 * What a finger does in its last finger's width is a slip, not a turn. `straight` is the share of the path where that last bit begins,
 * and `run` is how far the end leads away from the tip, at most as long as the head.
 * Only ever ask this of the path itself, never of a curve: then every drawing of one path has the same answer.
 */
export function endOf(points: Point[], long: number): { from: Point; tip: Point; straight: number; run: number } {
  const tip = points.at(-1)!
  const out = points.findLastIndex((p) => far(p, tip) > constants.fingerWidth)
  if (out < 0) return { from: points.find((p) => far(p, tip) > 0.01) ?? tip, tip, straight: 0, run: 0 }
  let [low, high] = [0, 1]
  for (let n = 0; n < 30; n++) { const t = (low + high) / 2; if (far(between(points[out]!, points[out + 1]!, t), tip) > constants.fingerWidth) low = t; else high = t }
  const enter = between(points[out]!, points[out + 1]!, low)
  let [from, run] = [enter, constants.fingerWidth]
  for (let i = out; i >= 0 && run < long; i--) {
    const step = far(points[i]!, from)
    if ((points[i]!.x - from.x) * (from.x - tip.x) + (points[i]!.y - from.y) * (from.y - tip.y) < 0) break
    const part = step > long - run ? (long - run) / step : 1
    from = between(from, points[i]!, part)
    run += step * part
  }
  return { from, tip, straight: pathLength([...points.slice(0, out + 1), enter]) / pathLength(points), run }
}

/** How far a point is from a line between two points. */
function gapTo(p: Point, a: Point, b: Point): number {
  const long = (b.x - a.x) ** 2 + (b.y - a.y) ** 2
  const t = long ? Math.max(0, Math.min(1, ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / long)) : 0
  return far(p, between(a, b, t))
}
const gapToShape = (p: Point, shape: Point[]) => Math.min(...shape.map((a, i) => gapTo(p, a, shape[(i + 1) % shape.length]!)))
const nearest = (points: Point[], shape: Point[]) => Math.min(...points.map((p) => gapToShape(p, shape)))

/** Only the points that make the shape. The small shakes of a hand go. */
function corners(path: Point[], least: number): number[] {
  const keep = new Set([0, path.length - 1])
  const split = (from: number, to: number) => {
    let [worst, at] = [least, -1]
    for (let i = from + 1; i < to; i++) { const gap = gapTo(path[i]!, path[from]!, path[to]!); if (gap > worst) [worst, at] = [gap, i] }
    if (at > 0) { keep.add(at); split(from, at); split(at, to) }
  }
  split(0, path.length - 1)
  return [...keep].sort((a, b) => a - b)
}

/** A smooth line through these places on the path. `pull` is how far it swings: 1 is a wide bend, 0 is straight lines. `out` takes each corner a little wider, clear of the wall it goes round. */
function bend(raw: Drawn, at: number[], pull: number, out: number): Drawn {
  const on = at.map((s) => pointOn(raw, s))
  const points = on.map((p, i) => {
    const [a, b] = [on[i - 1], on[i + 1]]
    if (!a || !b || !out) return p
    const [back, next] = [far(p, a), far(p, b)]
    const away = { x: (p.x - a.x) / back + (p.x - b.x) / next, y: (p.y - a.y) / back + (p.y - b.y) / next }
    const long = Math.hypot(away.x, away.y)
    return long < 0.05 ? p : { x: p.x + (away.x / long) * out, y: p.y + (away.y / long) * out }
  })
  const turn = points.map((_, i) => {
    const [a, b] = [Math.max(0, i - 1), Math.min(points.length - 1, i + 1)]
    const run = at[b]! - at[a]!
    return { x: (pull * (points[b]!.x - points[a]!.x)) / run, y: (pull * (points[b]!.y - points[a]!.y)) / run }
  })
  let k = 0
  const shares = Array.from({ length: STEPS + 1 }, (_, i) => i / STEPS)
  const line = shares.map((s): Point => {
    while (k < at.length - 2 && s > at[k + 1]!) k++
    const run = at[k + 1]! - at[k]!
    const t = Math.min(1, (s - at[k]!) / run)
    const [h0, h1, h2, h3] = [2 * t ** 3 - 3 * t ** 2 + 1, t ** 3 - 2 * t ** 2 + t, -2 * t ** 3 + 3 * t ** 2, t ** 3 - t ** 2]
    const mix = (axis: 'x' | 'y') => h0 * points[k]![axis] + h1 * run * turn[k]![axis] + h2 * points[k + 1]![axis] + h3 * run * turn[k + 1]![axis]
    return { x: mix('x'), y: mix('y') }
  })
  // The two ends are the very same points, not nearly the same.
  line[0] = raw.points[0]!
  line[STEPS] = raw.points.at(-1)!
  return { points: line, shares }
}

/** The shares at which a line touches the edge of the spot. Worked out, not sampled, so a short cut through a corner counts too. */
function gates({ points, shares }: Drawn, spot: Point[]): number[] {
  const out: number[] = []
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1]!, points[i]!]
    spot.forEach((c, k) => {
      const d = spot[(k + 1) % spot.length]!
      const flat = (b.x - a.x) * (d.y - c.y) - (b.y - a.y) * (d.x - c.x)
      if (!flat) return
      const t = ((c.x - a.x) * (d.y - c.y) - (c.y - a.y) * (d.x - c.x)) / flat
      const u = ((c.x - a.x) * (b.y - a.y) - (c.y - a.y) * (b.x - a.x)) / flat
      if (t >= -1e-9 && t <= 1 + 1e-9 && u >= -1e-9 && u <= 1 + 1e-9) out.push(shares[i - 1]! + (shares[i]! - shares[i - 1]!) * Math.max(0, Math.min(1, t)))
    })
  }
  // A line through a corner of the spot meets two edges at once.
  return out.sort((x, y) => x - y).filter((s, i, all) => i === 0 || s - all[i - 1]! > SAME)
}

/**
 * The same bend, with its moments moved a little, so it crosses the edge of the spot at the very moments the path does.
 * Null when it crosses more often, less often or far from where the path does: then no small move can put it right.
 */
function inStep(curve: Drawn, spot: Point[], theirs: number[]): Drawn | null {
  const mine = gates(curve, spot)
  if (mine.length !== theirs.length || mine.some((s, i) => Math.abs(s - theirs[i]!) > SLACK)) return null
  const [from, to] = [[0, ...mine, 1], [0, ...theirs, 1]]
  const all = [...curve.shares.map((s, i) => ({ s, p: curve.points[i]! })), ...mine.map((s) => ({ s, p: pointOn(curve, s) }))].sort((a, b) => a.s - b.s)
  let k = 0
  const shares = all.map(({ s }) => {
    while (k < from.length - 2 && s > from[k + 1]!) k++
    const run = from[k + 1]! - from[k]!
    return run > 0 ? to[k]! + ((s - from[k]!) / run) * (to[k + 1]! - to[k]!) : to[k]!
  })
  return { points: all.map(({ p }) => p), shares }
}

/** Everything a curve must keep. Used on the page and in the tests, so both ask the same questions. */
export function honest(curve: Drawn, raw: Drawn, world: World, spot: Point[]): boolean {
  const dense = curve.shares.map((s) => pointOn(raw, s))
  if (curve.points.some((p, i) => far(p, dense[i]!) > constants.fingerWidth || !inWorld(p, world))) return false
  if (curve.points.some((p, i) => i > 0 && touchesWall(curve.points[i - 1]!, p, world.walls))) return false
  if (world.walls.some((wall) => nearest(curve.points, wall) < Math.min(LINE, nearest(dense, wall)) - 1e-6)) return false
  const [mine, theirs] = [gates(curve, spot), gates(raw, spot)]
  if (mine.length !== theirs.length || mine.some((s, i) => Math.abs(s - theirs[i]!) > SAME)) return false
  // Between two crossings nothing changes, so one look at the middle of each part covers every moment.
  const parts = [0, ...theirs, 1]
  if (parts.some((s, i) => i > 0 && s - parts[i - 1]! > SAME && inSpot(pointOn(curve, (s + parts[i - 1]!) / 2), spot) !== inSpot(pointOn(raw, (s + parts[i - 1]!) / 2), spot))) return false
  return theirs.length > 0 || inSpot(raw.points[0]!, spot) || nearest(curve.points, spot) >= Math.min(LINE * 2, nearest(dense, spot)) - 1e-6
}

function smooth(path: Point[], world: World, spot: Point[]): Drawn {
  const raw = asDrawn(path)
  const all = pathLength(path)
  if (path.length < 3 || !all) return raw
  const key = corners(path, 0.7).map((i) => raw.shares[i]!)
  if (key.length < 3) return raw
  const theirs = gates(raw, spot)
  // Widest bend first. Extra places beside each corner keep the long parts straight when a wide bend would hit something.
  for (const beside of [Infinity, 9, 6, 4, 2.5, 1.5]) for (const out of [0, 0.6, 1.1]) for (const pull of [1, 0.75, 0.5]) {
    const at = [...key]
    if (beside < Infinity) key.forEach((s, i) => { for (const [on, to] of [[i > 0, -1], [i < key.length - 1, 1]] as const) if (on) {
      const next = s + (to * beside) / all
      if (Math.abs(key[i + to]! - s) > (beside * 1.6) / all) at.push(next)
    } })
    at.sort((a, b) => a - b)
    const places = at.filter((s, i) => i === 0 || s - at[i - 1]! > 1e-6)
    const curve = inStep(bend(raw, places, pull, out), spot, theirs)
    if (curve && honest(curve, raw, world, spot)) return curve
  }
  return raw
}

// A path is drawn many times while it moves, and it never changes, so each one is worked out once.
const done = new WeakMap<Point[], { world: World; spot: Point[]; drawn: Drawn }>()
export function curveOf(path: Point[], world: World, spot: Point[]): Drawn {
  const had = done.get(path)
  if (had && had.world === world && had.spot === spot) return had.drawn
  const drawn = smooth(path, world, spot)
  done.set(path, { world, spot, drawn })
  return drawn
}
