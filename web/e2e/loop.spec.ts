import { expect, test, type Page } from '@playwright/test'
import { sayWhy, draw, finish, fits, lock, watch } from './help.ts'

let faults: string[]
test.beforeEach(({ page }) => { faults = watch(page) })
test.afterEach(async ({ page }) => {
  expect(faults).toEqual([])
  await fits(page)
})

async function answerAllFive(page: Page, place: string) {
  for (let seat = 1; seat <= 5; seat++) {
    await expect(page.getByRole('heading', { name: `Seat ${seat} of 5` })).toBeVisible()
    if (seat === 1) await draw(page, 5, 2)
    else await page.getByLabel(/No drawing/).selectOption(seat === 2 ? place : { index: 1 })
    if (seat === 2) await page.getByLabel(/Use an ability/).selectOption('Drone')
    await lock(page).click()
  }
  await page.getByRole('button', { name: 'Show all five' }).click()
}

test('one person can finish the whole loop alone', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('button', { name: 'Draw what you would do' })).toBeInViewport()
  await page.getByRole('button', { name: 'Draw what you would do' }).click()
  await answerAllFive(page, 'The corner')
  await expect(page.getByRole('heading', { name: /5 arrows, \d plans?\./ })).toBeVisible()
  await page.getByRole('button', { name: 'Change the words' }).click()
  await page.getByRole('button', { name: 'Try it on a similar round' }).click()
  await answerAllFive(page, 'The corner')
  await page.getByRole('button', { name: 'Put both side by side' }).click()
  await expect(page.getByRole('heading', { name: 'First words' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'New words' })).toBeVisible()
  await page.getByRole('button', { name: 'Write the last line' }).click()
  await finish(page)
  await expect(page.getByRole('listitem').filter({ hasText: /^After\d+ of \d+ rounds/ })).toBeVisible()
})

test('the words come before the map, and the map before the lock button', async ({ page }, info) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Draw what you would do' }).click()
  // The first page has the same sentence on it, so wait until the seat page has taken its place.
  await expect(page.getByRole('heading', { name: 'Seat 1 of 5' })).toBeVisible()
  const top = async (l: ReturnType<Page['locator']>) => (await l.boundingBox())!.y
  const words = await top(page.getByText('"Somebody clear the alarm box before we go in."'))
  if (info.project.name === 'laptop') await expect(lock(page)).toBeInViewport({ ratio: 1 })
  else {
    const map = await top(page.locator('svg.map.drawing'))
    expect(words).toBeLessThan(map)
    expect(map).toBeLessThan(await top(lock(page)))
  }
})

test('drawing never scrolls the page', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Draw what you would do' }).click()
  await page.locator('svg.map.drawing').scrollIntoViewIfNeeded()
  const before = await page.evaluate(() => scrollY)
  await draw(page, 2, 12)
  expect(await page.evaluate(() => scrollY)).toBe(before)
})

test('no arrow can be locked before one is drawn', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Draw what you would do' }).click()
  await expect(lock(page)).toBeDisabled()
})

test('a double press on every step does it once', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Draw what you would do' }).dblclick()
  await expect(page.getByRole('heading', { name: 'Seat 1 of 5' })).toBeVisible()
  await page.getByLabel(/No drawing/).selectOption({ index: 1 })
  await lock(page).dblclick()
  await expect(page.getByRole('heading', { name: 'Seat 2 of 5' })).toBeVisible()
})

