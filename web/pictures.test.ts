import { expect, test } from 'vitest'
import { floor, routes } from './e2e/robot/audit.ts'
import { contactSheets, list, missing } from './e2e/pictures/list.ts'

test('each route needs pictures, including the page for a bad link', () => {
  const covered = new Set(Object.entries(list).filter(([, names]) => names.length).map(([path]) => path))
  expect(floor(covered)).toEqual([])
  expect(floor(covered, [...routes, '/new'])).toEqual(['missing routes /new'])
  expect([...covered].sort()).toEqual([...routes].sort())
})

test('another state cannot fill a missing slot', () => {
  const all = Object.values(list).flat()
  expect(new Set(all).size).toBe(all.length)
  expect(missing(new Set(all))).toEqual([])
  expect(missing(new Set([...all.slice(1), 'extra']))).toEqual([all[0]])
})

test('each sheet names each full picture once, with a gap for a missing picture', () => {
  const all = Object.values(list).flat()
  const seen = new Set(all.slice(1))
  const sheets = contactSheets(390, seen)
  expect(sheets).toHaveLength(Math.ceil(all.length / 12))
  const html = sheets.join('')
  expect(html).toContain('Missing ' + all[0])
  expect([...html.matchAll(/<img src="([^"]+)"/g)].map(m => m[1])).toEqual([...seen].map(name => name + '.png'))
  expect([...html.matchAll(/<figcaption>([^<]+)</g)].map(m => m[1])).toEqual(all)
})
