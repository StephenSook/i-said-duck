import { expect, test } from '@playwright/test'
import { answerAllFive, enter, fits, lock, pick, press } from './help.ts'

const url = '/?habit=teapots-courtyard-defence-turret'
test('play both sides of the wording change and take one change home', async ({ page, context }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/habits?view=us')
  const play = page.getByRole('link', { name: 'Play as the attackers' })
  await play.click({ timeout: 5000 })
  await expect(page).toHaveURL(url)
  await page.goBack()
  await play.click()
  await expect(page.getByLabel('Opponent', { exact: true })).toHaveCount(0)
  await expect(page.getByLabel('Nobody spends')).toBeChecked()
  await expect(page.getByRole('textbox')).toHaveValue('Leave the turret alone and go to the old oak.')
  await expect(page.locator('main')).toContainText('The fight is by the old oak.')
  await page.getByLabel('Nobody spends').uncheck()
  await page.getByLabel('One person clears').check()
  await page.getByRole('textbox').fill('Look for the turret.')
  // This form has no closed look to go back to, so Escape must not take it away.
  await page.getByRole('textbox').press('Escape')
  await expect(page.getByRole('textbox')).toHaveValue('Look for the turret.')
  await page.reload()
  await expect(page.getByRole('textbox')).toHaveValue('Look for the turret.')
  const check = async () => {
    await expect(page.locator('main')).toContainText('Attackers against our turret')
    await expect(page.locator('main')).toContainText('All five are you')
    expect(await page.locator('main').ariaSnapshot()).not.toMatch(/They set|alarm box|Pondside|One job|Who checks|Take this job/i)
    await fits(page)
  }
  await check()
  await press(page, 'Draw what you would do')
  await expect(page.locator('svg.map')).toHaveAttribute('viewBox', '0 0 120 90')
  const fresh = await context.newPage()
  await fresh.goto(page.url())
  await expect(fresh.getByText('Seat 1 of 5')).toBeVisible()
  await expect(fresh.locator('main')).toContainText('Our turret')
  await fresh.close()
  await check()
  await answerAllFive(page, ['Our turret', 'Our turret', 'stay', 'Fountain', 'Old oak'])
  await check()
  await expect(page.getByRole('heading', { name: /5 arrows/i })).toBeVisible()
  await press(page, 'Table view')
  await expect(page.getByRole('table').filter({ hasText: 'At spot' })).toBeVisible()
  await check()
  await press(page, 'Change the words')
  await check()
  await page.getByRole('textbox').fill('Go around the turret.')
  await press(page, 'Try it on a similar round')
  await expect(page).toHaveURL(/round=court-2/)
  await answerAllFive(page, Array(5).fill('stay'))
  await expect(page.getByRole('heading', { name: 'Nobody moved.' })).toBeVisible()
  await press(page, 'Put both side by side')
  await check()
  await press(page, 'Write the last line')
  await check()
  await page.getByLabel('What will we change on defence?').fill('Move the turret to Top gate.')
  await press(page, 'Make the card')
  await page.reload()
  await expect(page.locator('.print')).toContainText('Move the turret to Top gate.')
  await check()
  await page.emulateMedia({ media: 'print' })
  await expect(page.locator('.print')).toContainText('Attackers against our turret')
  await page.emulateMedia({ media: 'screen' })
  await page.evaluate(() => {
    const fill = CanvasRenderingContext2D.prototype.fillText
    CanvasRenderingContext2D.prototype.fillText = function (text, ...args) {
      document.body.dataset.picture = (document.body.dataset.picture ?? '') + ' ' + text
      fill.call(this, text, ...args)
    }
  })
  const saved = page.waitForEvent('download')
  await press(page, 'Save as picture')
  expect((await saved).suggestedFilename()).toMatch(/^last-line-courtyard-.+\.png$/)
  const picture = await page.locator('body').getAttribute('data-picture')
  expect(picture).toContain('Move the turret to Top gate.')
  expect(picture).toContain('Attackers against our turret. All five are you.')
  expect(picture).toContain('Answered by you')
  expect(picture).toMatch(/made-up/i)
  await expect(page.getByRole('button', { name: 'Try a new round' })).toBeVisible()
  await press(page, 'Another team')
  await expect(page.getByLabel('Opponent')).toBeVisible()
  await expect(page.getByLabel('Opponent').locator('option:checked')).toHaveText('The Geese')
})

