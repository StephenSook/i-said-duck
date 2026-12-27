import { expect, test, type Page } from '@playwright/test'
import habits from '../../content/made-up/habits.json' with { type: 'json' }
import { fits, lock, pick, press, tab, watch } from './help.ts'

test.use({ reducedMotion: 'reduce' })

async function widths(page: Page) {
  for (const width of [320, 390, 768, 1366]) {
    await page.setViewportSize({ width, height: 844 })
    await fits(page)
  }
}

async function first(page: Page, wording: string) {
  await page.goto('/')
  await press(page, 'Use my words')
  await page.getByLabel('Your sentence').fill(wording)
  await press(page, 'Draw what you would do')
  await pick(page, 'The corner')
  await page.getByLabel(/Use an ability/).selectOption('Drone')
  await lock(page).click()
  await press(page, 'Show it with 1 of 5')
  await expect(page.getByRole('button', { name: 'Finish with these words' })).toBeVisible()
}

test('the retry opens after the saved reveal and compares only the arrows drawn', async ({ page }) => {
  const faults = watch(page)
  const wording = 'Check the box at the corner.'
  await first(page, wording)
  const shown = await page.evaluate(() => JSON.parse(sessionStorage['duck-step-' + history.state.usr.step]).room.shown[0])
  const habit = habits.habits.find(h => h.id === shown.notes.habitId)!
  expect(shown.scene.madeUp).toBe(true)
  const id = 'v'.repeat(22)
  const { scene, roundEndsAt, notes, sealHash } = shown
  const sealedAt = new Date(Date.UTC(2030, 1, 1, 12)).toISOString()
  const round = { id: shown.id, scene, roundEndsAt, notes, wording, sealHash, sealedAt }
  const { early, later, others } = habit
  const card = { who: 'Seat 1', withWhat: 'a drone', when: 'first', skipIf: 'their box is gone', leftOpen: false, early, later, others }
  const session = { id, savedAt: sealedAt, rounds: [{ ...shown, ...round, habit }], card, line: 'Seat 1 checks it with a drone, first. Skip it if their box is gone.' }
  const requests: string[] = []
  await page.route('**/api/sessions/**', route => {
    const req = route.request()
    requests.push(req.method())
    const json = req.method() === 'POST' ? { session, visitorToken: 't'.repeat(22), mine: req.postDataJSON().draft } : { id, round }
    return route.fulfill({ json })
  })
  await page.goto('/saved#' + id)
  await press(page, 'Seat 1')
  const retry = page.getByRole('button', { name: 'Try a similar round' })
  await expect(retry).toHaveCount(0)
  await press(page, 'Stay here')
  await lock(page).click()
  await tab(page, retry)
  await page.keyboard.press('Enter')
  const text = page.getByLabel('One sentence for tomorrow')
  await expect(text).toHaveValue(wording)
  await widths(page)
  await text.fill('Go to the shed.')
  await press(page, 'Draw what you would do')
  await expect(page.getByText('"Go to the shed."')).toBeVisible()
  await pick(page, 'Far shed')
  await lock(page).press('Enter')
  await press(page, 'Show it with 1 of 5')
  await expect(page.locator('main time')).toHaveCount(2)
  await expect(page.locator('main time').first()).toHaveText('Feb 1, 2030')
  await expect(page.locator('main time').last()).not.toHaveText('Feb 1, 2030')
  await expect(page.locator('main section').first().locator('[data-arrow]')).toHaveCount(1)
  await expect(page.locator('main section').last().locator('[data-arrow]')).toHaveCount(1)
  await expect(page.getByText('Seat 2: no answer.')).toHaveCount(2)
  await expect(page.getByText(/We cannot tell if the words helped/)).toBeVisible()
  await widths(page)
  expect(requests).toEqual(['GET', 'POST'])
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain('Go to the shed.')
  expect(faults).toEqual([])
})

test('the coach keeps the cue while fixing it and can erase one or all tried lines', async ({ page }) => {
  const faults = watch(page)
  await first(page, 'First words.')
  const words = 'Try the box again.'
  await first(page, words)
  await press(page, 'Finish with these words')
  const cue = page.getByLabel('Skip it if')
  for (const text of ['', words, 'We go first']) {
    await cue.fill(text)
    await press(page, 'Make the card')
    await expect(page.getByRole('alert')).toContainText('other team')
    await expect(cue).toHaveValue(text)
  }
  await cue.fill('their alarm box is gone')
  await press(page, 'Make the card')
  await expect(page.locator('.print')).toContainText('Skip it if their alarm box is gone.')
  await expect(page.locator('.counts li')).toHaveCount(3)
  await page.reload()
  const title = page.getByText('Sentences tried here', { exact: true })
  await expect(title).toBeVisible()
  await expect(page.locator('.round-row').first()).toBeHidden()
  await tab(page, title)
  await page.keyboard.press('Enter')
  const rows = page.locator('.round-row')
  await expect(rows).toHaveCount(2)
  await expect(rows.first()).toContainText(words)
  await widths(page)
  await rows.first().getByRole('button').press('Enter')
  await expect(rows).toHaveCount(1)
  await expect(rows.first()).toContainText('First words.')
  await press(page, 'Delete all sentences')
  await expect(page.getByText('No sentences saved here.')).toBeVisible()
  await page.reload()
  await title.press('Enter')
  await expect(rows).toHaveCount(0)
  expect(faults).toEqual([])
})
