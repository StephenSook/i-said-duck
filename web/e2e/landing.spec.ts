import { expect, test } from '@playwright/test'
import { fits } from './help.ts'

test('a landing stays in the link and waits for the later matches', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/habits?habit=anchors-courtyard-defence-nanoswarm')
  const button = page.getByRole('button', { name: 'Where it lands' })
  await expect(page.locator('[data-early]')).toBeVisible()
  await expect(button).toHaveCount(0)
  await page.getByRole('region', { name: 'The habit' }).getByRole('button', { name: 'Open the later match' }).click()
  await expect(button).toHaveAttribute('aria-pressed', 'false')
  await button.press('Space')
  await expect(page).toHaveURL(/landing=1/)
  await page.reload()
  await expect(button).toHaveAttribute('aria-pressed', 'true')
  const ring = page.locator('[data-landing] circle[stroke-dasharray]').first()
  await expect(ring).toBeVisible()
  await expect(page.getByText(/Our estimate. The ring held/)).toBeVisible()
  await fits(page)
  for (const width of [320, 768]) {
    await page.setViewportSize({ width, height: 820 })
    await fits(page)
  }
  await button.click()
  await expect(ring).toHaveCount(0)
  await page.goto('/habits?habit=lanterns-courtyard-defence-trapwire&later=1')
  await page.locator('#hb-answers').click()
  await page.getByRole('button', { name: 'Nanoswarm, Killjoy' }).first().focus()
  await expect(ring).toBeVisible()
  await expect(page.getByText(/Lands about here, our estimate/)).toBeVisible()
  await fits(page)
})
