import { expect, test } from '@playwright/test'

test('the built page tells readers what coaches get without changing robots', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex, nofollow')
  await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', /coach/i)
  await expect(page.locator('meta[property="og:title"]')).toHaveAttribute('content', 'I Said Duck')
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute('href', '/site.webmanifest')
  await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute('href', '/apple-touch-icon.png')
})

test('the privacy link works by keyboard and by mouse, and the page fits', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  for (const [path, by] of [['/', 'key'], ['/how', 'key'], ['/story', 'mouse']] as const) {
    await page.goto(path)
    const link = page.locator('.foot').getByRole('link', { name: 'Privacy', exact: true })
    if (by === 'mouse') await link.click()
    else { await link.focus(); await page.keyboard.press('Enter') }
    await expect(page).toHaveURL(/\/privacy$/)
    await expect(page.getByRole('heading', { level: 1, name: 'Privacy' })).toBeVisible()
  }
  await page.reload()
  const main = page.locator('main')
  await expect(main).toContainText('Delete this session')
  await expect(main.getByRole('link')).toHaveAttribute('href', 'https://github.com/StephenSook/i-said-duck/issues')
  expect((await main.innerText()).trim().split(/\s+/).length).toBeLessThanOrEqual(220)
  for (const width of [320, 390, 768, 1366]) {
    await page.setViewportSize({ width, height: 768 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  }
})
