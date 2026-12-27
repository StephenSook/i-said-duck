import type { Point, PublicScene, Seat } from '@duck/contracts'
import type { World } from './route.ts'

export const p = (x: number, y: number) => ({ x, y })
const box = (x: number, y: number, w: number, h: number) => [p(x, y), p(x + w, y), p(x + w, y + h), p(x, y + h)]

// Nine tool sheds. Five partitions per shed, with a three metre aisle between partitions.
export const sheds = [7, 43, 79].flatMap(y => [4, 45, 85].map((x, i) => ({ x, y, door: i + 2 })))
function shed({ x, y, door }: typeof sheds[number]): Point[] {
  const wall = [p(x, y), p(x + 38, y), p(x + 38, y + 1)]
  for (const offset of [30, 26, 22, 9, 5]) {
    const end = offset > 10 ? Math.min(114, y + 36) - door : y + 23
    wall.push(p(x + offset + 1, y + 1), p(x + offset + 1, end), p(x + offset, end), p(x + offset, y + 1))
  }
  return [...wall, p(x, y + 1)]
}

export const orchard: World = {
  madeUp: true, name: 'orchard', size: { w: 125, h: 115 },
  walls: [box(0, 0, 125, 1), box(0, 114, 125, 1), box(0, 1, 1, 113), box(124, 1, 1, 113), ...sheds.map(shed)],
  places: ['Pear loft', 'Seed store', 'Plum press'].map((name, i) => ({ name, at: p(20 + 40 * i, 20), level: 0 })),
}
export const scene: PublicScene = {
  schema: 1, madeUp: true, map: orchard.name, side: 'attack', freezeSecond: 10, quality: '5hz', floor: 'hand', id: 'orchard-test',
  players: [p(12, 20), p(18, 18), p(20, 18), p(44, 50), p(88, 90)].map((at, i) =>
    ({ ...at, ours: true, seat: (i + 1) as Seat, level: 0, agent: 'Sprout', ageSeconds: 0 })),
}
