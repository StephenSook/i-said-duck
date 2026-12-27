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
