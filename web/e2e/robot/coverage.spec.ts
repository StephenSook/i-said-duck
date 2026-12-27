import { expect, test } from '@playwright/test'
import { destinations, floor, routes } from './audit.ts'

test('a new page needs a visit even if the robot saw an extra address', () => {
  const expected = destinations(`const PAGES = { '/': home, "/new-page": added, '*': lost }`)
  expect(floor(new Set(['/', '/missing', '/other']), expected)).toEqual(['missing routes /new-page'])
  expect(floor(new Set(expected), expected)).toEqual([])
  expect(floor(new Set(routes.slice(1)))).toHaveLength(1)
  expect(() => destinations('const PAGES = { ...extra }')).toThrow()
})
