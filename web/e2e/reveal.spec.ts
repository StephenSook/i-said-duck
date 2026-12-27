import { expect, test, type Page } from '@playwright/test'
import { fits, lock, pick, press } from './help.ts'

test.use({ reducedMotion: 'reduce' })

async function reveal(page: Page, place?: string) {
  if (place) {
    await pick(page, place)
    await page.getByLabel(/Use an ability/).selectOption('Drone')
    if (place === 'Far shed') await page.getByLabel(/Where on your path/).fill('0.5')
  } else await press(page, 'Stay here')
  await lock(page).click()
  await press(page, 'Show it with 1 of 5')
  await expect(page.getByRole('button', { name: 'Finish with these words' })).toBeVisible()
}

async function begin(page: Page, words?: string) {
  await page.goto('/')
  if (words) {
    await press(page, 'Use my words')
    await page.getByLabel('Your sentence').fill(words)
  }
  await press(page, 'Draw what you would do')
}

async function retry(page: Page, words: string, again = false) {
  await press(page, again ? 'Change the words again' : 'Change the words')
  await page.getByLabel('New sentence').fill(words)
  await press(page, 'Try it on a similar round')
  await reveal(page)
  await press(page, 'Put both side by side')
}

test('Go, Go, Wait compares the same Pondside round again', async ({ page }) => {
  await begin(page, 'Go')
  await reveal(page)
  await expect(page).toHaveURL(/round=pond-1/)
  await retry(page, 'Go')
  await expect(page).toHaveURL(/round=pond-2/)
  await retry(page, 'Wait', true)
  await expect(page).toHaveURL(/round=pond-1/)
  await expect(page.locator('main')).not.toContainText('similar rounds')
  await expect(page.locator('main')).toContainText('same round again')
  await fits(page)
})

test('the sixth single answer leaves only the last line', async ({ page }) => {
  await begin(page)
  await reveal(page)
  for (let n = 2; n <= 6; n++) await retry(page, 'Go ' + n, n > 2)
  await expect(page.getByText('That was the last round.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Change the words again' })).toHaveCount(0)
  await press(page, 'Write the last line')
  await expect(page.getByRole('button', { name: 'Make the card' })).toBeVisible()
})

test('a stationary seat leaves the spot open until the check ends', async ({ page }) => {
  await begin(page)
  await reveal(page)
  await press(page, 'Play it back')
  for (const [second, status] of [['17.9', 'Open'], ['18', 'After the check'], ['18.1', 'After the check'], ['19', 'After the check']] as const) {
    await page.getByLabel(/^Second/).fill(second)
    await expect(page.locator('[data-spot] text').first()).toHaveText(status)
  }
})

test('the coach resolves two seat names before anyone gets a job', async ({ page }) => {
  await begin(page)
  await reveal(page, 'The corner')
  await press(page, 'Finish with these words')
  await page.getByLabel('Who checks it?').fill('Seat 1 after seat 2 calls')
  await press(page, 'Make the card')
  await expect(page.getByLabel('Which seat?')).toHaveValue('')
  await page.getByLabel('Which seat?').selectOption('Seat 1')
  await press(page, 'Make the card')
  const lines = page.locator('.print section li')
  await expect(lines).toHaveCount(5)
  await expect(lines.filter({ hasText: 'This is your job.' })).toHaveCount(1)
  await expect(lines.first()).toContainText('This is your job.')
})

test('an uncertain positive needs a coach choice that prints with the card', async ({ page }) => {
  await begin(page)
  await reveal(page, 'Far shed')
  await expect(page.locator('main')).toContainText('Too close to call')
  await expect(page.locator('main')).toContainText('we do not score it')
  const reading = await page.evaluate(() => JSON.parse(sessionStorage['duck-step-' + history.state.usr.step]).room.shown[0].reading)
  expect(reading).toMatchObject({ sure: false, goalsMet: [true] })
  await press(page, 'Finish with these words')
  await press(page, 'Make the card')
  await expect(page.getByLabel('Which seat?')).toHaveValue('')
  await page.getByLabel('Which seat?').selectOption('Seat 3')
  await press(page, 'Make the card')
  await expect(page.locator('.print')).toContainText('The coach chose Seat 3. The drawing did not settle it.')
  await expect(page.locator('.print section li').nth(2)).toContainText('This is your job.')
  await fits(page)
  await page.emulateMedia({ media: 'print' })
  await expect(page.getByText(/The coach chose Seat 3/)).toBeVisible()
})

test('the coach can also leave an uncertain job open', async ({ page }) => {
  await begin(page)
  await reveal(page, 'Far shed')
  await press(page, 'Finish with these words')
  await page.getByLabel('Leave this open on purpose.').check()
  await press(page, 'Make the card')
  await expect(page.locator('.print')).toContainText('The coach left the job open. The drawing did not settle it.')
  await expect(page.locator('.print')).not.toContainText('This is your job.')
})

test('a retired habit starts fresh once and explains why', async ({ page }) => {
  await begin(page)
  await reveal(page)
  await page.evaluate(() => {
    const key = 'duck-step-' + history.state.usr.step
    const saved = JSON.parse(sessionStorage[key])
    saved.room.shown[0].notes.habitId = 'retired'
    sessionStorage.setItem(key, JSON.stringify(saved))
  })
  await page.reload()
  const draw = page.getByRole('button', { name: 'Draw what you would do' })
  await expect(draw).toBeVisible()
  await expect(page.locator('main')).toContainText('started a new practice')
  await page.reload()
  await expect(draw).toBeVisible()
  await expect(page.locator('main')).not.toContainText('started a new practice')
  await press(page, 'Draw what you would do')
  await expect(lock(page)).toBeVisible()
})