test('attackers can switch empty seats and show just the locked arrows', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto(url)
  await page.getByLabel('Pass between five players').check()
  await press(page, 'Draw what you would do')
  await pick(page, 'Bakery door')
  await expect(page.locator('[data-arrow="1"]')).toBeVisible()
  const third = page.getByRole('button', { name: 'Take seat 3' })
  await expect(third).toBeEnabled()
  await enter(third)
  await expect(page.getByText('Seat 3 of 5')).toBeVisible()
  await expect(page.locator('[data-arrow]')).toHaveCount(0)
  await expect(page.getByText(/Show it with/)).toHaveCount(0)
  await press(page, 'Stay here')
  await enter(lock(page))
  await expect(page.getByText('Seat 1 of 5')).toBeVisible()
  await expect(lock(page)).toBeDisabled()
  await enter(page.getByRole('link', { name: 'I Said Duck, first page' }))
  await enter(page.getByRole('dialog').getByRole('button', { name: 'Go on' }))
  await expect(page.getByRole('button', { name: 'Seat 3 taken' })).toBeDisabled()
  await expect(page.locator('[data-arrow]')).toHaveCount(0)
  for (const width of [320, 390, 768, 1366]) {
    await page.setViewportSize({ width, height: 900 })
    await fits(page)
  }
  await press(page, 'Show it with 1 of 5')
  await expect(page.locator('.reveal [data-arrow]')).toHaveCount(1)
  await expect(page.locator('.reveal [data-arrow="3"]')).toBeVisible()
})

test('five players pass one device without seeing the previous answer', async ({ page }) => {
  await page.goto(url)
  await page.getByLabel('Pass between five players').check({ timeout: 5000 })
  await press(page, 'Draw what you would do')
  await page.reload()
  await expect(page.locator('main')).not.toContainText('All five are you')
  await answerAllFive(page, ['Bakery door'])
  await expect(page.getByText('Seat 2 of 5')).toBeVisible()
  await expect(page.locator('[data-arrow]')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Show it with 1 of 5' })).toBeVisible()
  for (let seat = 2; seat <= 5; seat++) {
    await expect(page.getByText(`Seat ${seat} of 5`)).toBeVisible()
    await press(page, 'Stay here')
    await lock(page).click()
  }
  await press(page, 'Show all five')
  await expect(page.getByText('5 arrows, 2 plans.', { exact: true })).toBeVisible()
  await expect(page.locator('.reveal-said .source-tag')).toHaveText('Answers from seats')
  await expect(page.locator('.reveal')).toContainText('5 seats answered.')
  await expect(page.locator('main')).not.toContainText('All five are you')
  await press(page, 'Finish with these words')
  const change = 'Move our turret to Top gate.'
  await page.getByLabel('What will we change on defence?').fill(change)
  await press(page, 'Make the card')
  const card = page.locator('.print')
  const credit = 'Written by the coach'
  for (const media of ['screen', 'print'] as const) {
    await page.emulateMedia({ media })
    await expect(card.getByText(change)).toBeVisible()
    await expect.soft(card.locator('.source-tag').first()).toHaveText(credit)
  }
  await page.emulateMedia({ media: 'screen' })
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: (text: string) => { document.body.dataset.copied = text } } })
    const fill = CanvasRenderingContext2D.prototype.fillText
    CanvasRenderingContext2D.prototype.fillText = function (text, ...args) {
      document.body.dataset.picture = (document.body.dataset.picture ?? '') + text + '\n'
      fill.call(this, text, ...args)
    }
  })
  await press(page, 'Copy for team chat')
  const saved = page.waitForEvent('download')
  await press(page, 'Save as picture')
  expect((await saved).suggestedFilename()).toMatch(/\.png$/)
  for (const attr of ['data-copied', 'data-picture']) {
    const text = await page.locator('body').getAttribute(attr)
    expect.soft(text).toContain(credit + '\n' + change)
    expect.soft(text).not.toContain('Answers from seats')
  }
})

test('the ordinary opening lists us without loading our practice data', async ({ page }) => {
  const bundle = page.waitForResponse('**/assets/Solo-*.js')
  await page.goto('/')
  await expect(page.getByLabel('Opponent')).toBeVisible()
  await expect(page.getByRole('option', { name: 'Teapots' })).toHaveCount(1)
  expect((await (await bundle).text()).includes('Approved by an AI agent, no human review.')).toBe(false)
})
