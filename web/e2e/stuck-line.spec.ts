import { expect, test } from '@playwright/test'
import { enter, fits, lock, pick, press } from './help.ts'

const behind = 'That is behind a wall. Drag from your dot and go around it.'

test('a short line gets one hint on lift and can still lock', async ({ page }, info) => {
  const widths = info.project.name === 'laptop' ? [1366, 768] : info.project.name === 'phone' ? [390] : [320]
  await page.emulateMedia({ reducedMotion: 'reduce' })
  for (const width of widths) {
    await page.setViewportSize({ width, height: 800 })
    await page.goto('/')
    await press(page, 'Draw what you would do')
    const map = page.locator('svg.drawing')
    const tip = map.locator('[data-head]')
    const status = page.getByRole('status').filter({ hasText: behind })
    const positions = () => page.locator('svg.drawing, .controls button, .controls select').evaluateAll(
      elements => elements.map(e => e.getBoundingClientRect().toJSON()))
    const drag = async (x: number, y: number) => {
      await map.scrollIntoViewIfNeeded()
      const matrix = await map.evaluate(el => {
        const { a, d, e, f } = (el as SVGSVGElement).getScreenCTM()!
        return { a, d, e, f }
      })
      const move = (a: number, b: number) => page.mouse.move(matrix.e + matrix.a * a, matrix.f + matrix.d * b)
      await move(6, 6)
      await page.mouse.down()
      await expect(status).toHaveCount(0)
      await move(24, 2)
      await move(x, y)
      await expect(status).toHaveCount(0)
      await expect(tip).toBeVisible()
      const end = await tip.getAttribute('transform')
      const before = await positions()
      await page.mouse.up()
      await expect(tip).toHaveAttribute('transform', end!)
      await expect(lock(page)).toBeEnabled()
      return before
    }
    await drag(28, 2)
    await expect(status).toHaveCount(0)
    await drag(33, -2)
    await expect(status).toHaveCount(0)
    for (const action of ['place', 'stay', 'draw', 'lock']) {
      const before = await drag(33, 2)
      await expect(status).toHaveText(behind)
      expect(await positions()).toEqual(before)
      await fits(page)
      if (action === 'draw') continue
      if (action === 'place') await pick(page, 'Back yard')
      if (action === 'stay') await enter(page.getByRole('button', { name: 'Stay here' }))
      if (action === 'lock') {
        await enter(lock(page))
        await expect(page.getByRole('heading', { name: 'Seat 2 of 5' })).toBeVisible()
      }
      await expect(status).toHaveCount(0)
    }
  }
})
