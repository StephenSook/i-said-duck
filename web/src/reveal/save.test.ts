import { expect, it } from 'vitest'
import { arrowShape } from '../map/MapView.tsx'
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
