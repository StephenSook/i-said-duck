import { expect, test, type Page } from '@playwright/test'
import { answerAllFive, draw, enter, fits, lock, pick, press } from './help.ts'

test.use({ reducedMotion: 'reduce' })

for (const name of ['Draw what you would do', 'Play the example', 'Use my words']) {
  test(`keeps focus on ${name} when the map moves`, async ({ page }) => {
    await page.goto('/')
    await page.waitForFunction(() => !('duckDraft' in window))
    const button = page.getByRole('button', { name, exact: true })
    for (const width of [320, 390, 768, 1366]) {
      await page.setViewportSize({ width, height: 760 })
      await expect(page.locator('.start-say .main-button')).toBeVisible()
      await button.focus()
      for (const height of [1000, 760]) {
        await page.setViewportSize({ width, height })
        const after = width < 1024 && height === 1000
        await expect(page.locator(after ? '.start-side .main-button' : '.start-say .main-button')).toBeVisible()
        await expect(button).toBeFocused()
        expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(48)
      }
    }
  })
}

const start = async (page: Page) => {
  await page.goto('/')
  await press(page, 'Draw what you would do')
}

test('a draft fetches the result map in advance and can draw while it waits', async ({ page, context }) => {
  // A typed draft has no idle example to fetch the picture for us.
  await page.addInitScript(() => { window.duckDraft = { id: 'draft', text: 'Go to the corner.', picked: [0] } })
  const curves = '**/assets/curve-*.js'
  let send = () => {}
  const held = new Promise<void>(done => { send = done })
  await page.route(curves, async route => { await held; await route.continue() })
  const requested = page.waitForRequest(curves)
  await page.goto('/', { waitUntil: 'domcontentloaded' })
  await expect(page.getByLabel('Your sentence')).toHaveValue('Go to the corner.')
  await requested
  await enter(page.locator('.main-button'))
  await expect(page.locator('.solo')).toBeFocused()
  await pick(page, 'The corner')
  await expect(page.locator('.drawing [data-arrow]')).toBeVisible()
  const ready = page.waitForResponse(curves)
  send()
  expect((await ready).ok()).toBe(true)
  await page.waitForLoadState('networkidle')
  await context.setOffline(true)
  await enter(lock(page))
  await enter(page.getByRole('button', { name: 'Show it with 1 of 5' }))
  await expect(page.locator('.reveal-map [data-arrow]')).toHaveCount(1)
})

test('the pitch and first action fit above the footer', async ({ page }) => {
  await page.goto('/')
  for (const [width, height] of [[390, 844], [1440, 900]] as const) {
    await page.setViewportSize({ width, height })
    await page.evaluate(() => document.fonts.ready)
    await expect(page.locator('h1 + p')).toHaveText(/VALORANT coaches.*one sentence.*five players draw.*plans/i)
    await expect(page.locator('.main-button')).toBeInViewport({ ratio: 1 })
    expect(await page.locator('.page-first').evaluate(e => e.clientHeight)).toBeLessThanOrEqual(height)
    await fits(page)
  }
})

test('the coach and her wires never cover the pitch', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => document.fonts.ready)
  for (const width of [390, 768, 1024, 1200, 1366, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 })
    const words = page.locator('.start-about')
    const style = await page.addStyleTag({ content: 'body, body * { background: #fff !important; }' })
    const both = await words.screenshot()
    const hide = await page.addStyleTag({ content: '.start svg { visibility: hidden !important; }' })
    expect(both.equals(await words.screenshot()), `${width} wide`).toBe(true)
    for (const tag of [style, hide]) await tag.evaluate(e => (e as Element).remove())
  }
})

test('on a phone, "Nobody moved." stays clear of the line above it', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await start(page)
  await answerAllFive(page, Array(5).fill('stay'))
  const tag = (await page.getByText('All five are you', { exact: true }).boundingBox())!
  const word = (await page.locator('.reveal .big-word').first().boundingBox())!
  expect(word.y).toBeGreaterThanOrEqual(tag.y + tag.height - 6)
})

