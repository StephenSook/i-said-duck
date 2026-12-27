import { test, expect } from '@playwright/test'
import { answerAllFive, draw, finish, press, whole } from './help.ts'

const folder = process.env.DUCK_PICTURES
// A 1366 by 768 window at 200% has half the CSS pixels and twice the pixel ratio.
if (folder) for (const [width, height] of [[1366, 768], [1440, 900], [683, 384], [390, 844], [360, 640]] as const) {
  test.describe(`${width} by ${height}`, () => {
    test.use({ viewport: { width, height }, deviceScaleFactor: width === 683 ? 2 : 1, reducedMotion: 'reduce' })
    test('compare five screens', async ({ page, browserName }) => {
      const capture = async (step: string) => {
        await page.evaluate(() => document.fonts.ready.then(() => window.scrollTo(0, 0)))
        await whole(page)
        await page.screenshot({ path: `${folder}/${width}-${step}-${browserName}.png`, animations: 'disabled' })
      }
      await page.goto('/')
      await expect(page.getByRole('button', { name: 'Draw what you would do' })).toBeVisible()
      await capture('first')
      await press(page, 'Draw what you would do')
      await expect(page.locator('svg.drawing')).toBeVisible()
      await draw(page, 6, 2)
      await capture('drawing')
      await answerAllFive(page, ['The corner', 'The corner', 'stay', 'Back yard', 'Low road'])
      await press(page, 'Show all five')
      await expect(page.locator('.plans')).toBeVisible()
      await capture('answer')
      await press(page, 'Finish with these words')
      await finish(page)
      await expect(page.locator('.print')).toBeVisible()
      await capture('card')
      await page.goto('/habits')
      await expect(page.locator('[data-seen]')).toBeVisible()
      await capture('habits')
    })
  })
}
