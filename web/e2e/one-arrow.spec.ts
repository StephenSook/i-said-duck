import { expect, test } from '@playwright/test'
import { answerAllFive, finish, fits, lock, openTabs, press } from './help.ts'

test('lock five opens the reveal once and Back returns to seat five', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await press(page, 'Draw what you would do')
  await answerAllFive(page, Array(4).fill('stay'))
  await press(page, 'Stay here')
  await lock(page).dblclick()
  await expect(page.getByRole('heading', { name: /5 arrows/ })).toBeVisible()
  await expect(page.getByText('Show all five')).toHaveCount(0)
  await page.reload()
  await expect(page.locator('[data-arrow]')).toHaveCount(5)
  await page.goBack()
  await expect(page.getByRole('heading', { name: 'Seat 5 of 5' })).toBeVisible()
  await page.goForward()
  await expect(page.locator('[data-arrow]')).toHaveCount(5)
})

for (const live of [false, true]) test('change and seal the second set of answers ' + (live ? 'as coach' : 'alone'), async ({ page: solo, context }) => {
  const tabs = live ? await openTabs(context, { big: false }) : null
  const page = tabs?.coach ?? solo
  await page.emulateMedia({ reducedMotion: 'reduce' })
  if (!live) await page.goto('/')
  if (live) {
    await press(page, 'Write the sentence')
    await page.getByLabel('One sentence for tomorrow').fill('Go around.')
  } else await press(page, 'Use my words')
  const clear = page.getByLabel('One person clears')
  const around = page.getByLabel('Everyone goes')
  const ignore = page.getByLabel('Nobody spends')
  await clear.uncheck()
  await around.check()
  if (live) {
    await press(page, 'Lock the words and send them')
    await expect(page.locator('.sealed')).toContainText('Everyone goes')
    for (const player of tabs!.players) {
      await press(player, 'Stay here')
      await lock(player).click()
    }
    await press(page, 'Show all five')
  } else {
    await press(page, 'Draw what you would do')
    await press(page, 'Stay here')
    await lock(page).click()
    await press(page, 'Show it with 1 of 5')
  }
  await press(page, 'Change the words')
  await expect(clear).not.toBeChecked()
  await expect(around).toBeChecked()
  await around.uncheck()
  await ignore.press('Space')
  await page.reload()
  await expect(ignore).toBeChecked()
  for (const width of [320, 390, 768, 1366]) {
    await page.setViewportSize({ width, height: 900 })
    await fits(page)
  }
  await page.getByRole('button', { name: 'Try it on a similar round' }).press('Enter')
  if (live) {
    await expect(page.locator('.sealed')).toContainText('Nobody spends')
    await expect(page.locator('.sealed')).not.toContainText('Everyone goes')
    return
  }
  await press(page, 'Stay here')
  await lock(page).click()
  await press(page, 'Show it with 1 of 5')
  await expect(page.locator('.reveal')).toContainText('Nobody spends anything on it')
  await expect(page.locator('.reveal')).not.toContainText('Everyone goes around it')
  await press(page, 'Finish with these words')
  await finish(page)
  await expect(page.getByText(/The good answers were locked/)).toBeVisible()
})
