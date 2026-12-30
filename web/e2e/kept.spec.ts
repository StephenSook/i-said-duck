// What a page keeps must belong to this practice, this room and this seat.
import { expect, test, type Page } from '@playwright/test'
import { answerAllFive, finish, lock, openTabs, pick, press, sayIt, sayWhy, watch } from './help.ts'

const FIVE = ['The corner', 'The corner', 'stay', 'Back yard', 'Low road']
const seat = (page: Page, n: number) => expect(page.getByRole('heading', { name: `Seat ${n} of 5` })).toBeVisible()

test('new words start with an empty map, and a reload keeps a half-made drawing', async ({ page }) => {
  const faults = watch(page)
  await page.goto('/')
  await press(page, 'Draw what you would do')
  await seat(page, 1)
  await pick(page, 'The corner')
  await page.reload()
  await expect(page.getByLabel(/No drawing/).locator('option:checked')).toHaveText('The corner')
  await lock(page).click()
  await seat(page, 2)
  await page.goBack()
  await press(page, 'Draw what you would do')
  await seat(page, 1)
  await expect(lock(page)).toBeDisabled()
  await expect(page.getByLabel(/No drawing/).locator('option:checked')).not.toHaveText('The corner')
  expect(faults).toEqual([])
})

test('after three rounds and a reload, Back still finds the first five arrows', async ({ page }) => {
  await page.goto('/')
  await press(page, 'Draw what you would do')
  let steps = -1 // Back presses from the last reveal to the first one
  for (let round = 1; round <= 3; round++) {
    await answerAllFive(page, FIVE)
    await expect(page.locator('[data-arrow]')).toHaveCount(5)
    if (round === 3) break
    if (round === 1) { await press(page, 'Change the words'); steps = 0 }
    else { await press(page, 'Put both side by side'); await press(page, 'Change the words again'); steps++ }
    await page.getByLabel('New sentence').fill(`Seat ${round}, clear the alarm box.`)
    await press(page, 'Try it on a similar round')
    steps += 3
  }
  await page.reload()
  for (let i = 0; i < steps; i++) await page.goBack()
  await expect(page.getByRole('heading', { name: /5 arrows/ })).toBeVisible()
  await expect(page.getByText('"Somebody clear the alarm box before we go in."').first()).toBeVisible()
  await expect(page.locator('[data-arrow]')).toHaveCount(5)
})

test('a round begun from the logo keeps its own Back and Forward', async ({ page }) => {
  await page.goto('/how')
  await page.getByRole('link', { name: 'I Said Duck, first page' }).press('Enter')
  await press(page, 'Draw what you would do')
  await seat(page, 1)
  await pick(page, 'The corner')
  await lock(page).click()
  await seat(page, 2)
  await page.goBack()
  await expect(page.getByRole('button', { name: 'Draw what you would do' })).toBeVisible()
  await page.goForward()
  await seat(page, 2)
})

test('a new room starts with no old words', async ({ context }) => {
  const { coach, players, faults } = await openTabs(context, { big: false })
  await sayIt(coach, 'Somebody clear the alarm box before we go in.')
  for (const page of players) { await pick(page, 'The corner'); await lock(page).click(); await sayWhy(page, 'clear') }
  await press(coach, 'Show all five')
  await press(coach, 'Finish with these words')
  await finish(coach)
  await press(coach, 'Open a new room')
  await press(coach, 'Write the sentence')
  await expect(coach.getByLabel('One sentence for tomorrow')).toHaveValue('')
  expect(faults).toEqual([])
})

test('a link to another seat, opened in the same tab, moves to that seat', async ({ context }) => {
  const { coach, players: [page], faults } = await openTabs(context, { seats: 1, big: false })
  const second = (await coach.locator('.doors li').nth(1).getByRole('link').getAttribute('href'))!
  for (let again = 0; again < 2; again++) {
    await page!.goto(second)
    await expect(page!.getByRole('heading', { name: 'You are seat 2' })).toBeVisible()
  }
  await page!.reload()
  await expect(page!.getByRole('heading', { name: 'You are seat 2' })).toBeVisible()
  expect(faults).toEqual([])
})

