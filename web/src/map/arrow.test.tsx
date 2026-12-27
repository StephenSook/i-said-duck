// The point of an arrow is where the player stops. If it is drawn further on, a stop just outside the ring looks like a stop inside it.
import type { Point } from '@duck/contracts'
import constants from '@duck/contracts/constants.json'
import * as fc from 'fast-check'
import { renderToStaticMarkup } from 'react-dom/server' // eslint-disable-line no-restricted-imports -- this is React's own writer, not our room code
import { describe, expect, it } from 'vitest'
import { madeUp } from '../content.ts'
import { Arrow, MapView, Dot } from './MapView.tsx'
import { asDrawn, curveOf, pointOn, type Drawn } from './curve.ts'

const far = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)
const pairs = (d: string): Point[] => [...d.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map((m) => ({ x: Number(m[1]), y: Number(m[2]) }))

/** What is on the map: the tip of the head, and how far the round end of each line reaches along the way the head points. */
function look(path: Point[], kind: { mine?: boolean; guess?: boolean }, drawn: number, curve?: Drawn) {
  const svg = renderToStaticMarkup(<Arrow path={path} {...(curve ? { curve } : {})} seat={1} label={false} drawn={drawn} {...kind} />)
  const parts = [...svg.matchAll(/<path [^>]*>/g)].map((m) => m[0])
  const head = parts.find((p) => p.includes('transform='))!
  const [, x, y, turn] = head.match(/translate\((\S+) (\S+)\) rotate\(([^)]+)\)/)!.map(Number) as [number, number, number, number]
  const a = (turn * Math.PI) / 180
  const front = Math.max(...pairs(head.match(/ d="([^"]+)"/)![1]!).map((p) => p.x))
  const tip = { x: x + Math.cos(a) * front, y: y + Math.sin(a) * front }
  const past = parts.filter((p) => p !== head).map((p) => {
    const end = pairs(p.match(/ d="([^"]+)"/)![1]!).at(-1)!
    const reach = p.includes('stroke-linecap="round"') ? Number(p.match(/stroke-width="([\d.]+)"/)![1]) / 2 : 0
    return (end.x - tip.x) * Math.cos(a) + (end.y - tip.y) * Math.sin(a) + reach
  })
  return { tip, past: Math.max(...past), haloBehind: head.includes('paint-order="stroke"'), turn, line: parts.filter((p) => p !== head).flatMap((p) => pairs(p.match(/ d="([^"]+)"/)![1]!)) }
}

const KINDS = [['yours', { mine: true }], ['another', {}], ['a guess', { guess: true }]] as const
describe.each(KINDS)('the arrow: %s', (_, kind) => {
  const straight = [{ x: 10, y: 10 }, { x: 40, y: 32 }]
  it('has its tip on the last point of a straight path', () => expect(far(look(straight, kind, 1).tip, straight[1]!)).toBeLessThan(0.05))
  it.each([0.02, 0.1, 0.33, 0.5, 0.9, 0.999])('has its tip on the point it has reached, at %f of the way', (drawn) => {
    expect(far(look(straight, kind, drawn).tip, pointOn(asDrawn(straight), drawn))).toBeLessThan(0.05)
  })
  it('shows no line past the tip, and no paper edge over it', () => {
    const { past, haloBehind } = look(straight, kind, 1)
    expect(past).toBeLessThan(0)
    expect(haloBehind).toBe(true)
  })
  // A finger often slides back a little as it lifts. That is not a turn, so the head keeps the way they came and no line shows past it.
  it.each([0.4, 1, 1.4])('a slip of %f back at the very end does not turn the head round', (slip) => {
    const { tip, past, turn, line } = look([{ x: 7, y: 21 }, { x: 20, y: 21 }, { x: 20 - slip, y: 21 }], kind, 1)
    expect(far(tip, { x: 20 - slip, y: 21 })).toBeLessThan(0.05)
    expect(Math.abs(turn)).toBeLessThan(1)
    expect(past).toBeLessThan(0)
    expect(Math.max(...line.map((p) => p.x))).toBeLessThan(20 - slip)
  })
  it.each([1.8, 3, 5])('a real turn back of %f does turn the head round', (back) => {
    const { tip, turn, line } = look([{ x: 7, y: 21 }, { x: 20, y: 21 }, { x: 20 - back, y: 21 }], kind, 1)
    expect(far(tip, { x: 20 - back, y: 21 })).toBeLessThan(0.05)
    expect(Math.abs(turn)).toBeCloseTo(180, 0)
    expect(Math.max(...line.map((p) => p.x))).toBeCloseTo(20, 1)
  })
  it('and the same for every stored route, as a path and as a curve', () => {
    let seen = 0
    for (const { scene, spot } of madeUp.scenes) for (const place of madeUp.places[scene.id]!) for (const path of Object.values(place.routeFrom) as Point[][]) if (path.length > 1) {
      seen++
      for (const curve of [asDrawn(path), curveOf(path, madeUp.world, spot)]) {
        const { tip, past } = look(path, kind, 1, curve)
        expect(far(tip, path.at(-1)!)).toBeLessThan(0.05)
        expect(past).toBeLessThan(0)
      }
    }
    expect(seen).toBeGreaterThan(50)
  })
})

// The pad draws the path itself and the reveal draws a curve of it. Both must point the same way, and a slip is decided on the path.
describe('one path, one way for the head', () => {
  const { world, scenes } = madeUp
  const spot = scenes[0]!.spot
  const same = (path: Point[], kind: { mine?: boolean }) => {
    const [raw, curve] = [look(path, kind, 1), look(path, kind, 1, curveOf(path, world, spot))]
    expect(Math.cos(((raw.turn - curve.turn) * Math.PI) / 180)).toBeGreaterThan(0.999)
    expect(far(raw.tip, curve.tip)).toBeLessThan(0.001)
    return curve
  }
  it.each([1, 1.4, 1.45, 1.49])('a slip of %f back stays a slip on the curve', (slip) => {
    for (const kind of [{ mine: true }, {}]) {
      const { turn, line } = same([{ x: 7, y: 21 }, { x: 20, y: 21 }, { x: 20 - slip, y: 21 }], kind)
      expect(Math.abs(turn)).toBeLessThan(1)
      expect(Math.max(...line.map((p) => p.x))).toBeLessThan(20 - slip)
    }
  })
  it('for any last turn, short or long', () => fc.assert(fc.property(fc.double({ min: 0.7, max: 6, noNaN: true }), fc.double({ min: -3.14, max: 3.14, noNaN: true }), fc.boolean(), (long, way, mine) => {
    same([{ x: 7, y: 21 }, { x: 14, y: 20 }, { x: 20, y: 21 }, { x: 20 + Math.cos(way) * long, y: 21 + Math.sin(way) * long }], { mine })
  }), { numRuns: 200, seed: constants.seed }))
})

// A small move is an answer too. Its head must never lie under the name on the player's own dot, and nothing may move to show it.
describe('a short move', () => {
  const { world, scenes } = madeUp
  const scene = scenes[0]!.scene
  const ways = Array.from({ length: 8 }, (_, k) => (k * Math.PI) / 4)
  const moves = scene.players.filter((p) => p.seat).flatMap((p) => ways.flatMap((way) => [1, 2.5, 4, 6, 9].map((long) => ({ seat: p.seat!, from: { x: p.x, y: p.y }, to: { x: p.x + Math.cos(way) * long, y: p.y + Math.sin(way) * long } }))))
    .filter(({ to }) => to.x > 1 && to.y > 1)
  const drawn = ({ seat, from, to, via = [] }: (typeof moves)[number] & { via?: Point[] }) => {
    const svg = renderToStaticMarkup(<MapView world={world} scene={scene} me={seat} label="" showNames={false} under={[from, ...via, to]}><Arrow path={[from, ...via, to]} seat={seat} mine label={false} /></MapView>)
    const mark = svg.match(/<g data-dot="You".*?<\/g>/)![0]
    const quiet = mark.includes('data-quiet')
    const over = mark.match(/data-over="".*? transform="translate\((\S+) (\S+)\)/)
    const [, x, y] = (over ?? svg.match(/data-head="".*? transform="translate\((\S+) (\S+)\)/)!).map(Number) as [number, number, number]
    const dot = quiet ? mark.match(/<circle cx="([^"]+)" cy="([^"]+)"/)!.slice(1).map(Number) : (() => { const [a, b, c, d] = mark.match(/<rect x="([^"]+)" y="([^"]+)" width="([^"]+)" height="([^"]+)"/)!.slice(1).map(Number) as [number, number, number, number]; return [a + c / 2, b + d / 2] })()
    const text = mark.match(/<text x="([^"]+)" y="([^"]+)"[^>]*font-size="([^"]+)"[^>]*>([^<]*)</)!
    return { tip: { x, y }, at: { x: dot[0]!, y: dot[1]! }, number: { x: Number(text[1]), y: Number(text[2]) - Number(text[3]) * 0.36 }, size: Number(text[3]), says: text[4], quiet, over: !!over }
  }
  it('never moves the start or the tip', () => {
    expect(moves.length).toBeGreaterThan(150)
    for (const m of moves) {
      const { tip, at } = drawn(m)
      expect(far(tip, m.to)).toBeLessThan(0.05)
      expect(far(at, m.from)).toBeLessThan(0.01)
    }
  })
  it('has its head on top of the dot, and the number stays inside the dot, clear of the tip', () => {
    for (const m of moves) {
      const { quiet, over, says, number, size, tip } = drawn(m)
      expect(over).toBe(quiet)
      expect(says).toBe(quiet ? String(m.seat) : 'You')
      if (far(m.from, m.to) < 3) expect(quiet).toBe(true)
      expect(far(number, m.from)).toBeLessThan(size * 0.36)
      expect(far(number, tip)).toBeGreaterThan(size * 0.6)
    }
  })
  it('after a turn back towards the start, the number and the tick are still apart', () => {
    for (const p of scene.players.filter((q) => q.seat)) for (const way of ways) for (const long of [0.4, 1, 1.6, 2.2]) {
      const on = (far: number) => ({ x: p.x + Math.cos(way) * far, y: p.y + Math.sin(way) * far })
      const { over, number, size, tip } = drawn({ seat: p.seat!, from: { x: p.x, y: p.y }, via: [on(7)], to: on(long) })
      if (!over) continue
      // The tick lies behind its tip, seen the way it points: here that is away from the start.
      const tick = { x: tip.x + Math.cos(way) * size * 0.22, y: tip.y + Math.sin(way) * size * 0.22 }
      expect(far(number, tick), `${p.seat} ${way} ${long}`).toBeGreaterThan(size * 0.5)
      expect(far(number, p)).toBeLessThan(size * 0.36)
    }
  })
  it('a longer arrow has the whole name and a full head', () => {
    expect(drawn({ seat: 2, from: { x: 7, y: 21 }, to: { x: 25, y: 21 } })).toMatchObject({ quiet: false, over: false, says: 'You' })
  })
})

it('a seat that gave no answer is only an edge, never filled like an answer', () => {
  const dot = (empty: boolean) => renderToStaticMarkup(<Dot at={{ x: 10, y: 10 }} name="2" seat={2} empty={empty} />)
  expect(dot(false)).toMatch(/<rect[^>]*fill="#0067b8"/)
  expect(dot(true)).toMatch(/<rect[^>]*fill="#fff"[^>]*stroke="#0067b8"[^>]*stroke-dasharray/)
  expect(dot(true)).toMatch(/<text[^>]*fill="#0067b8"/)
})
