import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'

// The page for looking at round pairs lives with the counting code. It must open even when no pair was found.
test('the round pair page says so when there is nothing to look at', async ({ page }) => {
  const faults: string[] = []
  page.on('pageerror', (e) => faults.push(e.message))
  const source = readFileSync(new URL('../../data-build/review.html', import.meta.url), 'utf8')
  const html = source.replace('/*DATA*/null', JSON.stringify({ groups: [], setup: '' }))
  expect(html).not.toBe(source)
  await page.setContent(html)
  await expect(page.locator('#title')).toHaveText('No pairs to look at')
  for (const id of ['use', 'skip', 'next', 'show']) await expect(page.locator(`#${id}`)).toBeDisabled()
  expect(faults).toEqual([])
})

test('the list never shows a rate without its dates', async ({ page }) => {
  const count = (hits: number, rounds: number, from: string, to: string) => ({ hits, rounds, series: 3, from, to })
  const habit = { id: 'a', team: 'Mugs', map: 'courtyard', ability: 'shear', early: count(30, 48, '2031-03-01', '2031-03-04'), later: count(6, 12, '2031-03-05', '2031-03-05') }
  const source = readFileSync(new URL('../../data-build/review.html', import.meta.url), 'utf8')
  // One group with no pairs is enough: the list draws the habit first.
  await page.setContent(source.replace('/*DATA*/null', JSON.stringify({ madeUp: true, groups: [{ title: 'Main', habit, pairs: [] }], setup: '' })).replace('if (pairs.length) show()', 'if (pairs.length) show(); else if (DATA.groups.length) menu()'))
  await expect(page.locator('#menu')).toContainText('30 of 48 rounds (2031-03-01 to 2031-03-04), then 6 of 12 rounds (2031-03-05).')
})
