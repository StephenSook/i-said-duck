// Test oracle frozen before the speed change. Nothing ships this copy.
// The plain reference reader. The Rust one must agree with it.
// It says who reaches the spot, when, and how long the spot stays open once the entry comes.
import constants from '@duck/contracts/constants.json' with { type: 'json' }
import type { Answer, Draft, Goal, Limits, Point, Reading, Seat } from '@duck/contracts'

const C = constants

export type ReadOptions = { spotLevel?: number }
export type Usable = 'ok' | 'empty' | 'too-short' | 'scribble' | 'too-far'

const gap = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.y - a.y)
export const pathLength = (path: Point[]) => path.reduce((sum, p, i) => (i ? sum + gap(path[i - 1]!, p) : 0), 0)

function edgeDistance(p: Point, polygon: Point[]): number {
  let best = Infinity
  polygon.forEach((a, i) => {
    const b = polygon[(i + 1) % polygon.length]!
    const dx = b.x - a.x
    const dy = b.y - a.y
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)))
    best = Math.min(best, Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy))
  })
  return best
}

/** `grow` widens the spot in metres, or narrows it when negative. A point on the edge is inside. */
export function inSpot(p: Point, polygon: Point[], grow = 0): boolean {
  let inside = false
  polygon.forEach((a, i) => {
    const b = polygon[(i + 1) % polygon.length]!
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside
  })
  const edge = edgeDistance(p, polygon)
  if (edge < 1e-9) return grow >= 0
  return inside ? edge >= -grow : edge <= grow
}

/** The point a share of the way along the path, 0 to 1. */
export function pointAlong(path: Point[], share: number): Point {
  let left = Math.max(0, Math.min(1, share)) * pathLength(path)
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1]!
    const b = path[i]!
    const step = gap(a, b)
    if (left <= step && step > 0) return { x: a.x + ((b.x - a.x) * left) / step, y: a.y + ((b.y - a.y) * left) / step }
    left -= step
  }
  return path[path.length - 1] ?? { x: 0, y: 0 }
}

const boxAround = (polygon: Point[], room: number) => {
  const xs = polygon.map((p) => p.x)
  const ys = polygon.map((p) => p.y)
  return { left: Math.min(...xs) - room, right: Math.max(...xs) + room, top: Math.min(...ys) - room, bottom: Math.max(...ys) + room }
}

/** Metres walked before first standing in the spot, or null. The first contact can be a single vertex. */
export function metresToSpot(path: Point[], spot: Point[], grow = 0): number | null {
  if (!path[0]) return null
  if (inSpot(path[0], spot, grow)) return 0
  const box = boxAround(spot, Math.max(0, grow) + 1e-6)
  let walked = 0
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1]!
    const b = path[i]!
    const step = gap(a, b)
    // Most of a path is nowhere near the spot. If this whole step is outside the box around it, no point on it can be inside.
    if (Math.max(a.x, b.x) < box.left || Math.min(a.x, b.x) > box.right || Math.max(a.y, b.y) < box.top || Math.min(a.y, b.y) > box.bottom) {
      walked += step
      continue
    }
    if (!step) continue
    const dx = b.x - a.x
    const dy = b.y - a.y
    let first = Infinity
    // Offset boundaries consist of parallel lines and circular arcs around vertices.
    // Check candidates against the whole polygon to discard extensions and hidden arcs.
    const consider = (t: number) => {
      if (t < -1e-12 || t > 1 + 1e-12 || t >= first) return
      t = Math.max(0, Math.min(1, t))
      if (inSpot({ x: a.x + dx * t, y: a.y + dy * t }, spot, grow + (grow ? 1e-9 : 0))) first = t
    }
    for (let k = 0; k < spot.length; k++) {
      const c = spot[k]!
      const d = spot[(k + 1) % spot.length]!
      const ex = d.x - c.x
      const ey = d.y - c.y
      const x = c.x - a.x
      const y = c.y - a.y
      const det = dx * ey - dy * ex
      const cross = x * ey - y * ex
      const mid = (x * dx + y * dy) / (step * step)
      if (!grow) {
        if (det) consider(cross / det)
        // Includes collinear overlap and a touch at either end of an edge.
        if (Math.abs(x * dy - y * dx) <= 1e-9 * step) consider(mid)
      } else {
        const offset = grow * Math.hypot(ex, ey)
        if (det) {
          consider((cross - offset) / det)
          consider((cross + offset) / det)
        }
        const radius2 = grow * grow - ((x * dy - y * dx) / step) ** 2
        if (radius2 >= -1e-12) {
          const half = Math.sqrt(Math.max(0, radius2)) / step
          consider(mid - half)
          consider(mid + half)
        }
      }
    }
    consider(1)
    if (first < Infinity) return walked + first * step
    walked += step
  }
  return null
}

type Arrival = Reading['arrivals'][number]

