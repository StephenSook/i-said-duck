import type { Answer, Point, Shown } from '@duck/contracts'
import constants from '@duck/contracts/constants.json'
import { pointAlong, readArrows, timing } from '@duck/reader'
import * as fc from 'fast-check'
import { createElement } from 'react'
import { renderToStaticMarkup as render } from 'react-dom/server' // eslint-disable-line no-restricted-imports -- inspect the table without a browser
import { expect, it, vi } from 'vitest'
import { sample } from '../content.ts'
import { SEATS } from '../local/room.ts'
import { between } from '../map/path.ts'
import { runTime, shareAt, stopsAt } from '../reveal/replay.ts'
import { coverageAt, position, timeline } from './model.ts'
import { practice } from './practice.ts'
import { buildScene } from './scene.ts'
import { TableView } from './TableView.tsx'

const paint = vi.fn()
vi.mock('./paper.ts', () => ({ paper: () => ({ paint, begin: vi.fn(), dispose: vi.fn() }) }))
// Server rendering does not run the effect that detects a missing WebGL context.
let flat = false
vi.mock('react', async original => {
  const react = await original<typeof import('react')>()
  return { ...react, useState: (initial: unknown) => react.useState(initial === false ? flat : initial) }
})
const canvas = { clientWidth: 390, clientHeight: 440 } as HTMLCanvasElement
const data = new FormData()
for (const n of SEATS) data.set('place' + n, 'Stay here')
const held = practice(data, sample)
function table(shown: Shown, at: number, fallback = false) {
  flat = fallback
  return render(createElement(TableView, { shown, at, world: sample.world, still: true, onAt: vi.fn() }))
}

it('says nobody answered before, during and after entry without an open time or red wall', () => {
  const shown: Shown = { ...held, answers: [], seats: SEATS.map(seat => ({ seat, state: 'no-answer' })),
    reading: readArrows([], held.notes.spot, [], held.entryAt) }
  const scene = buildScene(canvas, sample.world, shown)
  const { end, open } = timeline(shown)
  expect(open).toBeNull()
  paint.mockClear()
  for (let t = 0; t <= end; t++) {
    for (const fallback of [false, true]) {
      const html = table(shown, t, fallback)
      expect(html).toContain('Nobody answered.')
      expect(html).not.toMatch(/Time open|spot stays open|spot is covered|<tfoot>|data-spot="open"|data-dot=/)
      if (fallback) expect(html).toContain('data-spot="shut"')
    }
    expect(coverageAt(shown, t)).toBe('Nobody answered.')
    expect(scene.draw(0, t)!.paths).toEqual([])
  }
  expect(paint).toHaveBeenCalled()
  expect(paint.mock.calls.map(c => c[1])).not.toContain('#c2321a')
})

it('keeps the open time even when all five stay put and there are no paths to draw', () => {
  expect(held.scene.madeUp).toBe(true)
  const shown = { ...held, answers: held.answers.map(a => ({ ...a, path: [] })) }
  expect(timeline(shown).tracks).toHaveLength(0)
  const html = table(shown, shown.entryAt)
  expect(html.match(/Stays put/g)).toHaveLength(5)
  expect(html).toContain('Time open')
  expect(html).not.toContain('Nobody answered.')
  expect(table(shown, shown.entryAt, true)).toContain('data-spot="open"')
  paint.mockClear()
  buildScene(canvas, sample.world, shown).draw(0, shown.entryAt)
  expect(paint.mock.calls.map(c => c[1])).toContain('#c2321a')
})

const walk = (path: Point[], strokeMs?: number[], leaveAt = 2): Answer =>
  ({ seat: 2, roundId: held.id, stamp: null, endLevel: 0, path, strokeMs, leaveAt })
const spot = [{ x: 36, y: 0 }, { x: 39, y: 0 }, { x: 39, y: 8 }, { x: 36, y: 8 }]
function round(a: Answer) {
  return { ...held, answers: [a], notes: { ...held.notes, spot },
    reading: { ...held.reading, ...timing([a], spot, held.entryAt) } }
}

it('draws a vertical line exactly from the start to the end of a long pause', () => {
  const a = walk([0, 27, 27, 54].map(x => ({ x, y: 12 })), [0, 500, 8500, 9000])
  const shown = round(a)
  const track = timeline(shown).tracks[0]!
  expect(track.moving.map(p => [p.x, p.second])).toEqual([[0, 2], [27, 3], [27, 11], [54, 12]])
  const scene = buildScene(canvas, sample.world, shown)
  for (const second of [3, 4, 10, 11]) {
    expect(scene.draw(0, second)!.paths[0]!.moment).toEqual({ x: 27, y: 12, second })
  }
})

