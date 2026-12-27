import assert from 'node:assert/strict'
import places from '../../../content/made-up/places.json' with { type: 'json' }

const tokens = (s: string) => s.toLowerCase().match(/[\p{L}\p{N}]+(?:['.-][\p{L}\p{N}]+)*/gu) ?? []
// Nobody reads a whole page in a film. After five seconds the headline is read, and the voice carries the rest.
export function reading(before: string, now: string) {
  const old = new Map<string, number>()
  for (const w of tokens(before)) old.set(w, (old.get(w) ?? 0) + 1)
  let added = 0
  for (const w of tokens(now)) {
    if (old.get(w)) old.set(w, old.get(w)! - 1)
    else added++
  }
  return Math.min(5, Math.max(1.5, added / 3))
}

export type Point = { x: number; y: number }
// The coach's first words send two players to the same spot. The new words name seat 2, and only seat 2 goes.
const GOES = [['Long gate', 'The corner', 'Middle gap', 'The corner', 'Back yard'],
  ['Long gate', 'The corner', 'Middle gap', 'Top stairs', 'Back yard']] as const

/** One seat's line on the screen, sixty points a second: slow, fast, slow, along the route the site itself knows. */
export function stroke(start: Point & { scale: number }, seat: number, again: boolean) {
  const place = places[again ? 'pond-2' : 'pond-1'].find(p => p.name === GOES[again ? 1 : 0][seat - 1])!
  const route = place.routeFrom[String(seat) as '1']
  const [home] = route
  const line = route.map(p => ({ x: start.x + (p.x - home!.x) * start.scale, y: start.y + (p.y - home!.y) * start.scale }))
  const legs = line.slice(1).map((b, i) => Math.hypot(b.x - line[i]!.x, b.y - line[i]!.y))
  const length = legs.reduce((sum, leg) => sum + leg, 0)
  const duration = 1600
  const n = duration * 60 / 1000
  const out: (Point & { ms: number })[] = []
  let [leg, before] = [0, 0]
  for (let i = 0; i <= n; i++) {
    const u = i / n
    const far = u * u * (3 - 2 * u) * length
    // Go through each corner of the route. A shortcut across one can cut into a wall.
    while (leg < legs.length - 1 && far > before + legs[leg]!) {
      before += legs[leg++]!
      out.push({ ...line[leg]!, ms: (u - 0.5 / n) * duration })
    }
    const [a, b, t] = [line[leg]!, line[leg + 1]!, Math.min(1, (far - before) / legs[leg]!)]
    out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, ms: u * duration })
  }
  return out
}

export function checkText(text: string) {
  assert(!/undefined|NaN/.test(text), 'Bad text on the page: ' + text.match(/.{0,25}(?:undefined|NaN).{0,25}/)?.[0])
}

export const fps = 60
// Round absolute times up once. Rounding each gap separately makes the voice drift.
export function copies(frames: number[], end: number) {
  const tick = (ms: number) => Math.ceil((ms - frames[0]!) * fps / 1000)
  return frames.map((at, i) => tick(frames[i + 1] ?? end) - tick(at))
}

export type Cue = { name: string; at: number; words: string; started?: number }
type Take = {
  build: string; route: string; madeUp: boolean; frames: number[]; end: number
  steps: Cue[]; expected: string[]; motion: number[][]; faults: string[]
}
export function timeFile(take: Take) {
  const { frames, end, motion, faults, steps, expected, build, route, madeUp } = take
  assert(!faults.length, faults.join('\n'))
  assert(build.trim(), 'Missing build id')
  assert(expected.length && frames.length, 'Empty take')
  assert.deepEqual(steps.map(s => s.name), expected, 'Unfinished take')
  const last = steps.at(-1)!
  assert(frames.at(-1)! >= (last.started ?? last.at), 'Recording ended before the last step')
  const first = frames[0]!
  assert(end - first >= 1000, 'Under one second')
  let longestGapMs = 0, longestMovingGapMs = 0
  for (const [i, at] of frames.entries()) {
    const next = frames[i + 1] ?? end
    assert(Number.isFinite(at) && Number.isFinite(next) && next >= at, `Bad frame timestamp ${i} of ${frames.length}: ${next - at} ms`)
    if (i + 1 < frames.length) longestGapMs = Math.max(longestGapMs, next - at)
    // Chromium can send nothing for a still page. Count only the moving part of a gap.
    if (next - at > longestMovingGapMs) for (const [from, to] of motion)
      longestMovingGapMs = Math.max(longestMovingGapMs, Math.min(next, to!) - Math.max(at, from!))
  }
  assert(longestMovingGapMs <= 250, `Frame gap of ${longestMovingGapMs} ms during motion`)
  const frameCount = copies(frames, end).reduce((n, count) => n + count, 0)
  const seconds = (at: number) => (at - first) / 1000
  return {
    build, route, madeUp, fps, frameCount, duration: frameCount / fps,
    capturedFrames: frames.length, longestGapMs, longestMovingGapMs,
    frameSeconds: frames.map(seconds),
    steps: steps.map(({ name, at, words, started = at }, i) => {
      assert(started >= (steps[i - 1]?.at ?? first) && at >= started && at <= end, 'Bad time for ' + name)
      checkText(words)
      return { name, startSeconds: seconds(started), seconds: seconds(at), words }
    }),
  }
}

type Size = { width: number; height: number }
type Stream = Size & { duration: string; avg_frame_rate: string; nb_read_frames: string }
export function verifyMovie(stream: Stream, size: Size, frames: number) {
  assert(stream.width === size.width && stream.height === size.height, 'Wrong movie size')
  assert(stream.avg_frame_rate === fps + '/1', 'Wrong frame rate')
  assert(Number(stream.duration) >= 1 && Math.abs(Number(stream.duration) - frames / fps) < 0.001, 'Wrong duration')
  assert.equal(Number(stream.nb_read_frames), frames, 'Incomplete movie')
}
