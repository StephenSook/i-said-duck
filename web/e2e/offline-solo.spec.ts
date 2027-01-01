import { expect, test, type Page } from '@playwright/test'
import { readdirSync } from 'node:fs'
import { soloFiles } from '../src/habits/testing.ts'
import { names } from '../src/source/read.ts'
import { enter, finish, fits, lock } from './help.ts'

test.use({ serviceWorkers: 'allow', reducedMotion: 'reduce' })

const offline = 'You are offline. Rooms need the internet.'
const draw = 'Draw what you would do'
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })

async function ready(page: Page) {
  await expect(button(page, draw)).toBeVisible()
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller?.state), { timeout: 15000 }).toBe('activated')
}

async function stored(page: Page) {
  const urls = await page.evaluate(async () => {
    const lists = await Promise.all((await caches.keys()).map(async name =>
      (await (await caches.open(name)).keys()).map(request => request.url)))
    return lists.flat().sort()
  })
  await test.info().attach('Stored addresses', { body: urls.join('\n'), contentType: 'text/plain' })
  const files = readdirSync(new URL('../dist/assets/', import.meta.url))
  const origin = new URL(page.url()).origin
  const allowed = new Set(['/', '/duck.svg', '/fonts/title.woff2', '/fonts/nunito.woff2', '/fonts/jetbrains-mono.woff2',
    ...files.map(file => '/assets/' + file)].map(path => origin + path))
  expect(urls).toContain(origin + '/')
  expect(urls.filter(url => !allowed.has(url))).toEqual([])
  return urls
}

test('one visit, then a new tab and five keyboard routes to the card offline', async ({ page, context, browserName }, info) => {
  await page.goto('/')
  await ready(page)
  const first = await stored(page)
  expect(first.filter(url => /\/clips-.*\.json$/.test(url))).toEqual([])
  await page.close()
  await context.setOffline(true)
  const solo = await context.newPage()
  const width = info.project.name === 'small-phone' ? 320 : solo.viewportSize()!.width
  await solo.setViewportSize({ width, height: solo.viewportSize()!.height })
  const reply = await solo.goto('/')
  if (browserName === 'chromium') expect(reply?.fromServiceWorker()).toBe(true)
  expect(await solo.evaluate(() => fetch('/?practice').then(() => true, () => false))).toBe(false)
  await expect(solo.getByText(offline)).toBeVisible()
  await expect(solo.locator('.map-tag')).toContainText('made-up rounds')
  await fits(solo)
  if (width === 1366) {
    await solo.setViewportSize({ width: 768, height: 1024 })
    await fits(solo)
    await solo.setViewportSize({ width, height: 768 })
  }
  await enter(button(solo, 'Use my words'))
  await solo.getByLabel('Your sentence').press('ControlOrMeta+a')
  await solo.keyboard.type('Cover the corner.')
  await enter(button(solo, draw))
  for (let seat = 1; seat <= 5; seat++) {
    await expect(solo.getByRole('heading', { name: 'Seat ' + seat + ' of 5' })).toBeVisible()
    const place = solo.getByLabel(/Choose a place/)
    await place.press('t')
    await expect(place).toHaveValue('The corner')
    await enter(lock(solo))
  }
  await enter(button(solo, 'Skip'))
  await expect(solo.getByRole('heading', { name: '5 arrows, 1 plan.' })).toBeVisible()
  await enter(button(solo, 'Finish with these words'))
  await finish(solo, control => enter(control, 'Space'))
  await expect(button(solo, 'Print it')).toBeVisible()
  await fits(solo)
  expect(await stored(solo)).toEqual(first)
  await context.setOffline(false)
  await expect(solo.getByText(offline)).toHaveCount(0)
})

test('offline practice links reopen and Together restores the handoff', async ({ page, context }) => {
  await page.goto('/')
  await ready(page)
  const before = await stored(page)
  await page.goto('/together')
  await enter(page.getByRole('button', { name: /Lock the words/ }))
  await enter(button(page, 'Stay here'))
  await enter(lock(page))
  await expect(button(page, 'Show it with 1 of 5')).toBeVisible()
  await context.setOffline(true)
  await page.reload()
  await enter(button(page, "I'm seat 1"))
  await expect(button(page, 'Show it with 1 of 5')).toBeVisible()
  for (const path of ['/?practice', '/?habit=teapots-courtyard-defence-turret', '/?recording=0']) {
    await page.goto(path)
    await expect(button(page, draw)).toBeVisible()
    await expect(page.getByText(offline)).toBeVisible()
  }
  expect(await stored(page)).toEqual(before)
})

test('the judge switch and every served season file bypass the worker', async ({ page, context }) => {
  await page.clock.setFixedTime(Date.UTC(2027, 0, 1))
  const files = soloFiles(true)
  const served = new Set<string>()
  await page.route('**/solo/now', route => route.fulfill({ json: { address: '/solo/v1/', judge: true } }))
  for (const key of Object.keys(names) as (keyof typeof names)[]) {
    await page.route('**/solo/v1/' + names[key] + '.json', route => {
      served.add(key)
      return route.fulfill({ json: files[key], headers: { 'X-Season-Version': 'v1', 'Cache-Control': 'no-store' } })
    })
  }
  await page.goto('/')
  await ready(page)
  await stored(page)
  served.clear()
  await page.reload()
  await ready(page)
  expect(served.size).toBe(Object.keys(names).length)
  expect(await page.evaluate(() => window.duckSeason?.address)).toBe('/solo/v1/')
  for (const path of ['/solo/judge/example', '/api/rooms', '/play#seat', '/saved#example', '/coach?room=sample', '/judges', '/?practice']) {
    await page.route(url => url.pathname + url.search === path.split('#')[0], route => route.fulfill({ body: 'network' }), { times: 1 })
    expect(await page.evaluate(async address => (await fetch(address)).text(), path)).toBe('network')
  }
  const before = await stored(page)
  await page.unrouteAll()
  await context.setOffline(true)
  await expect(page.getByText(offline)).toBeVisible()
  // A round that is open goes on, with the season it started with.
  await expect(button(page, draw)).toBeVisible()
  expect(await page.evaluate(() => window.duckSeason?.address)).toBe('/solo/v1/')
  await page.reload()
  await expect(button(page, draw)).toBeVisible()
  expect(await page.evaluate(() => [window.duckSeason, sessionStorage['duck-source']])).toEqual([undefined, 'sample'])
  expect(await stored(page)).toEqual(before)
})

test('the start button works before the worker registers at idle', async ({ page }) => {
  await page.addInitScript(() => {
    window.requestIdleCallback = callback => {
      addEventListener('idle-test', () => callback({ didTimeout: false, timeRemaining: () => 50 }), { once: true })
      return 1
    }
  })
  await page.goto('/')
  await expect(button(page, draw)).toBeEnabled()
  expect(await page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length)).toBe(0)
  await page.evaluate(() => dispatchEvent(new Event('idle-test')))
  await ready(page)
})
