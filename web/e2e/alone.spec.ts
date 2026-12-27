import { expect, test, type Page } from '@playwright/test'
import { inSpot } from '@duck/reader'
import { madeUp } from '../src/content.ts'
import { answerAllFive, draw, finish, fits, lock, pick, press, watch } from './help.ts'

const FIVE = ['The corner', 'The corner', 'stay', 'Back yard', 'Low road']
let faults: string[]
test.beforeEach(({ page }) => { faults = watch(page) })
test.afterEach(async ({ page }) => { expect(faults).toEqual([]); await fits(page) })

const begin = async (page: Page) => { await page.goto('/'); await press(page, 'Draw what you would do') }
const reveal = async (page: Page, places = FIVE) => { await begin(page); await answerAllFive(page, places); await press(page, 'Show all five') }

test('drawn_spot_is_scored_spot', async ({ page }) => {
  await begin(page)
  const { scene, spot } = madeUp.scenes.find((s) => s.scene.id === new URLSearchParams(new URL(page.url()).hash.slice(1)).get('round'))!
  expect(scene.players.length).toBeGreaterThan(5)
  const points: { x: number; y: number }[] = []
  for (let x = 0.25; x < madeUp.world.size.w; x += 0.5) for (let y = 0.25; y < madeUp.world.size.h; y += 0.5) points.push({ x, y })
  const drawn = await page.locator('[data-spot] path').first().evaluate((e, all) => {
    const path = e as unknown as SVGGeometryElement
    return all.map((p) => path.isPointInFill(new DOMPoint(p.x, p.y)))
  }, points)
  const scored = points.map((p) => inSpot(p, spot, 0))
  expect(drawn.filter(Boolean).length).toBeGreaterThan(20)
  expect(drawn).toEqual(scored)
})

test('the opening is short, made up in words, and the first press works while it still moves', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('[data-opening]')).toHaveAttribute('data-opening', 'moving')
  await expect(page.locator('.map-tag')).toContainText('made-up rounds')
  await press(page, 'Draw what you would do')
  await expect(page.getByRole('heading', { name: 'Seat 1 of 5' })).toBeVisible()
})

test('any press during the reveal shows the finished picture', async ({ page }) => {
  await reveal(page)
  const next = page.getByRole('button', { name: 'Change the words' })
  await expect(page.locator('svg.map').first()).toBeVisible()
  expect(await next.evaluate((e) => !!e.closest('[inert]'))).toBe(true)
  await page.mouse.click(8, 300)
  expect(await next.evaluate((e) => !!e.closest('[inert]'))).toBe(false)
  await expect(page.getByRole('heading', { name: /5 people/ })).toBeVisible()
})

test('double presses all the way through never do a step twice', async ({ page }) => {
  const twice = (name: string | RegExp) => page.getByRole('button', { name }).dblclick()
  await page.goto('/')
  await twice('Draw what you would do')
  for (let seat = 1; seat <= 5; seat++) {
    await expect(page.getByRole('heading', { name: `Seat ${seat} of 5` })).toBeVisible()
    await pick(page, 'The corner')
    await lock(page).dblclick()
  }
  await twice('Show all five')
  await expect(page.getByRole('heading', { name: '5 people, 1 plan.' })).toBeVisible()
  await twice('Change the words')
  await expect(page.getByRole('heading', { name: 'Change the words' })).toBeVisible()
  await twice('Try it on a similar round')
  await expect(page.getByRole('heading', { name: 'Seat 1 of 5' })).toBeVisible()
})

test('the first visit shows each hint until it is done, once, and keeps nothing else', async ({ page }) => {
  await begin(page)
  await expect(page.getByText('Drag where you go.')).toBeVisible()
  await expect(page.locator('.ghost')).toHaveCount(1)
  await draw(page, 5, 2)
  await expect(page.locator('.ghost')).toHaveCount(0)
  await expect(page.getByText('Set when you leave.')).toBeVisible()
  await page.getByLabel(/Leave at/).fill('3')
  await expect(page.getByText('Set when you leave.')).toHaveCount(0)
  await lock(page).click()
  await expect(page.getByRole('heading', { name: 'Seat 2 of 5' })).toBeVisible()
  await expect(page.locator('.ghost')).toHaveCount(0)
  expect(await page.evaluate(() => Object.keys(localStorage))).toEqual(['duck-hints-seen'])
})

test('a path that is too long says so in the exact words, and still lets you try', async ({ page }) => {
  await begin(page)
  await pick(page, 'Far shed')
  await page.getByLabel(/Leave at/).fill('19')
  const guide = page.locator('.guide')
  await expect(guide).toHaveText(/No recorded player got here this fast\./)
  await lock(page).click()
  await expect(page.getByRole('alert')).toContainText('No recorded player got here this fast.')
  await expect(page.getByRole('heading', { name: 'Seat 1 of 5' })).toBeVisible()
})

test('the list of places never hints at the spot', async ({ page }) => {
  await begin(page)
  const names = await page.getByLabel(/No drawing/).locator('option:not([disabled])').allInnerTexts()
  expect(names.length).toBeGreaterThan(4)
  expect(names).toEqual(names.toSorted((a, b) => a.localeCompare(b)))
  for (const name of names) expect(name).not.toMatch(/spot|set up|habit|alarm|answer|here/i)
})

