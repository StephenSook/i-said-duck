import { expect, test, type Page } from '@playwright/test'
import { madeUp } from '../src/content.ts'
import { newRoom, roundOf } from '../src/local/setup.ts'
import { answerAllFive, enter, fits, lock, openTabs, press, sayIt } from './help.ts'

test.use({ reducedMotion: 'reduce' })

async function sizes(page: Page) {
  for (const width of [320, 390, 768, 1366]) {
    await page.setViewportSize({ width, height: 844 })
    await fits(page)
  }
}

async function one(page: Page) {
  await press(page, 'Stay here')
  await lock(page).click()
  await press(page, 'Show it with 1 of 5')
}

test('the same five holds meet the same marked answer in a new tab', async ({ page, context }) => {
  await page.goto('/')
  await press(page, 'Use my words')
  await page.getByLabel('Your sentence').fill('Save your abilities.')
  await page.getByLabel('One person clears').uncheck()
  await page.getByLabel('Nobody spends').check()
  await press(page, 'Draw what you would do')
  const play = async (tab: Page) => {
    await answerAllFive(tab, Array(5).fill('stay'))
    await press(tab, 'Finish with these words')
    await expect(tab.locator('form')).toContainText('Nobody uses an ability here')
  }
  await play(page)
  const friend = await context.newPage()
  await friend.goto(page.url())
  await play(friend)
})

async function correct(page: Page) {
  await press(page, 'Draw what you would do')
  await one(page)
  await press(page, 'I read it differently')
  await page.getByLabel('One seat', { exact: true }).check()
  await page.getByRole('radio', { name: 'Seat 1' }).check()
  await press(page, 'Use my reading')
  await press(page, 'Finish with these words')
}

test('Forward cannot bring back a card after the coach undoes the reading', async ({ page }) => {
  await page.goto('/')
  await correct(page)
  await press(page, 'Make the card')
  await expect(page.locator('.result-card')).toContainText('Seat 1 cleared it.')
  await page.goBack()
  await expect(page.getByRole('button', { name: 'Make the card' })).toBeVisible()
  await page.goBack()
  await press(page, 'Use our reading')
  await expect(page.getByRole('button', { name: 'I read it differently' })).toBeVisible()
  for (let i = 0; i < 2; i++) {
    await page.goForward()
    await expect(page.getByRole('button', { name: 'Draw what you would do' })).toBeVisible()
    await expect(page.locator('main')).not.toContainText('Seat 1 cleared it.')
  }
  await page.reload()
  await expect(page.getByRole('button', { name: 'Draw what you would do' })).toBeVisible()
})

test('the logo clears a shared laptop only after Start over', async ({ page }) => {
  await page.goto('/together')
  const words = page.getByLabel('One sentence for tomorrow')
  await words.fill('Watch the gate.')
  await press(page, /Lock the words/)
  await one(page)
  await expect(page.getByLabel('Big screen').locator('[data-arrow]')).toHaveCount(1)
  await enter(page.getByRole('link', { name: 'I Said Duck, first page' }))
  await enter(page.getByRole('dialog').getByRole('button', { name: 'Start over' }))
  await expect(page.getByRole('button', { name: 'Draw what you would do' })).toBeVisible()
  await page.goBack()
  await expect(words).toBeVisible()
  await expect(words).not.toHaveValue('Watch the gate.')
  await expect(page.locator('[data-arrow]')).toHaveCount(0)
})

test('the card keeps the open end of a drawn route', async ({ page }) => {
  await page.goto('/')
  await press(page, 'Draw what you would do')
  await enter(page.getByText('Edit the route'))
  await page.getByLabel('Across', { exact: true }).fill('4')
  await page.getByLabel('Down', { exact: true }).fill('17')
  await press(page, 'Add point')
  await enter(lock(page))
  await press(page, 'Show it with 1 of 5')
  await expect(page.locator('main')).toContainText('Open ground')
  await press(page, 'Finish with these words')
  await page.getByLabel(/Leave this open/).check()
  await press(page, 'Make the card')
  await expect(page.locator('.result-card section li').first()).toContainText('Go to open ground.')
})

