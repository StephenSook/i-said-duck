import { expect, test } from 'vitest'
import { apart, clear, squares } from './cluster.ts'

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
  expect(squares(near, { scale: 5, world, merge: 'max' })).toMatchObject([{ count: 7, more: true }])
  expect(squares(near.slice(0, 1), { scale: 5, world, merge: 'max' })).toMatchObject([{ count: 7, more: false }])
  expect(squares(near, { scale: 5, world, merge: 'sum' })).toMatchObject([{ more: false }])
  expect(squares(near, { scale: 5, world, merge: 'sum' }).map((s) => s.count)).toEqual([12])
})

test('names that would touch something are left out, nearest first', () => {
  const names = [{ name: 'Far', at: { x: 100, y: 80 } }, { name: 'Near', at: { x: 30, y: 30 } }, { name: 'Touching near', at: { x: 32, y: 31 } }]
  expect(clear(names, { scale: 5, world, from: { x: 28, y: 28 }, boxes: [] }).map((n) => n.name)).toEqual(['Near', 'Far'])
  expect(clear(names, { scale: 5, world, from: { x: 28, y: 28 }, boxes: [{ x: 30, y: 30, w: 8, h: 8 }] }).map((n) => n.name)).not.toContain('Near')
})

test('no square covers the word under the ring', () => {
  const word = { x: 60, y: 54, w: 24, h: 6 }
  const under = [[60, 54], [50, 53], [70, 55], [60, 57]].map(([x, y]) => ({ x: x!, y: y!, level: 0, count: 1 }))
  for (const scale of [2.6, 5.6, 9]) {
    const out = squares([...cells, ...under], { scale, world, merge: 'sum', ring: { x: 60, y: 45, r: 5 }, avoid: [word] })
    expect(sum(out)).toBe(sum(cells) + 4)
    for (const s of out) expect(Math.abs(s.x - word.x) >= (s.w + word.w) / 2 - 0.01 || Math.abs(s.y - word.y) >= (s.h + word.h) / 2 - 0.01).toBe(true)
  }
})

test('two letters on the same place both stay readable', () => {
  const ring = { x: 30, y: 25, r: 6 }
  const out = apart([{ x: 44, y: 27 }, { x: 44, y: 27 }, { x: 45, y: 28 }, { x: 31, y: 25 }], { size: 11, world, ring, avoid: [] })
  out.forEach((a, i) => {
    expect(Math.hypot(a.x - ring.x, a.y - ring.y)).toBeGreaterThanOrEqual(ring.r + 5.5 - 0.01)
    out.slice(i + 1).forEach((b) => expect(Math.abs(a.x - b.x) >= 11 - 0.01 || Math.abs(a.y - b.y) >= 11 - 0.01).toBe(true))
  })
  expect(out[0]).toMatchObject({ x: 44, y: 27 })
})

test('the name a card points at steps aside for the footprints and stays on the map', () => {
  const feet = { x: 62, y: 56, w: 9, h: 9 }
  const names = [{ name: 'Laundry line', at: { x: 62, y: 55 } }, { name: 'Bins', at: { x: 110, y: 55 } }]
  const all = { scale: 4.5, world: { w: 128, h: 96 }, from: feet, boxes: [feet] }
  expect(clear(names, all).map(n => n.name)).toEqual(['Bins'])
  const moved = clear(names, { ...all, aside: true })
  expect(moved.map(n => n.name)).toEqual(['Laundry line', 'Bins'])
  expect(moved[0]!.y).toBeGreaterThan(feet.y + feet.h / 2)
  expect(moved[1]).toMatchObject({ x: 110, y: 55 })
  const low = { ...feet, y: 91 }
  expect(clear([{ name: 'Low gate', at: low }], { ...all, from: low, boxes: [low], aside: true })[0]!.y).toBeLessThan(low.y)
})