test('the page with every screen prints the card alone, on one page', async ({ page }, info) => {
  await page.goto('/together')
  await page.getByLabel('One sentence for tomorrow').fill('Somebody clear the alarm box.')
  await press(page, 'Lock the words and send them')
  await pick(page, 'The corner')
  await lock(page).click()
  await press(page, 'Show it with 1 of 5')
  await press(page, 'Finish with these words')
  await finish(page)
  await expect(page.getByLabel('Coach screen').locator('.print')).toBeVisible()
  await page.emulateMedia({ media: 'print' })
  await expect(page.getByLabel('Coach screen').locator('.print')).toBeVisible()
  await expect(page.getByLabel(/^Phone, seat/)).toBeHidden()
  await expect(page.getByLabel('Big screen')).toBeHidden()
  if (info.project.name !== 'laptop' || info.project.use.browserName !== 'chromium') return // PDF generation requires Chromium.
  const pdf = (await page.pdf({ format: 'Letter' })).toString('latin1')
  expect(pdf.match(/\/Type\s*\/Page[^s]/g)).toHaveLength(1)
})

test('a drawing kept before we chose the place of a tool still sends a drone to the spot', async ({ page }) => {
  await page.goto('/')
  await press(page, 'Draw what you would do')
  await seat(page, 1)
  await pick(page, 'The corner')
  await lock(page).click()
  await seat(page, 2)
  await pick(page, 'Top stairs')
  // The older page wrote the end of the path for everybody.
  expect(await page.evaluate(() => {
    let changed = 0
    for (const store of [localStorage, sessionStorage]) for (const key of Object.keys(store)) {
      const text = store.getItem(key)!
      if (!text.includes('"at":null')) continue
      store.setItem(key, text.replaceAll('"at":null', '"at":1').replaceAll(',"auto":true', ''))
      changed++
    }
    return changed
  })).toBeGreaterThan(0)
  await page.reload()
  await seat(page, 2)
  await expect(page.getByLabel(/No drawing/).locator('option:checked')).toHaveText('Top stairs')
  await page.getByLabel(/Use an ability/).selectOption('Drone')
  await expect(page.getByText(/Where on your path\?/)).toContainText('% of the way')
})

test('a chosen place for a tool stays through a reload and a change of mind', async ({ page }) => {
  await page.goto('/')
  await press(page, 'Draw what you would do')
  await seat(page, 1)
  await pick(page, 'The corner')
  await lock(page).click()
  await seat(page, 2)
  await pick(page, 'Top stairs')
  const tool = page.getByLabel(/Use an ability/)
  const where = page.getByLabel(/Where on your path\?/)
  await tool.selectOption('Drone')
  // The slider shows the place that will be sent, and not the nearest step.
  await expect(where).toHaveAttribute('step', 'any')
  const said = Number((await page.getByText(/Where on your path\?/).innerText()).match(/(\d+)%/)![1])
  expect(Math.round(Number(await where.inputValue()) * 100)).toBe(said)
  // The end is a choice too, when the player makes it.
  const again = async (said: string) => {
    await tool.selectOption('')
    await page.reload()
    await seat(page, 2)
    await tool.selectOption('Drone')
    await expect(page.getByText(/Where on your path\?/)).toContainText(said)
  }
  await again(said + '% of the way')
  // The first key press moves it, to the next step on that side.
  await where.press('ArrowLeft')
  const lower = Number(await where.inputValue()) * 100
  expect(lower).toBeLessThan(said)
  expect(lower % 5).toBeCloseTo(0)
  await where.press('ArrowRight')
  expect(Number(await where.inputValue()) * 100).toBeCloseTo(lower + 5)
  await where.fill('0.25')
  await expect(page.getByText(/Where on your path\?/)).toContainText('25% of the way')
  await again('25% of the way')
  await where.press('End')
  await again('At the end')
})
