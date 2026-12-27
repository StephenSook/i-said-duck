import { expect, it } from 'vitest'
import { arrowShape, isShort, shortShape } from '../map/MapView.tsx'
import { pictureName } from './save.ts'

it('gives every map and team its own file name', () => {
  expect(pictureName({ name: 'The Yard' }, 'The Geese')).toBe('last-line-the-yard-the-geese.png')
  expect(pictureName({ name: 'The Yard' }, 'The Geese')).not.toBe(pictureName({ name: 'The Yard' }, 'The Swans'))
  expect(pictureName({ name: '../a' }, 'b/c:d')).toBe('last-line-a-b-c-d.png')
  expect(pictureName({ name: '' }, '!!')).toBe('last-line-card.png')
  expect(pictureName({ name: 'x'.repeat(200) }, 'y').length).toBeLessThan(80)
})

it('ends each arrow where the player stops, with the line kept under the head', () => {
  const { tip, turn, long, under } = arrowShape([{ x: 10, y: 10 }, { x: 30, y: 10 }])
  expect(tip).toEqual({ x: 30, y: 10 })
  expect(turn).toBeCloseTo(0)
  expect(under.at(-1)!.x).toBeLessThan(30)
  expect(under.at(-1)!.x).toBeGreaterThan(30 - long)
})

it.each([[1, 0], [-1, 0], [0, 1.5], [0.7, -0.7]])('moves the seat number away from a stop inside its own dot, %f %f', (dx, dy) => {
  const at = { x: 20, y: 20 }
  const path = [at, { x: at.x + dx, y: at.y + dy }]
  expect(isShort(path, '1', false, 2.2)).toBe(true)
  const { inside, number, tip } = shortShape(at, path, 2.2)
  expect(inside).toBe(true)
  // The number is written from its foot, so its middle is a little above.
  const ahead = (number.x - at.x) * dx + (number.y - 2.2 * 0.36 - at.y) * dy
  expect(ahead).toBeLessThanOrEqual(1e-9)
  expect(tip).toEqual(path[1])
})