test('a lost reply needs an explicit new drawing after a reload', async ({ page, context }) => {
  const room = newRoom(madeUp)
  room.now.wording = 'Wait by the gate.'
  room.now.sealHash = 'a'.repeat(64)
  const round = roundOf(room)
  expect(round.scene.madeUp).toBe(true)
  const id = 'v'.repeat(22)
  let posts = 0
  await page.route('**/api/sessions/**', route => {
    if (route.request().method() === 'GET') return route.fulfill({ json: { id, round } })
    posts++
    return route.abort()
  })
  await page.goto('/saved#' + id)
  await press(page, 'Seat 1')
  await press(page, 'Stay here')
  await context.setOffline(true)
  await enter(lock(page))
  await expect(page.getByRole('alert')).toContainText('Go online')
  expect(posts).toBe(0)
  await context.setOffline(false)
  await page.reload()
  await press(page, 'Seat 1')
  await expect(page.getByRole('button', { name: 'Stay here' })).toHaveAttribute('aria-pressed', 'true')
  await enter(lock(page))
  const redraw = page.getByRole('button', { name: 'Draw it again' })
  await expect(redraw).toBeVisible()
  await page.reload()
  await expect(page.locator('main')).toContainText('Your first arrow may have arrived too.')
  await expect(page.getByRole('button', { name: 'Seat 1' })).toHaveCount(0)
  expect(posts).toBe(1)
  await sizes(page)
  await enter(redraw)
  await press(page, 'Seat 1')
  await expect(lock(page)).toBeDisabled()
  expect(posts).toBe(1)
  await press(page, 'Stay here')
  await enter(lock(page))
  await expect(redraw).toBeVisible()
  expect(posts).toBe(2)
  // A stored visitor key can also come back with just the closed round.
  await page.evaluate(id => sessionStorage.setItem('duck-visit-' + id, JSON.stringify('k'.repeat(22))), id)
  await page.reload()
  await enter(redraw)
  await expect(page.getByRole('button', { name: 'Seat 1' })).toBeEnabled()
  expect(posts).toBe(2)
})

test('a full store warns on a card edit', async ({ page }) => {
  await page.goto('/')
  await press(page, 'Draw what you would do')
  await one(page)
  await press(page, 'Finish with these words')
  await page.evaluate(() => { Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError') } })
  await page.getByLabel(/Leave this open/).press('Space')
  await expect(page.getByRole('alert')).toContainText('Not saved')
  await sizes(page)
})

test('the downloaded picture has the plan on the card', async ({ page }) => {
  await page.goto('/?habit=swans-pondside-alarm')
  await press(page, 'Use my words')
  await expect(page.getByLabel('Everyone goes around')).toBeChecked()
  await page.getByLabel('Everyone goes around').press('Space')
  await page.getByLabel('One person clears').press('Space')
  await page.getByLabel('Your sentence').fill('Clear the alarm box.')
  await correct(page)
  await page.getByLabel('With what?').fill('a flash')
  await press(page, 'Make the card')
  const plan = page.locator('.result-card p').filter({ hasText: 'The plan was:' })
  await expect(plan).toContainText('a flash')
  const rows = await page.evaluateHandle(() => {
    const text: string[] = []
    const draw = CanvasRenderingContext2D.prototype.fillText
    CanvasRenderingContext2D.prototype.fillText = function (...args) {
      text.push(args[0])
      draw.apply(this, args)
    }
    return text
  })
  const download = page.waitForEvent('download')
  await press(page, 'Save as picture')
  expect(await (await download).failure()).toBeNull()
  expect((await rows.jsonValue()).join(' ')).toContain(await plan.innerText())
})

test('the coach can switch pairs and keep a different answer in a link', async ({ page }) => {
  await page.goto('/?habit=kettles-rooftops-defence-alarmbot')
  await expect(page.locator('.sentence')).toContainText('Somebody clear the alarmbot')
  await page.getByLabel('Way in').selectOption({ label: 'Chimney' })
  await expect(page.locator('.sentence')).toContainText('Go around the alarmbot')
  await expect(page.locator('main')).toContainText('There is time to go around it.')
  await sizes(page)
  await press(page, 'Use my words')
  await expect(page.getByLabel('Everyone goes around')).toBeChecked()
  await page.getByLabel('Everyone goes around').press('Space')
  await page.getByLabel('One person clears').press('Space')
  await page.getByLabel('Your sentence').fill('Clear it now.')
  await page.reload()
  await expect(page.getByLabel('One person clears')).toBeChecked()
  await page.locator('.main-button').press('Enter')
  await expect(page).toHaveURL(/round=roof-3.*goals=clear-with-ability/)
})

test('the Operator totals do not show Odin as a filter', async ({ page }) => {
  await page.goto('/habits?team=The+Geese&map=Pondside&side=defence&ability=Operator&weapon=Odin')
  const filters = page.getByRole('form', { name: 'Filters' })
  await expect(filters.getByLabel('Ability')).toHaveValue('Operator')
  await expect(filters.getByLabel('Starting weapon')).toHaveValue('')
  await expect(filters.getByLabel('Starting weapon')).toBeDisabled()
})

test('a seat taken after the words lock loses its code at once', async ({ context }) => {
  const { coach } = await openTabs(context, { seats: 0, big: false })
  await sayIt(coach, 'Wait by the gate.')
  await enter(coach.getByText('Seat codes', { exact: true }))
  await expect(coach.getByLabel('Code for Seat 1')).toBeVisible()
  const player = await context.newPage()
  await player.goto((await coach.locator('.doors a').first().getAttribute('href'))!)
  await expect(lock(player)).toBeVisible()
  await expect(coach.getByLabel('Seat 1 joined')).toBeVisible()
  await expect(coach.getByLabel('Code for Seat 1')).toHaveCount(0)
  await expect(coach.getByLabel('Code for Seat 2')).toBeVisible()
})
