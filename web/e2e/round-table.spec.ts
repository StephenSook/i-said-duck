import { expect, test } from '@playwright/test'

test('with the table open, the parts below it keep their normal gaps', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/habits')
  const answers = page.getByRole('region', { name: /^What .* used nearby$/ })
  await answers.locator('summary').first().click()
  const before = (await answers.boundingBox())!.height
  await page.getByRole('button', { name: 'Show as a table' }).click()
  const heading = (await answers.locator('summary').first().boundingBox())!
  const next = (await answers.locator('p').first().boundingBox())!
  expect(before).toBeGreaterThan(0)
  expect(next.y - heading.y - heading.height).toBeLessThan(40)
})

test('rounds scroll with the page and laptop headings stay above the rows', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/habits')
  await page.getByRole('button', { name: 'Show as a table' }).press('Enter')
  const region = page.getByRole('region', { name: 'Every round as a table' })
  const row = region.locator('tbody tr').nth(8)
  await expect(row).toBeAttached()
  for (const width of [1366, 1024, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 768 })
    expect(await region.evaluate(el => el.scrollHeight <= el.clientHeight + 1 && el.scrollWidth <= el.clientWidth + 1)).toBe(true)
    expect(await region.evaluate(el => el.getBoundingClientRect().right <= innerWidth)).toBe(true)
    if (width >= 1024) {
      await expect(row).toHaveCSS('display', 'table-row')
      await row.evaluate(el => el.scrollIntoView({ block: 'start' }))
      const header = region.getByRole('columnheader', { name: 'Date' })
      await expect(header).toBeInViewport({ ratio: 0.98 })
      expect((await header.boundingBox())!.y).toBeCloseTo(0, 0)
    }
  }
  await region.press('Escape')
  await expect(page.getByRole('button', { name: 'Show as a table' })).toBeFocused()
})
