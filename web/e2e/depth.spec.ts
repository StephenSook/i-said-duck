import { expect, test } from '@playwright/test'

test('habit evidence works with the keyboard and reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  for (const width of [320, 390, 768, 1366]) {
    await page.setViewportSize({ width, height: 768 })
    await page.goto('/habits?habit=teapots-courtyard-defence-turret')
    const common = page.getByRole('region', { name: 'They do this a lot. So does everyone.' })
    await expect(common.getByRole('listitem')).toHaveCount(5)
    await expect(common.getByRole('listitem').first()).toContainText('Lanterns')
    await expect(page.getByText('Without it', { exact: true }).first()).toBeVisible()
    const chance = page.getByText('Could be chance', { exact: true })
    await chance.press('Enter')
    await expect(page.getByText(/We counted each match once/)).toBeVisible()
    await expect(page.locator('main')).not.toContainText('Invalid Date')
    expect(await page.evaluate(() => document.querySelector('main')!.scrollWidth)).toBeLessThanOrEqual(width)
    await page.goto('/how')
    await page.getByText('Rows we left out', { exact: true }).press('Enter')
    await expect(page.getByText(/rounds with a broken side order/)).toBeVisible()
    await page.getByText('How many habits showed up by chance?', { exact: true }).press('Enter')
    await expect(page.getByText(/We picked the busiest spot again/)).toBeVisible()
    expect(await page.evaluate(() => document.querySelector('main')!.scrollWidth)).toBeLessThanOrEqual(width)
  }
})
