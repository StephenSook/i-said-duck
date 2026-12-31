import { expect, test } from '@playwright/test'
import { answerAllFive, enter, fits, watch } from './help.ts'

test('only pressing the recording after reveal downloads it, Escape restores the arrows', async ({ page, context }) => {
  const faults = watch(page)
  const requests: string[] = []
  context.on('request', request => {
    if (/\/clips(?:-[^/]+)?\.json/.test(request.url())) requests.push(request.url())
  })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  const button = page.getByRole('button', { name: 'What happened in this round' })
  await enter(page.getByRole('button', { name: 'Draw what you would do' }))
  await expect(button).toHaveCount(0)
  await answerAllFive(page, Array(5).fill('The corner'), enter)
  await expect(button).toBeVisible()
  await expect(page.locator('[data-line]')).toHaveCount(5)
  expect(requests).toHaveLength(0)
  await enter(button)
  const slider = page.getByRole('slider', { name: 'Round time' })
  await expect(slider).toBeFocused()
  expect(requests).toHaveLength(1)
  await expect(page.getByText('This is what happened. It is not the right answer.')).toBeVisible()
  const map = page.locator('.reveal-map')
  await expect(map).toContainText('Made-up round')
  await expect(map).toContainText('came near the spot')
  await expect(map.locator('[data-dot]')).toHaveCount(5)
  await expect(map.locator('[data-line]')).toHaveCount(5)
  await expect(slider).toHaveValue('0')
  await enter(page.getByRole('button', { name: 'Step 1 s' }))
  await expect(slider).toHaveValue('1')
  await slider.press('ArrowRight')
  await expect(slider).toHaveValue('1.5')
  for (const width of [320, 390, 768, 1366]) {
    await page.setViewportSize({ width, height: 800 })
    await fits(page)
  }
  await slider.press('Escape')
  await expect(button).toBeFocused()
  await expect(button).toHaveAttribute('aria-pressed', 'false')
  await expect(slider).toHaveCount(0)
  await expect(map.locator('[data-line]')).toHaveCount(5)
  expect(faults).toEqual([])
})