it('uses the recorded crossing for the dot, saved position and track even between points', () => {
  const a = walk([0, 18, 45, 54].map(x => ({ x, y: 4 })), [0, 200, 3000, 3100])
  const shown = round(a)
  const reached = shown.reading.arrivals[0]!.at!
  expect(reached).toBeGreaterThan(a.leaveAt)
  const scene = buildScene(canvas, sample.world, shown)
  for (const second of [a.leaveAt, 4, reached, 10, stopsAt(a)]) {
    const expected = pointAlong(a.path, shareAt(a, reached, second))
    expect(scene.draw(0, second)!.paths[0]!.moment.x).toBeCloseTo(expected.x, 8)
    const dot = table(shown, second, true).match(/data-dot="2".*?<text x="([^"]+)"/)
    expect(Number(dot?.[1])).toBeCloseTo(expected.x, 8)
  }
  expect(timeline(shown).tracks[0]!.moving.find(p => p.second === reached)?.x).toBeCloseTo(36, 8)
})

it('keeps the arrival on the track when several points share its second', () => {
  for (const ms of [[0, 1000, 1000, 1000], [0, 1000, 1000, 2000], [0, 0, 1000, 1000]]) {
    const a = walk([0, 18, 50, 54].map(x => ({ x, y: 4 })), ms, 0)
    const shown = round(a)
    const reached = shown.reading.arrivals[0]!.at!
    const { moving } = timeline(shown).tracks[0]!
    const dot = position(a, reached, reached)
    expect(moving.some(p => Math.abs(p.second - reached) < 1e-9 && Math.abs(p.x - dot.x) < 1e-9)).toBe(true)
    expect(moving.map(p => p.x)).toEqual(moving.map(p => p.x).toSorted((x, y) => x - y))
    expect(moving.map(p => p.second)).toEqual(moving.map(p => p.second).toSorted((x, y) => x - y))
  }
})

it('keeps constant speed for missing, mismatched or identical times', () => {
  for (const ms of [undefined, [0, 150], [0, 0, 0]]) {
    const a = walk([0, 9, 54].map(x => ({ x, y: 12 })), ms)
    expect(position(a, 7, null).x).toBeCloseTo(27)
    expect(timeline(round(a)).tracks[0]!.moving[1]!.second).toBeCloseTo(2 + 9 / constants.runSpeed)
  }
})

it(`needs at most ${constants.maxPoints + 1} moving points even on the longest drawing`, () => {
  const path = Array.from({ length: constants.maxPoints }, (_, i) => ({ x: 54 * i / (constants.maxPoints - 1), y: 4 }))
  const a = walk(path, path.map((_, i) => i * i))
  const { moving } = timeline(round(a)).tracks[0]!
  expect(moving.length).toBeGreaterThanOrEqual(path.length)
  expect(moving.length).toBeLessThanOrEqual(constants.maxPoints + 1)
})

it('puts the dot and the line through the same share as playback throughout generated walks', () => {
  const step = fc.record({ x: fc.integer({ min: 0, max: 60 }), y: fc.integer({ min: 0, max: 12 }),
    ms: fc.integer({ min: 0, max: 3000 }), pause: fc.boolean() })
  return fc.assert(fc.property(fc.array(step, { minLength: 2, maxLength: 20 }), fc.integer({ min: 0, max: 8 }), (steps, leave) => {
    const path = [{ x: 0, y: 4 }]
    const times = [0]
    for (const { x, y, ms, pause } of steps) {
      path.push(pause ? path.at(-1)! : { x, y })
      times.push(times.at(-1)! + ms)
    }
    const a = walk(path, times, leave)
    fc.pre(runTime(a) > 0)
    const shown = round(a)
    const reached = shown.reading.arrivals[0]!.at
    const { moving } = timeline(shown).tracks[0]!
    expect(moving.length).toBeLessThanOrEqual(path.length + 1)
    expect(moving[0]!.second).toBe(leave)
    expect(moving.at(-1)!.second).toBeCloseTo(stopsAt(a), 9)
    if (reached !== null) {
      const dot = position(a, reached, reached)
      expect(moving.some(p => Math.abs(p.second - reached) < 1e-7 && Math.hypot(p.x - dot.x, p.y - dot.y) < 1e-6)).toBe(true)
    }
    for (let i = 0; i <= 40; i++) {
      const t = leave + runTime(a) * i / 40
      const want = pointAlong(path, shareAt(a, reached, t))
      const dot = position(a, t, reached)
      const j = moving.findIndex(p => p.second >= t)
      const left = moving[j - 1]!
      const right = moving[j]!
      const line = j <= 0 ? (j === 0 ? moving[0]! : moving.at(-1)!) : between(left, right, (t - left.second) / (right.second - left.second))
      // Points that share this second are one jump. The dot may be at any of them.
      const jump = moving.filter(p => Math.abs(p.second - t) < 1e-9)
      const gap = (p: Point) => Math.hypot(p.x - want.x, p.y - want.y)
      expect(gap(dot)).toBeLessThan(1e-7)
      expect(Math.min(...(jump.length > 1 ? jump : [line]).map(gap))).toBeLessThan(1e-7)
    }
  }), { seed: constants.seed })
})