function arrivalOf(a: Answer, spot: Point[], deadline: number, spotLevel: number, grow = 0): Arrival {
  const metres = a.endLevel === spotLevel ? metresToSpot(a.path, spot, grow) : null
  return { seat: a.seat, at: metres === null ? null : a.leaveAt + metres / C.runSpeed, cleared: usedAtSpot(a, spot, spotLevel) <= deadline }
}

/** The second an ability was used within reach of the spot, or Infinity. */
function usedAtSpot(a: Answer, spot: Point[], spotLevel: number, grow = 0): number {
  if (!a.stamp || a.endLevel !== spotLevel) return Infinity
  const share = Math.max(0, Math.min(1, a.stamp.at))
  if (!inSpot(pointAlong(a.path, share), spot, C.abilityReach + grow)) return Infinity
  return a.leaveAt + (share * pathLength(a.path)) / C.runSpeed
}

const inTime = (arrivals: Arrival[], deadline: number) => arrivals.filter((a) => a.at !== null && a.at <= deadline + 1e-9)
const ownerOf = (n: number): Reading['owner'] => (n === 0 ? 'nobody' : n === 1 ? 'one' : 'many')

/** xoshiro128**, seeded by splitmix32. Rust uses the same one, so both shake arrows the same way. */
export function random(seed: number): () => number {
  let s = seed | 0
  const next = () => {
    s = (s + 0x9e3779b9) | 0
    let z = s
    z = Math.imul(z ^ (z >>> 16), 0x21f0aaad)
    z = Math.imul(z ^ (z >>> 15), 0x735a2d97)
    return (z ^ (z >>> 15)) >>> 0
  }
  let [a, b, c, d] = [next(), next(), next(), next()] as [number, number, number, number]
  const turn = (x: number, k: number) => (x << k) | (x >>> (32 - k))
  return () => {
    const out = Math.imul(turn(Math.imul(b, 5), 7), 9) >>> 0
    const t = b << 9
    c ^= a
    d ^= b
    b ^= c
    a ^= d
    c ^= t
    d = turn(d, 11)
    return out / 4294967296
  }
}

/** Move the far end by up to half a finger. The start stays on the player's dot. */
function shaken(a: Answer, next: () => number): Answer {
  const angle = next() * 2 * Math.PI
  const far = (Math.sqrt(next()) * C.fingerWidth) / 2
  const length = pathLength(a.path) || 1
  let distance = 0
  return { ...a, path: a.path.map((p, i) => {
    if (i) distance += gap(a.path[i - 1]!, p)
    const shift = far * distance / length
    return { x: p.x + Math.cos(angle) * shift, y: p.y + Math.sin(angle) * shift }
  }) }
}

/** Which of the answers she marked did this plan meet? No arrows at all meets none. Staying put on purpose is an answer. */
function meets(answers: Answer[], spot: Point[], goals: Goal[], deadline: number, spotLevel: number, grow = 0): boolean[] {
  const answered = answers.some((a) => a.hold || pathLength(a.path) >= C.minPath - 1e-9)
  const used = answers.map((a) => usedAtSpot(a, spot, spotLevel, grow))
  const spent = used.some((at) => at < Infinity)
  const cleared = used.filter((at) => at <= deadline).length
  const walkedIn = answers.some((a) => arrivalOf(a, spot, deadline, spotLevel, grow).at !== null)
  return goals.map((g) => {
    if (g.how === 'ignore') return answered && !spent
    if (g.how === 'go-around') return answered && !walkedIn && !spent
    return g.who === 'one' ? cleared === 1 : cleared > 0
  })
}

/** False when a spot 1 metre bigger or smaller, or a finger's width of shake, would change what the page says. */
function isSure(answers: Answer[], spot: Point[], goals: Goal[], deadline: number, spotLevel: number): boolean {
  const owner = (list: Answer[], grow = 0) =>
    ownerOf(inTime(list.map((a) => arrivalOf(a, spot, deadline, spotLevel, grow)), deadline).length)
  const said = (grow: number) => [owner(answers, grow), ...meets(answers, spot, goals, deadline, spotLevel, grow)].join()
  const plain = owner(answers)
  if (said(C.spotSlack) !== said(0) || said(-C.spotSlack) !== said(0)) return false
  const next = random(C.seed)
  let changed = 0
  for (let i = 0; i < C.shakes; i++) if (owner(answers.map((a) => shaken(a, next))) !== plain) changed++
  return changed / C.shakes <= C.unsureAbove
}

/**
 * Where this path is ten metres before its end. The way in matters: the same place from the other side is another plan.
 * A walk shorter than that has no way in, because its side is only where the player stood.
 */
const WAY_IN = 10
const wayIn = (path: Point[]): Point | null => {
  const length = pathLength(path)
  return length > WAY_IN ? pointAlong(path, (length - WAY_IN) / length) : null
}
const sameWayIn = (a: Point | null, b: Point | null) => !a || !b || gap(a, b) <= C.samePlan.metres * 2

