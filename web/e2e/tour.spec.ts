import { expect, test, type Page } from '@playwright/test'
import { enter, fits, lock, pick, tab, watch } from './help.ts'

const bar = (page: Page) => page.getByRole('region', { name: 'Practice tour' })
const control = (page: Page, name: string) => bar(page).getByRole('button', { name, exact: true })
const storage = (page: Page) => page.evaluate(() => [{ ...sessionStorage }, { ...localStorage }])

// The clock is held, but the page's files load in real time. Move on only when none is on its way.
async function play(page: Page, ms: number) {
  let open = 0
  const more = () => { open++ }
  const less = () => { open-- }
  page.on('request', more).on('requestfinished', less).on('requestfailed', less)
  for (let left = ms; left > 0; left -= 250) {
    await page.clock.runFor(Math.min(left, 250))
    await expect.poll(() => open, { intervals: [10] }).toBeLessThanOrEqual(0)
  }
  page.off('request', more).off('requestfinished', less).off('requestfailed', less)
}

async function start(page: Page, reduced = false) {
  await page.emulateMedia({ reducedMotion: reduced ? 'reduce' : 'no-preference' })
  await page.clock.install({ time: 1000 })
  await page.clock.pauseAt(10_000)
  await page.goto('/#tour', { waitUntil: 'networkidle' })
  // React shows a page that waited for its file only when time passes.
  await play(page, 500)
  await expect(bar(page)).toContainText('Example answers')
  await expect(bar(page)).toContainText('made-up rounds')
  await expect(page.locator('.sentence')).toContainText('Somebody clear the alarm box')
}

async function card(page: Page) {
  await expect(page.locator('.print')).toBeVisible()
  await expect(page.locator('.print')).toContainText('Seat 2')
  await expect(bar(page).getByRole('link', { name: 'Try it yourself' })).toHaveAttribute('href', '/')
  await expect(bar(page).getByRole('link', { name: 'Open a coach room' })).toHaveAttribute('href', '/coach')
  await expect(bar(page).getByRole('link', { name: 'See the habit map' })).toHaveAttribute('href', '/habits')
}

test('the whole tour plays on the practice screens in about a minute', async ({ page }, info) => {
  const faults = watch(page)
  if (info.project.name === 'small-phone') await page.setViewportSize({ width: 320, height: 568 })
  await start(page)
  const pause = control(page, 'Pause')
  await pause.focus()
  const checks = [
    [0, '.sentence'], [9, 'svg.drawing'], [21, '.reveal-card'], [28, 'textarea'],
    [37, 'svg.drawing'], [46, '.reveal-card'], [51, 'section:has(.compare-words) svg.map'], [61, 'input[id$="-skipIf"]'], [74, '.print'],
  ] as const
  let time = 0
  const lines = new Set<string>()
  const updates = await bar(page).getByRole('status').evaluateHandle(el => {
    const changes = [el.textContent]
    new MutationObserver(() => changes.push(el.textContent)).observe(el, { childList: true, characterData: true, subtree: true })
    return changes
  })
  for (const [at, selector] of checks) {
    await play(page, (at - time) * 1000)
    time = at
    const target = page.locator(selector).first()
    await expect(target).toBeInViewport()
    await expect(bar(page)).toBeInViewport({ ratio: 1 })
    const sizes = await bar(page).locator('button, a').evaluateAll(els => els.map(el => el.getBoundingClientRect().height))
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(48)
    const line = await bar(page).getByRole('status').innerText()
    expect(line.split(/\s+/).length).toBeLessThanOrEqual(12)
    lines.add(line)
    if (at < 74) await expect(pause).toBeFocused()
    if (selector === '.reveal-card') await expect(page.locator('.reveal-map [data-arrow]')).toHaveCount(5)
    if (selector === 'textarea') await expect(target).toHaveValue(/Seat 2, clear/)
    if (selector.includes('compare-words')) {
      await expect(page.locator(selector)).toHaveCount(2)
      await expect(page.locator('section:has(.compare-words)').first()).toContainText('5 plans')
      await expect(page.locator('section:has(.compare-words)').last()).toContainText('2 plans')
    }
    await fits(page)
  }
  expect(lines.size).toBe(9)
  expect(await updates.jsonValue()).toEqual([...lines])
  await card(page)
  for (const width of [320, 390, 768, 1366]) {
    await page.setViewportSize({ width, height: 768 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth), `tour is too wide at ${width}`).toBeLessThanOrEqual(width)
    const sizes = await bar(page).locator('button, a').evaluateAll(els => els.map(el => el.getBoundingClientRect().height))
    expect(Math.min(...sizes), `tour controls are too small at ${width}`).toBeGreaterThanOrEqual(48)
  }
  expect(await storage(page)).toEqual([{}, {}])
  await bar(page).getByRole('link', { name: 'See the habit map' }).click()
  await expect(page).toHaveURL('/habits')
  await expect(page).toHaveTitle('Habit map | I Said Duck')
  await expect(page.locator('[data-seen="habit"]')).toBeVisible()
  expect(faults).toEqual([])
})