test('lock stays below the map on each seat, even during hints', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await start(page)
  for (let seat = 1; seat <= 5; seat++) {
    await expect(page.getByRole('heading', { name: `Seat ${seat} of 5` })).toBeVisible()
    await expect(lock(page)).toBeInViewport({ ratio: 1 })
    await draw(page, 3, 0)
    const map = (await page.locator('.drawing').boundingBox())!
    expect((await lock(page).boundingBox())!.y).toBeGreaterThanOrEqual(map.y + map.height)
    await expect(lock(page)).toBeInViewport({ ratio: 1 })
    await lock(page).click()
  }
})

test('the next try fits on a laptop and the second round is a new look', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 })
  await start(page)
  await answerAllFive(page, Array(5).fill('The corner'))
  await press(page, 'Change the words')
  const again = page.getByRole('button', { name: 'Try it on a similar round' })
  await expect(again).toBeInViewport({ ratio: 1 })
  await expect(page.getByLabel('New sentence')).toHaveValue(/^Seat 4, clear/)
  await expect(page.getByRole('radio', { name: 'Say who' })).toBeChecked()
  await page.getByLabel('Seat to name').selectOption({ label: 'Seat 2' })
  await expect(page.getByLabel('New sentence')).toHaveValue(/^Seat 2, clear/)
  await again.click()
  await answerAllFive(page, Array(5).fill('stay'))
  await expect(page.locator('.reveal')).toContainText('Nobody moved.')
  await expect(page.locator('.reveal')).not.toContainText('Your first look in this session.')
})

test('keyboard focus moves without outlining a heading', async ({ page }) => {
  await page.goto('/')
  await enter(page.locator('.main-button'))
  await expect(page.locator('.solo')).toBeFocused()
  await expect(page.locator('h1')).toHaveCSS('outline-style', 'none')
  await pick(page, 'The corner')
  await page.getByLabel(/Use an ability/).selectOption('Drone')
  await enter(lock(page))
  await enter(page.getByRole('button', { name: 'Show it with 1 of 5' }))
  await expect(page.locator('h1')).toBeFocused()
  await expect(page.locator('h1')).toHaveCSS('outline-style', 'none')
  const help = page.locator('summary').filter({ hasText: 'What counts as one plan?' })
  await help.focus()
  await expect(help).toHaveCSS('outline-style', 'solid')
  await enter(help)
  await expect(page.locator('.reveal details[open]')).toContainText('way in')
  await expect(page.locator('.reveal details[open]')).toContainText('Different places can be right. What counts is that somebody takes the job.')
  for (const width of [320, 390, 768, 1366]) {
    await page.setViewportSize({ width, height: 844 })
    await expect(page.getByRole('heading', { name: 'Seat 1 has the job.', exact: true })).toBeVisible()
    await expect(page.locator('.reveal-said > p').first()).toHaveText('1 arrow, 1 plan.')
    await fits(page)
  }
})

test('all named destinations, including extra plans, are on the map', async ({ page }) => {
  await start(page)
  const places = ['The corner', 'Back yard', 'Middle gap', 'Home wall', 'Garden']
  await answerAllFive(page, places)
  await expect(page.locator('.plans tbody tr')).toHaveCount(5)
  for (const width of [320, 390, 768, 1366]) {
    await page.setViewportSize({ width, height: 900 })
    for (const place of places) {
      await expect(page.locator('.reveal-said')).toContainText(place)
      await expect(page.locator('.reveal-map svg').getByText(place, { exact: true })).toBeVisible()
    }
    await fits(page)
  }
})

test('the page of five locked arrows keeps its height when its picture comes late', async ({ page }) => {
  let send = () => {}
  const held = new Promise<void>(done => { send = done })
  await page.route('**/assets/Figures-*.js', async route => { await held; await route.continue() })
  await page.goto('/?habit=teapots-courtyard-defence-turret')
  await page.getByLabel('Pass between five players').check()
  await enter(page.locator('.main-button'))
  await answerAllFive(page, Array(5).fill('stay'), enter)
  await expect(page.getByRole('button', { name: 'Show all five' })).toBeVisible()
  await expect(page.locator('.five svg')).toHaveCount(0)
  const height = () => page.evaluate(() => document.documentElement.scrollHeight)
  const before = await height()
  send()
  await expect(page.locator('.five svg').first()).toBeVisible()
  expect(await height()).toBe(before)
})