test('one phone cannot see another arrow in the shared room', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/together')
  await page.getByLabel('One sentence for tomorrow').fill('Seat 1 clears it.')
  await page.getByRole('button', { name: 'Lock the words and send them' }).click()
  await page.getByLabel(/No drawing/).selectOption({ index: 1 })
  await lock(page).click()
  await expect(page.getByText('Which word did you act on?')).toBeVisible()
  await expect(page.getByLabel('Big screen').locator('[data-arrow]')).toHaveCount(0)
  await expect(page.getByLabel('Coach screen').getByRole('button', { name: 'Show it with 1 of 5' })).toBeEnabled()
  await sayWhy(page, 'clears')
  await page.getByRole('button', { name: 'Seat 2' }).click()
  await expect(page.getByLabel('Phone, seat 2').getByRole('button', { name: 'Lock my arrow' })).toBeVisible()
  await expect(page.locator('[data-arrow]')).toHaveCount(0)
  await expect(page.getByRole('button', { name: /Show it with|Show all five/ })).toHaveCount(0)
  await page.getByLabel(/No drawing/).selectOption({ index: 1 })
  await lock(page).click()
  const coach = page.getByLabel('Coach screen')
  const reveal = coach.getByRole('button', { name: 'Show it with 2 of 5' })
  await expect(coach.getByRole('heading', { name: 'Coach' })).toBeVisible()
  for (const width of [320, 390, 768, 1366]) {
    await page.setViewportSize({ width, height: 900 })
    await fits(page)
  }
  await reveal.press('Enter')
  await expect(page.getByLabel('Big screen').locator('[data-arrow]')).toHaveCount(2)
})

test('a player who cannot answer gives the laptop to the coach', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/together')
  await page.getByRole('button', { name: /Lock the words/ }).click()
  const give = page.getByRole('button', { name: 'Give it to the coach' })
  await expect(page.getByLabel(/No drawing/)).toBeVisible()
  await expect(give).toHaveCount(0) // nobody has locked, so there is nothing to show
  await page.getByLabel(/No drawing/).selectOption({ index: 1 })
  await lock(page).click()
  await sayWhy(page, 'clear')
  await page.getByRole('button', { name: 'Seat 2' }).click()
  await page.getByLabel(/No drawing/).selectOption({ index: 1 })
  const drawn = await page.getByLabel(/No drawing/).inputValue()
  await give.dblclick() // the second press must not show the arrows
  await expect(page.getByLabel('Phone, seat 2')).toHaveCount(0)
  await expect(page.locator('[data-arrow]')).toHaveCount(0)
  const coach = page.getByLabel('Coach screen')
  await expect(coach.getByRole('heading', { name: 'Coach' })).toBeFocused()
  for (const width of [320, 390, 768, 1366]) {
    await page.setViewportSize({ width, height: 900 })
    await fits(page)
  }
  await coach.getByRole('button', { name: 'Back to seat 2' }).press('Enter')
  await expect(page.getByRole('button', { name: 'Seat 2' })).toBeFocused()
  await expect(page.getByLabel(/No drawing/)).toHaveValue(drawn)
  await give.press('Enter')
  await coach.getByRole('button', { name: 'Show it with 1 of 5' }).press('Enter')
  await expect(page.getByLabel('Big screen').locator('[data-arrow]')).toHaveCount(1)
})

test('together warns before a reload clears locked arrows when storage is off', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(window, 'sessionStorage', { get() { throw Error('Storage off') } }))
  await page.goto('/together')
  const warning = page.getByText('Reloading starts over and clears all arrows.')
  await expect(page.getByLabel('One sentence for tomorrow')).toBeVisible()
  await expect(warning).toBeVisible()
  await page.getByRole('button', { name: /Lock the words/ }).click()
  await draw(page, 5, 2)
  await lock(page).click()
  await expect(page.getByText('Which word did you act on?')).toBeVisible()
  await expect(warning).toBeVisible()
  await page.reload()
  await expect(page.getByLabel('One sentence for tomorrow')).toBeVisible()
  await expect(page.locator('[data-arrow]')).toHaveCount(0)
})

test('with reduced motion the finished picture shows at once', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await page.getByRole('button', { name: 'Draw what you would do' }).click()
  await answerAllFive(page, 'The corner')
  await expect(page.getByRole('heading', { name: /5 arrows/ })).toBeVisible({ timeout: 300 })
})

test('the loop works by keyboard alone', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Draw what you would do' }).focus()
  await page.keyboard.press('Enter')
  await page.getByLabel(/No drawing/).focus()
  await page.getByLabel(/No drawing/).selectOption({ index: 2 })
  await lock(page).focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { name: 'Seat 2 of 5' })).toBeVisible()
})

for (const path of ['/how', '/privacy', '/nowhere']) test(`${path} opens`, async ({ page }) => {
  await page.goto(path)
  await expect(page.locator('h1')).toBeVisible()
})