/** Same plan: the same way in to the same place, at about the same time, with the same choice about the ability at the spot. */
function groupPlans(answers: Answer[], spot: Point[], spotLevel: number): Seat[][] {
  const plans = answers.map((a) => ({
    seat: a.seat, level: a.endLevel, end: a.path[a.path.length - 1], from: wayIn(a.path), hold: !!a.hold,
    done: a.leaveAt + pathLength(a.path) / C.runSpeed, used: usedAtSpot(a, spot, spotLevel) < Infinity,
  }))
  const groups: (typeof plans)[] = []
  for (const p of plans) {
    const home = groups.find((g) => g.every((o) => o.hold === p.hold && o.used === p.used && (p.hold || (
      o.end && p.end && o.level === p.level && gap(o.end, p.end) <= C.samePlan.metres
      && sameWayIn(o.from, p.from) && Math.abs(o.done - p.done) <= C.samePlan.seconds))))
    if (home) home.push(p)
    else groups.push([p])
  }
  return groups.map((g) => g.map((p) => p.seat)).sort((a, b) => b.length - a.length || a[0]! - b[0]!)
}

/** Timing alone, without the thousand confidence trials. */
export function timing(answers: Answer[], spot: Point[], deadline: number, spotLevel = 0) {
  const arrivals = answers.map((a) => arrivalOf(a, spot, deadline, spotLevel))
  const cleared = arrivals.filter((a) => a.cleared).length

  // Open time starts when the entry comes and ends when somebody stands there or has already cleared it.
  const stays = answers.filter((a) => a.path.length > 0 && a.endLevel === spotLevel && inSpot(a.path[a.path.length - 1]!, spot))
  const stood = arrivals.filter((a) => a.at !== null && stays.some((s) => s.seat === a.seat)).map((a) => a.at!)
  const passing = arrivals.filter((a) => a.at !== null && a.at > deadline).map((a) => a.at!)
  const covered = cleared > 0 ? deadline : Math.min(...stood, ...passing, deadline + C.openWindow)
  return { arrivals, uncoveredFor: Math.max(0, covered - deadline) }
}

export function readArrows(given: Answer[], spot: Point[], goals: Goal[], deadline: number, options: ReadOptions = {}): Reading {
  const spotLevel = options.spotLevel ?? 0
  const answers = [...given].sort((a, b) => a.seat - b.seat)
  const { arrivals, uncoveredFor } = timing(answers, spot, deadline, spotLevel)
  const seats = inTime(arrivals, deadline).map((a) => a.seat)
  const usedAbility = answers.filter((a) => usedAtSpot(a, spot, spotLevel) < Infinity).map((a) => a.seat)
  return {
    owner: ownerOf(seats.length), seats, usedAbility, arrivals,
    groups: groupPlans(answers, spot, spotLevel),
    uncoveredFor,
    goalsMet: meets(answers, spot, goals, deadline, spotLevel),
    sure: isSure(answers, spot, goals, deadline, spotLevel),
  }
}

function isScribble(path: Point[], length: number): boolean {
  const xs = path.map((p) => p.x)
  const ys = path.map((p) => p.y)
  const size = Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys))
  let turned = 0
  for (let i = 2; i < path.length; i++) {
    const [a, b, c] = [path[i - 2]!, path[i - 1]!, path[i]!]
    const u = { x: b.x - a.x, y: b.y - a.y }
    const v = { x: c.x - b.x, y: c.y - b.y }
    turned += Math.abs(Math.atan2(u.x * v.y - u.y * v.x, u.x * v.x + u.y * v.y))
  }
  return turned > C.scribble.turns * 2 * Math.PI && length > C.scribble.ratio * size
}

const between = (n: number, low: number, high: number) => Number.isFinite(n) && n >= low && n <= high

/** 'empty' also covers anything that is not a real drawing: bad numbers, impossible times, or a flood of points. */
export function isUsable(d: Draft, limits: Limits): Usable {
  if (!between(d.path.length, 1, C.maxPoints) || !between(d.leaveAt, 0, limits.roundEndsAt)) return 'empty'
  if (d.stamp && !between(d.stamp.at, 0, 1)) return 'empty'
  if (d.path.some((p) => !between(p.x, -C.maxCoordinate, C.maxCoordinate) || !between(p.y, -C.maxCoordinate, C.maxCoordinate))) return 'empty'
  if (d.hold) return d.path.length === 1 && d.leaveAt === 0 ? 'ok' : 'empty'
  const length = pathLength(d.path)
  if (length < C.minPath - 1e-9) return 'too-short'
  if (isScribble(d.path, length)) return 'scribble'
  return length > reachRadius(d.leaveAt, limits) ? 'too-far' : 'ok'
}

/** How far a player could get if they left at this second. */
export const reachRadius = (leaveAt: number, limits: Limits) => limits.topSpeed * Math.max(0, limits.roundEndsAt - Math.max(0, leaveAt))
