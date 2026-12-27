// The point of an arrow is where the player stops. If it is drawn further on, a stop just outside the ring looks like a stop inside it.
import type { Point } from '@duck/contracts'
import { renderToStaticMarkup } from 'react-dom/server' // eslint-disable-line no-restricted-imports -- this is React's own writer, not our room code
import { describe, expect, it } from 'vitest'
import { madeUp } from '../content.ts'
import { Arrow } from './MapView.tsx'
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
  return { tip, past: Math.max(...past), haloBehind: head.includes('paint-order="stroke"') }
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
