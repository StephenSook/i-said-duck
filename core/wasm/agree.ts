// Puts the same drawings through the Rust reader and the TypeScript one, and says every place where they differ.
// This compares two programs. It says nothing about whether either one agrees with people.
import { readFileSync } from 'node:fs'
import type { Answer, Draft, Goal, Limits, Point, Reading, Seat } from '@duck/contracts'
import constants from '@duck/contracts/constants.json' with { type: 'json' }
import { isUsable, random, reachRadius, readArrows } from '@duck/reader'
import { check_draft, initSync, reach_ring, read_arrows } from './pkg/duck_wasm.js'

initSync({ module: readFileSync(new URL('./pkg/duck_wasm_bg.wasm', import.meta.url)) })

export type Asked = { answers: Answer[]; spot: Point[]; goals: Goal[]; deadline: number; spotLevel: number }
export const rust = {
  read: (asked: Asked) => JSON.parse(read_arrows(JSON.stringify(asked))) as Reading,
  check: (draft: Draft, limits: Limits) => check_draft(JSON.stringify(draft), JSON.stringify(limits)),
  ring: (start: Point, leaveAt: number, limits: Limits) => JSON.parse(reach_ring(JSON.stringify(start), leaveAt, JSON.stringify(limits))) as Point[],
}
export const plain = (a: Asked) => readArrows(a.answers, a.spot, a.goals, a.deadline, { spotLevel: a.spotLevel })

const near = (a: number, b: number) => Math.abs(a - b) <= constants.tolerance
/** Every verdict must be the same. Only the seconds may differ, by the tolerance both sides read from constants.json. */
export function readingFaults(ours: Reading, theirs: Reading): string[] {
  const verdicts = (r: Reading) => ({ ...r, uncoveredFor: 0, arrivals: r.arrivals.map((a) => ({ ...a, at: a.at === null ? null : 0 })) })
  const [a, b] = [verdicts(ours), verdicts(theirs)] as Record<string, unknown>[]
  const faults = [...new Set([...Object.keys(a!), ...Object.keys(b!)])].filter((key) => JSON.stringify(a![key]) !== JSON.stringify(b![key]))
    .map((key) => `${key}: Rust ${JSON.stringify(a![key])}, TypeScript ${JSON.stringify(b![key])}`)
  if (!near(ours.uncoveredFor, theirs.uncoveredFor)) faults.push(`uncoveredFor: Rust ${ours.uncoveredFor}, TypeScript ${theirs.uncoveredFor}`)
  theirs.arrivals.forEach(({ at }, i) => {
    const mine = ours.arrivals[i]?.at
    if (at !== null && typeof mine === 'number' && !near(mine, at)) faults.push(`arrival ${i}: Rust ${mine}, TypeScript ${at}`)
  })
  return faults
}
export function draftFaults(draft: Draft, limits: Limits): string[] {
  const [ours, theirs] = [rust.check(draft, limits), isUsable(draft, limits)]
  return ours === theirs ? [] : [`check_draft: Rust ${ours}, TypeScript ${theirs}`]
}
export function ringFaults(start: Point, leaveAt: number, limits: Limits): string[] {
  const radius = reachRadius(leaveAt, limits)
  const ring = rust.ring(start, leaveAt, limits)
  const off = ring.some((p, i) => {
    const angle = (2 * Math.PI * i) / constants.ringPoints
    return !near(p.x, start.x + radius * Math.cos(angle)) || !near(p.y, start.y + radius * Math.sin(angle))
  })
  return ring.length !== constants.ringPoints || off ? [`reach_ring: not ${constants.ringPoints} points ${radius} m from the start`] : []
}

const SPOTS: [number, number][][] = [
  [[20, 0], [26, 0], [26, 6], [20, 6]],
  [[20, 0], [32, 0], [32, 4], [25, 4], [25, 12], [20, 12]], // an L
  [[24, 2], [27, 9], [21, 13], [16, 8]],
  [[18, 3], [30, 3], [24, 6], [30, 11], [18, 11]], // a notch
]
const GOALS: Goal[] = (['clear-with-ability', 'go-around', 'ignore'] as const)
  .flatMap((how) => (['one', 'any'] as const).map((who) => ({ who, how, grade: 'best' as const })))
export const LIMITS: Limits = { topSpeed: constants.topSpeed, roundEndsAt: 30 }

/** Rounds of one to five made-up arrows, the same ones for the same seed. Half sit on a half-metre grid, so many touch an edge exactly. */
export function* rounds(seed: number, arrows: number): Generator<Asked> {
  const next = random(seed)
  const pick = <T,>(list: readonly T[]) => list[Math.floor(next() * list.length)]!
  for (let made = 0, size = 1; made < arrows; made += size, size = (size % 5) + 1) {
    const grid = next() < 0.5
    const n = (low: number, high: number) => { const v = low + next() * (high - low); return grid ? Math.round(v * 2) / 2 : v }
    const spot = pick(SPOTS).map(([x, y]) => ({ x, y }))
    const spotLevel = next() < 0.2 ? 1 : 0
    const home = { x: n(0, 45), y: n(-10, 25) }
    const answers = Array.from({ length: Math.min(size, arrows - made) }, (_, i): Answer => {
      const hold = next() < 0.08
      const start = next() < 0.4 ? { x: home.x + n(-2, 2), y: home.y + n(-2, 2) } : { x: n(0, 45), y: n(-10, 25) }
      const path = [start]
      if (!hold) {
        const points = next() < 0.05 ? 0 : next() < 0.1 ? 60 : Math.ceil(next() * 8)
        for (let k = 0; k < points; k++) path.push(points === 60 ? { x: path[k]!.x + n(-1, 1.5), y: path[k]!.y + n(-1, 1) } : { x: n(0, 45), y: n(-10, 25) })
        // Most plans end at or near the spot.
        if (points && next() < 0.7) path.push({ x: n(16, 33), y: n(-1, 14) })
      }
      const stamp = next() < 0.4 ? { ability: 'Drone', at: grid ? pick([0, 0.5, 1]) : next() } : null
      return { seat: (i + 1) as Seat, roundId: 'made-up', path, leaveAt: hold ? 0 : n(0, 6), stamp, endLevel: next() < 0.85 ? spotLevel : 1 - spotLevel, ...(hold && { hold: true as const }) }
    })
    yield { answers: next() < 0.2 ? answers.reverse() : answers, spot, goals: GOALS, deadline: n(2, 14), spotLevel }
  }
}
