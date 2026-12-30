import { expect, test, type Page } from '@playwright/test'
import { enter, fits, lock, pick, press, tab, watch } from './help.ts'

test.use({ reducedMotion: 'reduce' })
const edit = 'I read it differently'
const undo = 'Use our reading'
const save = 'Use my reading'
const credit = 'The coach read it this way.'

async function belowMap(page: Page) {
  const button = page.getByRole('button', { name: edit })
  const map = page.locator('.reveal-map')
  await expect(map).toBeVisible()
  await expect(button).toBeVisible()
  const mapTop = () => map.evaluate(el => el.getBoundingClientRect().top + scrollY)
  const top = await mapTop()
  expect(await button.evaluate(el => el.getBoundingClientRect().top + scrollY)).toBeGreaterThan(top)
  await button.click()
  expect(await mapTop()).toBeCloseTo(top, 0)
}

for (const width of [320, 1366]) test('the coach uses the keyboard at ' + width, async ({ page }) => {
  const errors = watch(page)
  await page.setViewportSize({ width, height: 768 })
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const enter = async (name: string) => {
    await tab(page, button(name))
    await page.keyboard.press('Shift')
    await page.keyboard.press('Enter')
  }
  await page.goto('/')
  await enter('Draw what you would do')
  for (let seat = 1; seat <= 5; seat++) {
    await expect(page.getByRole('heading', { name: 'Seat ' + seat + ' of 5' })).toBeVisible()
    await tab(page, page.getByLabel(/No drawing/))
    await page.keyboard.type('Back')
    await enter('Lock my arrow')
  }
  await enter('Skip')
  const title = page.locator('h1')
  await expect(button(edit)).toBeVisible()
  const original = await title.innerText()
  await enter(edit)
  const one = page.getByRole('radio', { name: 'One seat' })
  await expect(one).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await tab(page, page.getByRole('checkbox', { name: 'Seat 1' }))
  await page.keyboard.press('Space')
  await expect(button(save)).toBeDisabled()
  await enter('Cancel')
  await expect(button(edit)).toBeFocused()
  await expect(title).toHaveText(original, { useInnerText: true })
  await enter(edit)
  await page.keyboard.press('Shift')
  await page.keyboard.press('Space')
  await tab(page, page.getByRole('radio', { name: 'Seat 1' }))
  await page.keyboard.press('ArrowDown')
  for (const size of [390, 768, width]) {
    await page.setViewportSize({ width: size, height: 768 })
    await fits(page)
  }
  await enter(save)
  await expect(title).toHaveText('Seat 2 cleared it.')
  await expect(page.getByText(credit, { exact: true })).toBeVisible()
  await expect(button(undo)).toBeFocused()
  await page.reload()
  await expect(title).toHaveText('Seat 2 cleared it.')
  await enter(undo)
  await expect(title).toHaveText(original, { useInnerText: true })
  await enter(edit)
  await page.keyboard.press('ArrowUp')
  await expect(page.getByRole('radio', { name: 'I cannot tell' })).toBeChecked()
  await expect(page.getByText('Which seat?')).toHaveCount(0)
  await enter(save)
  await expect(title).toHaveText('The coach cannot tell.')
  await enter('Finish with these words')
  await tab(page, page.getByLabel(/Leave this open/))
  await page.keyboard.press('Space')
  await enter('Make the card')
  await expect(page.locator('.result-card')).toContainText(credit)
  await page.reload()
  await expect(page.locator('.result-card')).toContainText(credit)
  await page.emulateMedia({ media: 'print' })
  await expect(page.locator('.result-card')).toContainText('The coach cannot tell.')
  expect(errors).toEqual([])
})

test('two smokes cannot make a drone at the edge of its reach look certain', async ({ page }) => {
  await page.goto('/')
  await enter(page.getByRole('button', { name: 'Draw what you would do' }))
  for (let seat = 1; seat <= 5; seat++) {
    await expect(page.getByRole('heading', { name: 'Seat ' + seat + ' of 5' })).toBeVisible()
    await pick(page, seat <= 3 ? 'The corner' : 'Back yard')
    if (seat <= 3) await page.getByLabel(/Use an ability/).selectOption(seat === 2 ? 'Drone' : 'Smoke')
    if (seat === 2) {
      const slider = page.getByLabel(/Where on your path/)
      await slider.press('End')
      for (let i = 0; i < 4; i++) await slider.press('ArrowLeft')
      await expect(slider).toHaveValue('0.8')
    }
    await enter(lock(page))
  }
  await enter(page.getByRole('button', { name: 'Skip', exact: true }))
  await expect(page.locator('main')).toContainText('Too close to call')
  await expect(page.locator('main')).toContainText("Seat 2's ability is near the limit of its reach.")
  for (const width of [320, 390, 768, 1366]) {
    await page.setViewportSize({ width, height: 844 })
    await fits(page)
  }
})

test('a smoke leaves the job open until the coach corrects the reading', async ({ page }) => {
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await page.goto('/')
  await enter(button('Draw what you would do'))
  for (let seat = 1; seat <= 5; seat++) {
    await expect(page.getByRole('heading', { name: 'Seat ' + seat + ' of 5' })).toBeVisible()
    await pick(page, seat === 2 ? 'The corner' : 'Back yard')
    if (seat === 2) await page.getByLabel(/Use an ability/).selectOption('Smoke')
    await enter(lock(page))
  }
  await enter(button('Skip'))
  const reason = 'Seat 2 uses a smoke. A smoke does not find the alarm box.'
  await expect(page.locator('h1')).toContainText('5 arrows')
  await expect(page.getByText(reason, { exact: true })).toBeVisible()
  await enter(button('Finish with these words'))
  await expect(page.getByText(reason, { exact: true })).toBeVisible()
  await expect(page.getByLabel('Who checks it?')).toHaveCount(0)
  await enter(button('Go back'))
  for (const width of [320, 390, 768, 1366]) {
    await page.setViewportSize({ width, height: 844 })
    await fits(page)
  }
  await enter(button(edit))
  await enter(page.getByRole('radio', { name: 'One seat' }), 'Space')
  await enter(page.getByRole('radio', { name: 'Seat 2' }), 'Space')
  await enter(button(save))
  await expect(page.locator('h1')).toHaveText('Seat 2 cleared it.')
  await enter(button('Finish with these words'))
  await expect(page.getByLabel('Who checks it?')).toHaveValue('Seat 2')
  await enter(button('Make the card'))
  await expect(page.locator('.result-card')).toContainText('Our reading was that nobody cleared it.')
  await expect(page.locator('.result-card')).not.toContainText(reason)
})

test('practice updates the other screen and the finished card', async ({ page }) => {
  await page.goto('/together')
  await press(page, /Lock the words/)
  await pick(page, 'Back yard')
  await lock(page).click()
  await press(page, 'Show it with 1 of 5')
  await expect(page.getByRole('button', { name: edit })).toHaveCount(1)
  await belowMap(page)
  await page.getByLabel('One seat', { exact: true }).check()
  await expect(page.getByRole('radio', { name: 'Seat 2' })).toHaveCount(0)
  await page.getByRole('radio', { name: 'Seat 1' }).check()
  await press(page, save)
  await expect(page.getByLabel('Big screen')).toContainText(credit)
  await press(page, 'Write the last line')
  await expect(page.getByLabel('Who checks it?')).toHaveValue('Seat 1')
  await press(page, 'Make the card')
  await expect(page.locator('.result-card')).toContainText(credit)
  await page.reload()
  await expect(page.locator('.result-card')).toContainText('Seat 1 cleared it.')
})
