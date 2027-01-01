// Where each player is at any second of the replay.
import constants from '@duck/contracts/constants.json' with { type: 'json' }
import type { Answer, Draft, Shown } from '@duck/contracts'
import { pathLength } from '@duck/reader'

// All three clients add 1e-9 seconds before rounding half up to a hundredth.
export const hundredths = (seconds: number) => Math.round((seconds + 1e-9) * 100) / 100

export const runTime = (a: Pick<Answer, 'path'>) => pathLength(a.path) / constants.runSpeed
export const stopsAt = (a: Pick<Answer, 'path' | 'leaveAt'>) => a.leaveAt + runTime(a)

/** The last second of the replay: the round is over, the spot has had its time, and everybody has stopped. */
export const clockEnd = (shown: Pick<Shown, 'entryAt' | 'roundEndsAt' | 'answers'>) =>
  Math.max(shown.roundEndsAt, shown.entryAt + constants.openWindow, ...shown.answers.map(stopsAt))

/** How far along the path the finger was at each point, 0 to 1. */
export function shares(a: Draft): number[] {
  const all = pathLength(a.path)
  let gone = 0
  return a.path.map((p, i) => {
    const last = a.path[i - 1]
    if (last) gone += Math.hypot(p.x - last.x, p.y - last.y)
    return all ? gone / all : 0
  })
}
/** Reads the line through (xs, ys) at x. Both lists only go up. */
function lookUp(xs: number[], ys: number[], x: number): number {
  const i = xs.findIndex((v) => v >= x)
  if (i <= 0) return ys[i === 0 ? 0 : ys.length - 1]!
  const [a, b] = [xs[i - 1]!, xs[i]!]
  return ys[i - 1]! + (ys[i]! - ys[i - 1]!) * (b > a ? (x - a) / (b - a) : 1)
}

const spotShare = (a: Draft, reached: number | null, time: number) =>
  reached === null ? 1 : Math.max(0, Math.min(1, (reached - a.leaveAt) / time))

// One clock on each side of the spot. Dots ask for distance at a time,
// tracks ask for the time of each point (including both ends of a wait).
function clock(at: number[], ms: number[], time: number, from: number, to: number) {
  const [start, end] = [lookUp(at, ms, from), lookUp(at, ms, to)]
  if (end <= start) return { share: (u: number) => u, seconds: (i: number) => at[i]! * time }
  // Scale only the moving parts. If the waits alone exceed the time to
  // the next fixed arrival, keep the original proportions instead.
  const duration = (to - from) * time * 1000
  let waited = 0
  const waits = at.map((part, i) => {
    if (part === at[i - 1] && part >= from && part < to) waited += ms[i]! - ms[i - 1]!
    return waited
  })
  if (waited > 0 && waited < duration && waited < end - start) {
    const scale = (duration - waited) / (end - start - waited)
    const stamps = ms.map((stamp, i) => (stamp - start - waits[i]!) * scale + waits[i]!)
    return {
      share: (u: number) => lookUp(stamps, at, (u - from) * time * 1000),
      seconds: (i: number) => from * time + stamps[i]! / 1000,
    }
  }
  return {
    share: (u: number) => lookUp(ms, at, start + ((u - from) / (to - from)) * (end - start)),
    seconds: (i: number) => from * time + (ms[i]! - start) / (end - start) * duration / 1000,
  }
}

/** The share walked at second t, keeping the reading's leave, arrival and stop times. */
export function shareAt(a: Draft, reached: number | null, t: number): number {
  const time = runTime(a)
  const u = time > 0 ? (t - a.leaveAt) / time : 0
  if (u <= 0) return 0
  if (u >= 1) return 1
  if (a.strokeMs?.length !== a.path.length) return u
  const spot = spotShare(a, reached, time)
  const [from, to] = u < spot ? [0, spot] : [spot, 1]
  const share = clock(shares(a), a.strokeMs, time, from, to).share(u)
  return Math.max(from, Math.min(to, share))
}

export function pointSeconds(a: Draft, reached: number | null) {
  const time = runTime(a)
  const at = shares(a)
  const ms = a.strokeMs
  if (!time || ms?.length !== at.length) return at.map(part => a.leaveAt + part * time)
  const spot = spotShare(a, reached, time)
  const before = clock(at, ms, time, 0, spot)
  const after = clock(at, ms, time, spot, 1)
  return at.map((part, i) => a.leaveAt + (part >= 1 ? time : (part < spot ? before : after).seconds(i)))
}