test('the link holds the round, the words and the step, and never an arrow or a key', async ({ page, context }) => {
  await page.goto('/')
  await press(page, 'Use my words')
  await page.getByLabel('Your sentence').fill('Two people check the corner first.')
  await expect(page.getByText('Nobody has answered this yet', { exact: false })).toBeVisible()
  await press(page, 'Draw what you would do')
  await answerAllFive(page, FIVE)
  const link = page.url()
  expect([...new URLSearchParams(new URL(link).hash.slice(1)).keys()].sort()).toEqual(['round', 'step', 'words'])
  expect(link.length).toBeLessThan(200)
  const friend = await context.newPage()
  watch(friend, faults)
  await friend.goto(link)
  await expect(friend.getByRole('heading', { name: 'Seat 1 of 5' })).toBeVisible()
  await expect(friend.getByText('"Two people check the corner first."')).toBeVisible()
  await expect(friend.locator('[data-arrow]')).toHaveCount(0)
})

test('back, forward and reload keep every step', async ({ page }) => {
  await reveal(page)
  await press(page, 'Change the words')
  await expect(page.getByRole('heading', { name: 'Change the words' })).toBeVisible()
  await page.goBack()
  await expect(page.getByRole('heading', { name: /5 people/ })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('heading', { name: /5 people/ })).toBeVisible()
  await expect(page.locator('[data-arrow]')).toHaveCount(5)
  await page.goForward()
  await expect(page.getByRole('heading', { name: 'Change the words' })).toBeVisible()
})

test('when the browser will not save, the page says so and the loop still finishes', async ({ page }) => {
  await page.addInitScript(() => { Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError') } })
  await begin(page)
  await expect(page.getByText('Not saved.', { exact: false }).first()).toBeVisible()
  await answerAllFive(page, FIVE)
  await press(page, 'Show all five')
  await press(page, 'Finish with these words')
  await expect(page.getByRole('button', { name: 'Make the card' })).toBeVisible()
})

test('the whole loop works with no connection', async ({ page, context }) => {
  await begin(page)
  await context.setOffline(true)
  await expect(page.getByText(/offline|No connection/i)).toBeVisible()
  await answerAllFive(page, FIVE)
  await press(page, 'Show all five')
  await expect(page.getByRole('heading', { name: /5 people/ })).toBeVisible()
  await press(page, 'Finish with these words')
  await finish(page)
  await expect(page.getByRole('heading', { name: /One job|Still open/ })).toBeVisible()
  await context.setOffline(false)
  await expect(page.getByText(/offline|No connection/i)).toHaveCount(0)
})

test('the replay runs on one clock, stops on a key press, and makes no sound until asked', async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { notes: number }
    w.notes = 0
    const start = OscillatorNode.prototype.start
    OscillatorNode.prototype.start = function (...a) { w.notes++; return start.apply(this, a) }
  })
  await reveal(page)
  await press(page, 'Play it back')
  const slider = page.getByLabel(/^Second/)
  await expect.poll(async () => Number(await slider.inputValue())).toBeGreaterThan(1)
  await slider.focus()
  await page.keyboard.press('ArrowRight')
  const at = Number(await slider.inputValue())
  await page.waitForTimeout(300)
  expect(Number(await slider.inputValue())).toBe(at)
  await page.keyboard.press('ArrowLeft')
  expect(Number(await slider.inputValue())).toBeCloseTo(at - 0.5, 1)
  await page.keyboard.press('Home')
  await expect(page.locator('[data-spot="open"]')).toHaveCount(0)
  expect(await page.evaluate(() => (window as unknown as { notes: number }).notes)).toBe(0)
  await press(page, 'Sound')
  await press(page, /^Play/)
  await expect.poll(() => page.evaluate(() => (window as unknown as { notes: number }).notes), { timeout: 15_000 }).toBeGreaterThan(0)
})

test('where the player stood is a button, with the count and the dates', async ({ page }) => {
  await reveal(page)
  await expect(page.locator('[data-stood]')).toHaveCount(0)
  await press(page, 'Where the player stood')
  await expect(page.locator('[data-stood]').first()).toBeVisible()
  await expect(page.getByText(/The player stood here in these rounds\. \d+ of \d+ rounds .*\w+ \d+, \d{4} to/)).toBeVisible()
})

test('the card prints on one page, copies as text and saves as a picture', async ({ page, context }, info) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await reveal(page)
  await press(page, 'Finish with these words')
  await finish(page)
  await press(page, 'Copy for team chat')
  await expect(page.getByText('Copied.')).toBeVisible()
  const text = await page.evaluate(() => navigator.clipboard.readText())
  expect(text).toMatch(/\d+ of \d+ rounds/)
  expect(text).toMatch(/[Mm]ade-up/)
  expect(text).not.toMatch(/\d{4}-\d{2}-\d{2}/)
  const [file] = await Promise.all([page.waitForEvent('download'), press(page, 'Save as picture')])
  expect(file.suggestedFilename()).toBe('last-line.png')
  const bytes = await (await file.createReadStream()).toArray().then((parts) => Buffer.concat(parts as Buffer[]))
  expect(bytes.subarray(1, 4).toString()).toBe('PNG')
  expect(bytes.length).toBeGreaterThan(20_000)
  if (info.project.name !== 'laptop') return
  for (const format of ['A4', 'Letter'] as const) {
    const pdf = (await page.pdf({ format, printBackground: false })).toString('latin1')
    expect(pdf.match(/\/Type\s*\/Page[^s]/g), format).toHaveLength(1)
  }
})

test('with reduced motion nothing on the first pages moves', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await expect(page.locator('[data-opening]')).toHaveAttribute('data-opening', 'still')
  await press(page, 'Draw what you would do')
  await expect(page.getByRole('heading', { name: 'Seat 1 of 5' })).toBeVisible()
  expect(await page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running' && Number(a.effect?.getComputedTiming().duration) > 1).length)).toBe(0)
})
