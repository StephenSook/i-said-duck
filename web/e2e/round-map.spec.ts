import { expect, test } from '@playwright/test'
import { files, shipped } from '../src/habits/testing.ts'
import { exampleLine, roundExamples } from '../src/habits/say.ts'

test('each example marks only its own recorded position', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const examples = page.getByRole('region', { name: 'See it yourself' })
  for (const id of ['geese-pondside-alarm', 'mugs-rooftops-defence-spycam']) {
    const habit = shipped().habits.find(h => h.id === id)!
    await page.goto('/habits?habit=' + id)
    const boxes = habit.boxes.filter(b => b.part === 'early').map(b => ({ ...b, there: b.hit }))
    const rounds = roundExamples(boxes)
    expect(rounds.length).toBeGreaterThan(1)
    for (const round of rounds) {
      const button = examples.getByRole('button', { name: exampleLine(round, habit.map) })
      await button.press('Enter')
      const map = examples.getByRole('img')
      await expect(map).toBeVisible()
      await expect(examples).toContainText('The dot marks where the player stood when using it, to the nearest metre.')
      await expect(map.locator('circle')).toHaveCount(1)
      await expect(map.locator('circle')).toHaveAttribute('cx', String(round.stood!.x))
      await expect(map.locator('circle')).toHaveAttribute('cy', String(round.stood!.y))
      await expect(map.locator('[data-arrow], [data-seat]')).toHaveCount(0)
      await button.press('Escape')
      await expect(map).toHaveCount(0)
    }
  }
})

test('an example with no position keeps its details without a dot', async ({ page }) => {
  const { season } = files()
  const habit = season.habits[0]!
  for (const box of habit.boxes) box.stood = null
  await page.route('**/assets/habits-*.json', route => route.fulfill({ json: season }))
  await page.goto('/habits?habit=' + habit.id)
  const examples = page.getByRole('region', { name: 'See it yourself' })
  await examples.getByRole('button').first().press('Enter')
  await expect(examples.locator('.hb-open')).toBeVisible()
  await expect(examples).toContainText('No position to show')
  await expect(examples.getByRole('img')).toHaveCount(0)
})

test('the Courtyard pair keeps its AI credit on the map, in practice and on the table', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  for (const width of [320, 390, 768, 1366]) {
    await page.setViewportSize({ width, height: 844 })
    for (const path of ['/habits?view=us', '/?habit=teapots-courtyard-defence-turret', '/table?habit=teapots-courtyard-defence-turret']) {
      await page.goto(path)
      await expect(page.getByText('An AI agent judged these rounds alike enough to compare. No person has checked them.', { exact: true })).toBeVisible()
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    }
  }
})
