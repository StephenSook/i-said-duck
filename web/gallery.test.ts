import { expect, test } from 'vitest'
import { checkBoxes, pictures } from './e2e/gallery-plan.ts'

test('the six captions and headlines fit the project page', () => {
  expect(pictures.map(p => p.screens)).toEqual([
    ['before'], ['change', 'after'], ['draw'], ['before', 'after'], ['first', 'second'], ['before'],
  ])
  expect(new Set(pictures.map(p => p.file)).size).toBe(6)
  for (const { title, caption } of pictures) {
    expect(title.trim()).not.toBe('')
    expect(title.trim().split(/\s+/).length).toBeLessThanOrEqual(7)
    expect(caption.length).toBeGreaterThan(0)
    expect(caption.length).toBeLessThanOrEqual(140)
    expect(title + caption).not.toMatch(/riot|valorant|cloud9|[\u2013\u2014\u2018-\u201d]/i)
  }
})

test('a missing screen, a clipped edge or an overlap stops export', () => {
  const title = { name: 'title', x: 10, y: 10, width: 100, height: 40 }
  const shot = { ...title, name: 'before', y: 50, screen: true }
  const check = (boxes: typeof title[]) => checkBoxes(boxes, 600, 400, ['before'])
  check([title, shot])
  expect(() => check([title])).toThrow(/missing screen/i)
  expect(() => check([title, { ...shot, y: 361 }])).toThrow(/cut off/i)
  expect(() => check([title, { ...shot, y: 48 }])).toThrow(/overlap/i)
})
