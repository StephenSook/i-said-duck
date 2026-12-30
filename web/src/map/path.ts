import constants from '@duck/contracts/constants.json'
import type { Point } from '@duck/contracts'
import { pathLength } from '@duck/reader'
import { far } from './world.ts'

/** Points, and how far along the path each one is, 0 to 1. A dot on the curve is always as far along as a dot on the path. */
export type Drawn = { points: Point[]; shares: number[] }

export const between = (a: Point, b: Point, t: number): Point => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t })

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
