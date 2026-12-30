import { expect, test, type Locator, type Page } from '@playwright/test'
import { answerAllFive, lock, openTabs, pick, press, sayWhy } from './help.ts'

const KEYS = 'abcdefghijklmnopqrstuvwxyz0123456789 '
const ARROWS = ['ArrowLeft', 'ArrowUp', 'ArrowRight', 'ArrowDown']
const SENTENCE = 'Somebody clear the alarm box before we go in.'

async function typeKeys(page: Page, field: Locator) {
  const url = page.url()
  const heading = (await page.locator('main h1').first().textContent())!.replace(/\s+/g, ' ').trim()
  await field.fill('')
  await field.pressSequentially(KEYS)
  for (const key of ARROWS) await field.press(key)
  await expect(field).toHaveValue(KEYS)
  await expect(field).toBeFocused()
  expect(page.url()).toBe(url)
  await expect(page.locator('main h1').first()).toHaveText(heading)
}

async function soloRound(page: Page) {
  await answerAllFive(page, ['stay'])
  await pick(page, 'The corner')
  await page.getByLabel('Use an ability?').selectOption('Drone')
  await lock(page).click()
  for (const seat of [3, 4, 5]) {
    await expect(page.getByRole('heading', { name: `Seat ${seat} of 5` })).toBeVisible()
    await press(page, 'Stay here')
    await lock(page).click()
  }
  await press(page, 'Skip')
}

async function roomRound(coach: Page, player: Page) {
  await pick(player, 'The corner')
  await player.getByLabel(/Use an ability/).selectOption('Drone')
  await lock(player).click()
  await sayWhy(player, 'clear')
  await coach.clock.fastForward(31_000)
  await press(coach, 'Show it with 1 of 5')
}

test('letters and arrow keys stay in every solo coach text field', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.goto('/')
  await page.getByRole('button', { name: 'Use my words' }).evaluate(button => (button as HTMLButtonElement).click())
  await expect(page.locator('.start')).toHaveClass(/opens/)
  const first = page.getByLabel('Your sentence')
  await typeKeys(page, first)
  await expect(page.locator('.start')).toHaveClass(/opens/)
  await first.fill(SENTENCE)
  await page.getByLabel(/One person clears/).check()
  await press(page, 'Draw what you would do')
  await soloRound(page)

  await press(page, 'Change the words')
  const rewrite = page.getByLabel('New sentence')
  await typeKeys(page, rewrite)
  await rewrite.fill(SENTENCE + ' again.')
  await press(page, 'Try it on a similar round')
  await soloRound(page)

  await press(page, /Write the last line|Finish with these words/)
  const fields = page.locator('input.field:not([readonly])')
  const count = await fields.count()
  expect(count).toBeGreaterThan(0)
  for (let i = 0; i < count; i++) await typeKeys(page, fields.nth(i))
})

test('letters and arrow keys stay in every room coach text field', async ({ context }) => {
  const { coach, players: [player] } = await openTabs(context, { seats: 1, big: false })
  await coach.clock.install()
  await coach.reload()
  await press(coach, 'Write the sentence')
  const first = coach.getByLabel('One sentence for tomorrow')
  await typeKeys(coach, first)
  await first.fill(SENTENCE)
  await coach.getByLabel(/One person clears/).check()
  await press(coach, /Lock the words/)
  await roomRound(coach, player!)

  await press(coach, 'Change the words')
  const rewrite = coach.getByLabel('New sentence')
  await typeKeys(coach, rewrite)
  await rewrite.fill(SENTENCE + ' again.')
  await press(coach, 'Try it on a similar round')
  await roomRound(coach, player!)

  await press(coach, /Write the last line|Finish with these words/)
  const fields = coach.locator('input.field:not([readonly])')
  const count = await fields.count()
  expect(count).toBeGreaterThan(0)
  for (let i = 0; i < count; i++) await typeKeys(coach, fields.nth(i))
})