test('a tap, a key and a wheel pause the round, then I can take over', async ({ page }, info) => {
  await start(page)
  await play(page, 7200)
  const place = page.getByLabel(/No drawing/)
  await expect(place).toHaveValue('Middle gap')
  const map = page.locator('svg.drawing')
  if (info.project.use.hasTouch) await map.tap()
  else await map.click()
  await expect(control(page, 'Resume')).toBeVisible()
  await play(page, 15_000)
  await expect(page.getByRole('heading', { name: 'Seat 1 of 5' })).toBeVisible()
  await control(page, 'Resume').click()
  await map.hover()
  await page.mouse.wheel(0, 80)
  await expect(control(page, 'Resume')).toBeVisible()
  await control(page, 'Resume').click()
  await page.locator('.solo').focus()
  await page.keyboard.press('Escape')
  await expect(control(page, 'Resume')).toBeVisible()
  await control(page, 'Stop and try it').click()
  await expect(bar(page)).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Seat 1 of 5' })).toBeFocused()
  await pick(page, 'Garden')
  await lock(page).click()
  await play(page, 75_000)
  await expect(page.getByRole('heading', { name: 'Seat 2 of 5' })).toBeVisible()
})

test('reduced motion waits for Next at every step by keyboard', async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 1024 })
  await start(page, true)
  const next = control(page, 'Next')
  await tab(page, next)
  for (let i = 1; i < 9; i++) {
    const line = bar(page).getByRole('status')
    const before = await line.innerText()
    await page.clock.fastForward(90_000)
    await expect(line).toHaveText(before)
    await expect(next).toBeFocused()
    await enter(next)
    await expect(line).not.toHaveText(before)
  }
  await expect(bar(page).getByRole('link', { name: 'Try it yourself' })).toBeFocused()
  await card(page)
  expect(await storage(page)).toEqual([{}, {}])
})

test('a missing action stops the tour without pressing its neighbour', async ({ page }) => {
  await start(page)
  await page.locator('.main-button').evaluate(el => { (el as HTMLElement).style.visibility = 'hidden' })
  await play(page, 17_000)
  await expect(page.getByRole('alert')).toContainText('The tour stopped')
  await expect(page.locator('textarea')).toHaveCount(0)
  await page.getByRole('button', { name: 'Use my words' }).click()
  await play(page, 500)
  await expect(page.locator('textarea')).toBeVisible()
})

test('a slow connection does not end the tour', async ({ page }) => {
  let held = 0
  await start(page)
  await page.route('**/assets/*.js', async route => {
    held++
    // The clock moves 7 seconds while this file is on its way.
    await page.clock.runFor(7_000)
    await route.continue()
  })
  await play(page, 24_000)
  expect(held).toBeGreaterThan(0)
  await expect(page.getByRole('alert')).toHaveCount(0)
  await expect(bar(page).getByRole('status')).not.toHaveText('The coach asks somebody to clear the alarm box.')
})

test('the start link skips a blank opening and Pause lets me step once', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.clock.install({ time: 1000 })
  await page.clock.pauseAt(10_000)
  await page.goto('/')
  const before = await storage(page)
  await page.getByRole('link', { name: /Watch the whole round/ }).click()
  await play(page, 500)
  // This link stands at the end of the page. The tour starts at its top.
  await expect(bar(page)).toBeInViewport({ ratio: 1 })
  await expect(page.locator('.sentence')).toBeInViewport({ ratio: 1 })
  await control(page, 'Pause').click()
  await control(page, 'Next').click()
  await expect(page.getByLabel(/No drawing/)).toHaveValue('Middle gap')
  await play(page, 80_000)
  await expect(page.getByRole('heading', { name: 'Seat 1 of 5' })).toBeVisible()
  expect(await storage(page)).toEqual(before)
})

for (const width of [320, 1366]) test('the example leads to the whole round at ' + width, async ({ page }) => {
  await page.setViewportSize({ width, height: width === 320 ? 568 : 768 })
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.clock.install({ time: 1000 })
  await page.clock.pauseAt(10_000)
  await page.goto('/')
  await page.getByRole('button', { name: 'Play the example' }).click()
  await play(page, 15_000)
  const link = page.getByRole('dialog', { name: 'Example' }).getByRole('link', { name: 'Watch the whole round' })
  await expect(link).toBeInViewport({ ratio: 1 })
  await fits(page)
  await link.click()
  await play(page, 500)
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(bar(page)).toBeInViewport({ ratio: 1 })
  await expect(page.locator('.sentence')).toBeInViewport({ ratio: 1 })
  expect(await page.evaluate(() => scrollY)).toBe(0)
})

test('an open round needs permission and survives the tour', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.clock.install({ time: 1000 })
  await page.clock.pauseAt(10_000)
  await page.goto('/')
  const link = page.getByRole('link', { name: /Watch the whole round/ })
  await expect(link).toHaveAttribute('href', '/#tour')
  await page.locator('.main-button').click()
  await pick(page, 'Garden')
  const before = await storage(page)
  await page.goto('/#tour')
  await play(page, 500)
  await expect(control(page, 'Start tour')).toBeVisible()
  // The page below is locked until she answers, so it must look locked.
  const round = page.locator('.tour-round')
  await expect(round).toHaveCSS('opacity', '0.5')
  await control(page, 'Start tour').click()
  await expect(control(page, 'Pause')).toBeVisible()
  await expect(round).toHaveCSS('opacity', '1')
  await play(page, 74_000)
  await card(page)
  expect(await storage(page)).toEqual(before)
  await page.goBack()
  await play(page, 500)
  await expect(page.getByLabel(/No drawing/)).toHaveValue('Garden')
})
