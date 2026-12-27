import { expect, test } from 'vitest'
import { clear, squares } from './cluster.ts'

const cells = Array.from({ length: 60 }, (_, i) => ({ x: (i * 37) % 117, y: (i * 23) % 88, level: 0, count: 1 + (i % 4) }))
const sum = (list: { count: number }[]) => list.reduce((s, c) => s + c.count, 0)
const world = { w: 120, h: 90 }

test('merged squares keep the total, on a big and on a small map', () => {
  for (const scale of [2.6, 5.6, 9]) expect(sum(squares(cells, { scale, world, merge: 'sum' }))).toBe(sum(cells))
})

test('no two squares cover each other, none covers the ring, all stay on the map', () => {
  for (const scale of [2.6, 5.6, 9]) {
    const ring = { x: 60, y: 45, r: 6 }
    // Uses right beside the ring and on its very middle, where a square would cover it.
    const beside = [[60, 45], [67, 45], [60, 38], [55, 50]].map(([x, y]) => ({ x: x!, y: y!, level: 0, count: 2 }))
    const out = squares([...cells, ...beside], { scale, world, merge: 'sum', ring })
    expect(sum(out)).toBe(sum(cells) + 8)
    expect(out.length).toBeGreaterThan(5)
    out.forEach((a, i) => {
      expect(Math.hypot(a.x - ring.x, a.y - ring.y)).toBeGreaterThanOrEqual(ring.r + Math.min(a.w, a.h) / 2 - 0.01)
      expect(a.x - a.w / 2).toBeGreaterThanOrEqual(-0.01)
      expect(a.y + a.h / 2).toBeLessThanOrEqual(90.01)
      out.slice(i + 1).forEach((b) => expect(Math.abs(a.x - b.x) >= (a.w + b.w) / 2 - 0.01 || Math.abs(a.y - b.y) >= (a.h + b.h) / 2 - 0.01).toBe(true))
    })
  }
})

test('for weapons a merged square keeps the biggest count, because one round can stand in two', () => {
  const near = [{ x: 10, y: 10, level: 0, count: 7 }, { x: 11, y: 10, level: 0, count: 5 }]
  expect(squares(near, { scale: 5, world, merge: 'max' }).map((s) => s.count)).toEqual([7])
  expect(squares(near, { scale: 5, world, merge: 'sum' }).map((s) => s.count)).toEqual([12])
})

test('names that would touch something are left out, nearest first', () => {
  const names = [{ name: 'Far', at: { x: 100, y: 80 } }, { name: 'Near', at: { x: 30, y: 30 } }, { name: 'Touching near', at: { x: 32, y: 31 } }]
  expect(clear(names, { scale: 5, world, from: { x: 28, y: 28 }, boxes: [] }).map((n) => n.name)).toEqual(['Near', 'Far'])
  expect(clear(names, { scale: 5, world, from: { x: 28, y: 28 }, boxes: [{ x: 30, y: 30, w: 8, h: 8 }] }).map((n) => n.name)).not.toContain('Near')
})
