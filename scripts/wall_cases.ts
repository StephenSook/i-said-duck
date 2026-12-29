// Regenerate with node scripts/wall_cases.ts
import { writeFileSync } from 'node:fs'
import type { Point } from '@duck/contracts'
import { beside, HOP, throughWall } from '@duck/contracts/walls'
import { route, type World } from '../web/src/map/route.ts'

const p = (x: number, y: number) => ({ x, y })

function floor(name: string, wall: Point[], place: Point) {
  const world: World = {
    madeUp: true, name, size: { w: 24, h: 24 }, walls: [wall],
    places: [{ name: 'Gate', at: place, level: 0 }],
  }
  const cases: { name: string; path: Point[]; throughWall: boolean }[] = []
  function add(name: string, ...path: Point[]) {
    if (path.length < 2) throw new Error(name)
    cases.push({ name, path, throughWall: throughWall(path, world) })
  }
  const a = wall[0]!, b = wall[1]!
  const middle = p((a.x + b.x) / 2, (a.y + b.y) / 2)
  for (const [kind, dot] of [['corner', a], ['face', middle]] as const) {
    for (const [i, end] of beside(dot, world, HOP).entries()) add(`${kind} exit ${i}`, dot, end)
  }
  add('open', p(1, 2), p(4, 5))
  add('through', p(2, 12), p(22, 12))
  return { world, cases, add }
}

const square = floor('Square', [p(10, 10), p(10, 14), p(14, 14), p(14, 10)], p(18, 12))
square.add('alongside', p(9.99, 9), p(9.99, 15))
square.add('cut the corner', p(9.99, 12), p(12, 9.99))
square.add('hop then walk', p(10, 12), p(9.95, 12), p(6, 13))
square.add('too far', p(10, 12), p(9.9, 12))
square.add('inside the tolerance', p(10, 12), p(9.95, 12.0000009))
square.add('outside the tolerance', p(10, 12), p(9.95, 12.0000011))
square.add('nearest face', p(10.1, 10.2), p(9.95, 10.2))
square.add('other face', p(10.1, 10.2), p(10.1, 9.95))
square.add('out of reach', p(10.46, 12), p(9.95, 12))
square.add('list around', ...route(p(6, 12), p(18, 12), square.world))

const slope = floor('Slope', [p(8, 10), p(12, 16), p(15, 14), p(11, 8)], p(18, 15))
slope.add('near the slope', p(9.99, 13), p(6, 14))
slope.add('into the slope', p(9.99, 13), p(11, 13))
slope.add('list around', ...route(p(5, 11), p(18, 15), slope.world))

function thin(right: number) {
  const gate = p(6.25, 12)
  const map = floor('Strip ' + right, [p(6.1, 1), p(right, 1), p(right, 23), p(6.1, 23)], gate)
  const yard = p(3, 13)
  map.world.places.push({ name: 'Yard', at: yard, level: 0 })
  map.add('first list step', ...route(p(6.25, 13), yard, map.world))
  map.add('last list step', ...route(p(3, 12), gate, map.world))
  map.add('diagonal join', p(5, 11), gate)
  map.add('blocked on the grid', p(6.5, 12), p(6, 12))
  map.add('walk after the gate', p(5, 12), gate, p(8, 12))
  map.add('back through the strip', p(5, 12), gate, p(5, 12))
  map.add('same cell', p(6, 12), gate)
  map.add('same cell without a place', p(6.25, 13), p(6, 13))
  map.add('later step', p(7, 13), p(6.25, 13), p(5, 13))
  map.add('fractional bend', p(4, 12), p(5.1, 12), gate)
  map.add('too many cells', p(4, 12), gate)
  map.add('unnamed end', p(5, 12), p(6.25, 12.01))
  map.add('chain across', p(6, 12), p(6.05, 12), p(right + 0.05, 12), p(6.3, 12))
  map.add('chain from face', p(6.1, 12), p(6.05, 12), p(right + 0.05, 12))
  map.add('chain into wall', ...Array.from({ length: 41 }, (_, i) => p(6 + i / 100, 12)))
  return map
}

export const sample = {
  madeUp: true,
  maps: [square, slope, thin(6.13), thin(6.2)].map(({ world, cases }) => ({ world, cases })),
}

if (import.meta.main) writeFileSync('content/made-up/wall-cases.json', JSON.stringify(sample, null, 2) + '\n')
