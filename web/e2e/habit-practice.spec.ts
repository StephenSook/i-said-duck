import { expect, test } from '@playwright/test'
import scenes from '../../content/made-up/scenes.json' with { type: 'json' }
import courtyard from '../../content/made-up/season/scenes.json' with { type: 'json' }

test('the 3D link keeps the selected habit and never substitutes another one', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const link = page.getByRole('link', { name: /3D table/ })
  for (const round of [scenes[0]!, scenes[2]!, courtyard[0]!]) {
    await page.goto('/habits?habit=' + round.habitId)
    await expect(link).toHaveAttribute('href', '/table?habit=' + round.habitId)
    await link.press('Enter')
    const outline = round.spot.map(p => p.x.toFixed(2) + ' ' + p.y.toFixed(2)).join('L')
    await expect(page.locator('form [data-spot] path')).toHaveAttribute('d', 'M' + outline + 'Z')
    const seats = page.locator('select[name^=place]')
    await expect(seats).toHaveCount(5)
    const destination = (await seats.first().selectOption({ index: 1 }))[0]!
    for (const seat of (await seats.all()).slice(1)) await seat.selectOption('Stay here')
    await page.getByRole('button', { name: 'Open table' }).press('Enter')
    await expect(page.getByRole('slider')).toBeVisible()
    await expect(page.getByRole('list', { name: 'Paths' })).toContainText('reaches ' + destination)
    await expect(page.locator('main')).toContainText('All five are you')
  }
  for (const path of ['/habits', '/table']) {
    await page.goto(path + '?habit=geese-pondside-turret')
    await expect(page.getByText('No 3D round for this habit.')).toBeVisible()
    await expect(link).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Open table' })).toHaveCount(0)
  }
})
