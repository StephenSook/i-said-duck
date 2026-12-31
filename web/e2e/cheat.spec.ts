// Presses every button of "Try to cheat". Each cheat is stopped, and gets through when its one check is taken out.
import { expect, test, type Page } from '@playwright/test'
import { phoneLimit } from '../../scripts/check_size.ts'
import { TAB } from './help.ts'

const CHEATS = [
  { button: 'Peek', stopped: 'You hold 4 fingerprints and no arrow. No screen shows an arrow.', through: 'You hold 4 arrows while seat 5 is still drawing.' },
  { button: 'Change my arrow', stopped: '4 arrows. Seat 5: answer did not match.', through: 'Every other screen draws your new arrow.' },
  { button: 'Make up a lock', stopped: 'No arrow left any phone.', through: 'you hold 4 arrows while seat 5 is still drawing.' },
  { button: 'Drop out', stopped: '4 arrows. Seat 5: locked, not opened yet.', through: 'No screen shows any arrow' },
]
const story = (page: Page) => page.getByRole('region', { name: /^(Stopped|It got through|We cannot stop this)$/ })
const screens = (page: Page) => page.getByRole('list', { name: 'The six screens' }).getByRole('listitem')
/** The room server is off: every question to it fails. */
async function open(page: Page) {
  await page.route('**/api/**', (route) => route.abort())
  await page.goto('/cheat')
}

for (const { button, stopped, through } of CHEATS) {
  test(`${button} is stopped`, async ({ page }) => {
    await open(page)
    await page.getByRole('button', { name: button, exact: true }).click()
    await expect(story(page).getByRole('heading')).toHaveText('Stopped')
    await expect(story(page)).toContainText('You tried')
    await expect(story(page)).toContainText('What stopped it')
    await expect(story(page)).toContainText(stopped)
    await expect(screens(page)).toHaveCount(6)
  })

  test(`${button} gets through when its check is taken out`, async ({ page }) => {
    await page.addInitScript(() => { window.duckUnchecked = true })
    await open(page)
    await page.getByRole('button', { name: button, exact: true }).click()
    await expect(story(page).getByRole('heading')).toHaveText('It got through')
    await expect(story(page)).toContainText('Nothing stopped it.')
    await expect(story(page)).toContainText(through)
  })
}

test('one cheat cannot be stopped, and the page says so', async ({ page }) => {
  await open(page)
  await page.getByRole('button', { name: 'Call an arrow late' }).click()
  await expect(story(page).getByRole('heading')).toHaveText('We cannot stop this')
  await expect(story(page)).toContainText('Seat 3: opened late.')
  await expect(screens(page).filter({ hasText: 'Seat 3: opened late.' })).toHaveCount(5)
})

test('every button works by keyboard with reduced motion, and nothing is wider than the screen', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const faults: string[] = []
  page.on('pageerror', (e) => faults.push(e.message))
  await open(page)
  const buttons = page.getByRole('group', { name: 'Ways to cheat' }).getByRole('button')
  await expect(buttons).toHaveCount(5)
  await buttons.first().focus()
  for (let i = 0; i < 5; i++) {
    await page.keyboard.press(i % 2 ? 'Space' : 'Enter')
    await expect(buttons.nth(i)).toHaveAttribute('aria-pressed', 'true')
    await expect(story(page)).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
    await page.keyboard.press(TAB)
  }
  expect(await page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running').length)).toBe(0)
  expect(faults).toEqual([])
})

test('the first page does not ask for the game', async ({ page }) => {
  const asked: string[] = []
  page.on('request', (r) => asked.push(r.url()))
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  expect(asked.filter((url) => /Peek|Cheat|duck_cheat/.test(url))).toEqual([])
})

test('leaving while the game still loads drops the round', async ({ page }) => {
  let send = () => {}
  const held = new Promise<void>((done) => { send = done })
  await page.route('**/duck_cheat*.wasm', async (route) => { await held; await route.continue() })
  // The page asks for this when it starts a round, so the test hears it.
  await page.addInitScript(() => {
    Object.defineProperty(window, 'duckUnchecked', { get: () => { document.documentElement.dataset.ran = 'yes'; return false } })
  })
  await open(page)
  await page.getByRole('button', { name: 'Peek', exact: true }).click()
  await expect(page.getByText('Playing the round.')).toBeVisible()
  await page.getByRole('main').getByRole('link', { name: 'How it works' }).click()
  await expect(page).toHaveURL('/how')
  const arrived = page.waitForResponse('**/duck_cheat*.wasm')
  send()
  await (await arrived).finished()
  await page.waitForTimeout(500)
  await expect(page.locator('html')).not.toHaveAttribute('data-ran')
})

test('on a slow phone the first button is there within the limit', async ({ browser, browserName }, info) => {
  test.skip(info.project.name !== 'phone', 'the slow phone')
  test.skip(browserName !== 'chromium', 'only Chromium can be slowed down')
  const { viewport, hasTouch, isMobile, baseURL } = info.project.use
  const times: number[] = []
  for (let i = 0; i < 3; i++) {
    const page = await browser.newPage({ viewport, hasTouch, isMobile, baseURL, serviceWorkers: 'block' })
    const cdp = await page.context().newCDPSession(page)
    await cdp.send('Network.enable')
    await cdp.send('Network.setCacheDisabled', { cacheDisabled: true })
    // The same line and processor as the look rules use.
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: 200000, uploadThroughput: 200000 })
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
    // Marked inside the page, so the time this test takes to look is not counted.
    await page.addInitScript(() => {
      new MutationObserver((_, watch) => {
        if (![...document.querySelectorAll('button')].some((b) => b.textContent === 'Peek')) return
        performance.mark('cheat-button')
        watch.disconnect()
      }).observe(document, { childList: true, subtree: true })
    })
    await page.goto('/cheat')
    await page.getByRole('button', { name: 'Peek' }).click()
    await expect(story(page)).toBeVisible()
    const [button, answer] = await page.evaluate(() => [performance.getEntriesByName('cheat-button')[0]!.startTime, performance.now()])
    console.log(`cheat page on a slow phone: button ${Math.round(button!)} ms, first answer ${Math.round(answer!)} ms`)
    times.push(button!)
    await page.close()
  }
  expect(times.sort((a, b) => a - b)[1]).toBeLessThanOrEqual(phoneLimit)
})
