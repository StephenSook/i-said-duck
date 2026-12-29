import { expect, test } from '@playwright/test'
import { preview, type PreviewServer } from 'vite'

let server: PreviewServer
test.beforeAll(async () => {
  server = await preview({ root: 'web', preview: { host: '127.0.0.1', port: 0 } })
})
test.afterAll(async () => { await server?.close() })

test('changing habits closes an old note result', async ({ page }) => {
  await page.goto(server.resolvedUrls!.local[0] + 'habits')
  await page.locator('#hb-old').click()
  const note = page.getByRole('form', { name: 'Check an old note' })
  await note.getByRole('button', { name: 'Check this note' }).click()
  await expect(note.locator('[data-note]')).toBeVisible()
  await page.locator('summary', { hasText: 'All habits' }).click()
  const swans = page.locator('.hb-all button').filter({ hasText: 'Swans' }).first()
  if (!await swans.count()) await page.getByRole('button', { name: /Show all .* habits/ }).click()
  await swans.click()
  await expect(swans).toHaveAttribute('aria-current', 'true')
  await expect(note.locator('[data-note]')).toHaveCount(0)
})

for (const width of [320, 390, 768, 1366]) test('task heading at ' + width, async ({ page }) => {
  await page.setViewportSize({ width, height: 768 })
  for (const reducedMotion of ['reduce', 'no-preference'] as const) {
    await page.emulateMedia({ reducedMotion })
    for (const keyboard of [false, true]) {
      await page.goto(server.resolvedUrls!.local[0] + 'judges')
      const link = page.getByRole('link', { name: 'See the tasks' })
      if (keyboard) await link.press('Enter')
      else await link.click()
      await expect(page.locator('#built')).toBeInViewport({ ratio: 0.98 })
    }
  }
})
