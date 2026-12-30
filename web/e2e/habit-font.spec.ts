import { expect, test, type Page } from '@playwright/test'
import { everyView } from '../src/habits/count.ts'
import { shipped } from '../src/habits/testing.ts'

const data = shipped()
const weaponView = everyView(data).find(view => {
  const query = new URLSearchParams(view)
  return data.weapons.some(row => row.team === query.get('team') && row.map === query.get('map') &&
    row.side === query.get('side') && row.weapon === query.get('ability'))
})!

// A browser fetches a font only when it draws a letter with it. So a fetched file is a used font.
const fetched = (page: Page) => page.evaluate(() =>
  performance.getEntriesByType('resource').some(file => file.name.endsWith('/fonts/jetbrains-mono.woff2')))

test('JetBrains Mono draws the numbers in the counting tables, and the first page never loads it', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => document.fonts.ready)
  expect(await page.evaluate(() => [...document.fonts].map(font => font.family).join())).not.toContain('JetBrains')
  expect(await fetched(page)).toBe(false)

  await page.goto(`/habits?${weaponView}`)
  const number = page.locator('.hb-two .hb-number').first()
  await expect(number).toBeVisible()
  await expect.poll(() => fetched(page)).toBe(true)
  for (const width of [320, 360, 390, 768, 1366]) {
    await page.setViewportSize({ width, height: 844 })
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    await expect.poll(() => number.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true)
  }
})
