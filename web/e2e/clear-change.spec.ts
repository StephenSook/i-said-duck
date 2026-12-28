import { expect, test, type Locator } from '@playwright/test'
import { enter, fits, lock, pick } from './help.ts'

test.use({ reducedMotion: 'reduce' })

async function checkRings(maps: Locator, count: number) {
  await expect(maps).toHaveCount(count)
  for (const map of await maps.all()) {
    await expect(map.locator('[data-spot] text')).toHaveText('2 reach it')
    await expect(map.locator('[data-dot] text')).toHaveCount(5)
    await expect.poll(() => map.evaluate(svg => {
      const label = svg.querySelector('[data-spot] rect')!.getBoundingClientRect()
      return [...svg.querySelectorAll('[data-dot] text')].filter(text => {
        const n = text.getBoundingClientRect()
        return n.left < label.right && n.right > label.left && n.top < label.bottom && n.bottom > label.top
      }).map(text => text.textContent)
    })).toEqual([])
  }
}

test('the example and Compare name the same job on a laptop and a phone', async ({ page }) => {
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const widths = [1366, 390, 320, 768]
  await page.goto('/')
  await enter(button('Play the example'))
  const example = page.getByRole('dialog', { name: /Example/ })
  for (const width of widths) {
    await page.setViewportSize({ width, height: 844 })
    await expect(example.locator('.big-words')).toHaveText(['Nobody has the job.', 'Seat 2 has the job.'])
    await checkRings(example.locator('svg.map'), 2)
  }
  await page.keyboard.press('Escape')
  await enter(button('Draw what you would do'))
  for (const again of [false, true]) {
    if (again) {
      await enter(button('Change the words'))
      await page.getByLabel('New sentence').fill('Seat 2, clear the alarm box before we go in.')
      await enter(button('Try it on a similar round'))
    }
    for (const [i, place] of ['Middle gap', again ? 'The corner' : 'Top stairs', 'Back yard', 'Far shed', 'Home wall'].entries()) {
      await expect(page.getByRole('heading', { name: 'Seat ' + (i + 1) + ' of 5' })).toBeVisible()
      await pick(page, place)
      if (again && i === 1) await page.getByLabel(/Use an ability/).selectOption('Drone')
      await enter(lock(page))
    }
    await expect(page.locator('.plans tbody tr')).toHaveCount(5)
    for (const width of widths) {
      await page.setViewportSize({ width, height: 844 })
      await fits(page)
      const map = page.locator('.reveal-map svg.map')
      await checkRings(map, 1)
      if (width > 390) continue
      await expect.poll(() => map.evaluate(svg => {
        const box = (selector: string) => svg.querySelector(selector)!.getBoundingClientRect()
        const a = box('[data-spot] rect'), b = box('[data-ring] path')
        return Math.hypot(Math.max(0, a.left - b.right, b.left - a.right), Math.max(0, a.top - b.bottom, b.top - a.bottom))
      })).toBeLessThan(20)
    }
  }
  await enter(button('Put both side by side'))
  for (const width of widths) {
    await page.setViewportSize({ width, height: 844 })
    await expect(page.getByText('Before: nobody had the job. After: seat 2 has it.', { exact: true })).toBeVisible()
    await checkRings(page.locator('section.card svg.map'), 2)
    await fits(page)
  }
})
