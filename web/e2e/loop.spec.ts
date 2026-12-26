import { expect, test, type Page } from '@playwright/test'

let faults: string[]
test.beforeEach(({ page }) => {
  faults = []
  page.on('console', (m) => { if (m.type() === 'error') faults.push(m.text()) })
  page.on('pageerror', (e) => faults.push(e.message))
})
test.afterEach(async ({ page }) => {
  expect(faults).toEqual([])
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 'page is too wide').toBeLessThanOrEqual(0)
  await expect(page.locator('body')).not.toContainText(/NaN|undefined|\[object/)
})

/** Drag from the player's own dot by a few metres on the 76 by 52 map. */
async function draw(page: Page, dx: number, dy: number) {
  const map = page.locator('svg.map.drawing')
  await map.scrollIntoViewIfNeeded()
  const box = (await map.boundingBox())!
  const dot = (await map.locator('text', { hasText: /^You$/ }).boundingBox())!
  const [x, y] = [dot.x + dot.width / 2, dot.y + dot.height / 2]
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + (dx * box.width) / 76, y + (dy * box.width) / 76, { steps: 10 })
  await page.mouse.up()
}
const lock = (page: Page) => page.getByRole('button', { name: 'Lock my arrow' })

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
  await expect(page.getByRole('heading', { name: /5 people, \d plans?\./ })).toBeVisible()
  await page.getByRole('button', { name: 'Change the words' }).click()
  await page.getByRole('button', { name: 'Try it on a similar round' }).click()
  await answerAllFive(page, 'The corner')
  await page.getByRole('button', { name: 'Put both side by side' }).click()
  await expect(page.getByRole('heading', { name: 'First words' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'New words' })).toBeVisible()
  await page.getByRole('button', { name: 'Write the last line' }).click()
  const open = page.getByLabel(/Leave this open/)
  if (await open.count()) await open.check()
  await page.getByRole('button', { name: 'Make the card' }).click()
  await expect(page.getByRole('row', { name: /After \d+ of \d+ rounds/ })).toBeVisible()
})

test('the words come before the map, and the map before the lock button', async ({ page }, info) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Draw what you would do' }).click()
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
  await expect(page.locator('svg.map.drawing')).toHaveCSS('touch-action', 'none')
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
  await page.goto('/together')
  await page.getByLabel('One sentence for tomorrow').fill('Seat 1 clears it.')
  await page.getByRole('button', { name: 'Lock the words and send them' }).click()
  await page.getByLabel(/No drawing/).selectOption({ index: 1 })
  await lock(page).click()
  await expect(page.getByText('Which word did you act on?')).toBeVisible()
  await expect(page.getByLabel('Big screen').locator('[data-arrow]')).toHaveCount(0)
  await page.getByRole('button', { name: 'Seat 2' }).click()
  await expect(page.locator('[data-arrow]')).toHaveCount(0)
  await page.getByRole('button', { name: 'Show it with 1 of 5' }).click()
  await expect(page.getByLabel('Big screen').locator('[data-arrow]')).toHaveCount(1)
  await expect(page.getByLabel('Coach screen')).toContainText('1 person, 1 plan.')
})

test('every habit filter gives counts with dates, or says there is nothing', async ({ page }) => {
  await page.goto('/habits')
  const filters = page.locator('main select')
  await expect(filters).toHaveCount(6)
  let seen = 0
  for (let i = 0; i < 6; i++) {
    const values = await filters.nth(i).locator('option').evaluateAll((all) => all.map((o) => (o as HTMLOptionElement).value).filter(Boolean))
    for (const value of values) {
      await filters.nth(i).selectOption(value)
      await expect(page.locator('main')).toContainText(/\d+ of \d+ rounds/)
      await expect(page.locator('main')).toContainText(/\d{4} to \w+ \d+, \d{4}/)
      seen++
    }
    await filters.nth(i).selectOption('')
  }
  expect(seen).toBeGreaterThan(6)
  await page.goto('/habits?team=Nobody')
  await expect(page.getByText('No matches in the data for these filters.')).toBeVisible()
  await page.getByRole('button', { name: 'Clear the filters' }).click()
  await expect(page.locator('main')).toContainText(/\d+ of \d+ rounds/)
})

test('with reduced motion the finished picture shows at once', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await page.getByRole('button', { name: 'Draw what you would do' }).click()
  await answerAllFive(page, 'The corner')
  await expect(page.getByRole('heading', { name: /5 people/ })).toBeVisible({ timeout: 300 })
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

for (const path of ['/how', '/nowhere']) test(`${path} opens`, async ({ page }) => {
  await page.goto(path)
  await expect(page.locator('h1')).toBeVisible()
})
