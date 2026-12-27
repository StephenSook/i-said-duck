import assert from 'node:assert/strict'

const tokens = (s: string) => s.toLowerCase().match(/[\p{L}\p{N}]+(?:['.-][\p{L}\p{N}]+)*/gu) ?? []
export function reading(before: string, now: string) {
  const old = new Map<string, number>()
  for (const w of tokens(before)) old.set(w, (old.get(w) ?? 0) + 1)
  let added = 0
  for (const w of tokens(now)) {
    if (old.get(w)) old.set(w, old.get(w)! - 1)
    else added++
  }
  return Math.max(1.5, added / 3)
}

export type Point = { x: number; y: number }
export function curve(a: Point, b: Point, duration = 1100, bend = 0.1) {
  const n = Math.ceil(duration * 60 / 1000)
  return Array.from({ length: n + 1 }, (_, i) => {
    const u = i / n
    const t = u * u * (3 - 2 * u)
    const bow = bend * 4 * t * (1 - t)
    const dx = b.x - a.x, dy = b.y - a.y
    return { x: a.x + t * dx - bow * dy, y: a.y + t * dy + bow * dx, ms: u * duration }
  })
}

export function stroke(start: Point & { scale: number }, seat: number, again: boolean) {
  const moves = again ? [[1, 13], [35, 1], [11, 5], [2, 12], [13, -5]] as const
    : [[14, 1], [14, -2], [12, 7], [5, -7], [-9, -3]] as const
  const [dx, dy] = moves[seat - 1]!
  const { x, y, scale } = start
  return curve(start, { x: x + dx * scale, y: y + dy * scale }, 1200, seat === 2 ? -0.045 : 0.1)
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
    assert(Number.isFinite(at) && Number.isFinite(next) && next >= at, 'Bad frame timestamp')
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
