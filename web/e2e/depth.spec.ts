import { expect, test } from '@playwright/test'
import { enter } from './help.ts'

test('habit evidence works with the keyboard and reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  for (const width of [320, 390, 768, 1366]) {
    await page.setViewportSize({ width, height: 768 })
    await page.goto('/habits?habit=teapots-courtyard-defence-turret')
    await page.locator('.hb-fold').first().waitFor()
    await expect(page.getByText(/^Watching these 48 rounds takes /)).toBeVisible()
    await page.locator('.hb-fold').evaluateAll(all => all.forEach(d => { (d as HTMLDetailsElement).open = true }))
    const common = page.getByRole('region', { name: 'They do this a lot. So does everyone.' })
    await expect(common.getByRole('listitem')).toHaveCount(5)
    await expect(common.getByRole('listitem').first()).toContainText('Lanterns')
    await expect(page.getByText('Without it', { exact: true }).first()).toBeVisible()
    const chance = page.getByText('Could be chance', { exact: true })
    await enter(chance)
    await expect(page.getByText(/We counted each match once/)).toBeVisible()
    await expect(page.locator('main')).not.toContainText('Invalid Date')
    expect(await page.evaluate(() => document.querySelector('main')!.scrollWidth)).toBeLessThanOrEqual(width)
    await page.goto('/how')
    await enter(page.getByText('Rows we left out', { exact: true }))
    await expect(page.getByText(/rounds with a broken side order/)).toBeVisible()
    await enter(page.getByText('How many habits showed up by chance?', { exact: true }))
    await expect(page.getByText(/We picked the busiest spot again/)).toBeVisible()
    expect(await page.evaluate(() => document.querySelector('main')!.scrollWidth)).toBeLessThanOrEqual(width)
  }
})

test('open the harder questions by keyboard', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  for (const width of [320, 390, 768, 1366]) {
    await page.setViewportSize({ width, height: 768 })
    const open = async (text: string) => {
      const summary = page.getByText(text, { exact: true })
      await enter(summary)
      expect((await summary.boundingBox())!.height).toBeGreaterThanOrEqual(48)
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    }
    await page.goto('/how')
    await open('Did our first pick come true?')
    await expect(page.getByText(/Our pick got/)).toBeVisible()
    await page.goto('/habits?habit=teapots-courtyard-defence-turret&later=1')
    await expect(page.getByText(/^Watching all 60 rounds takes /)).toBeVisible()
    await open('How sure is this')
    await open('Could be chance')
    await expect(page.getByText(/Within 4 metres/)).toBeVisible()
    await open('What if both teams had full gear?')
    await expect(page.getByText(/Later with full gear/)).toBeVisible()
    await page.goto('/habits?team=Teapots&map=courtyard&side=defence&ability=Operator')
    await open('Did the main Operator holder change?')
    await expect(page.getByText(/a different player/)).toBeVisible()
  }
})
