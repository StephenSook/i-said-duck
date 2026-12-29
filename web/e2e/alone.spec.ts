import { expect, test, type Locator, type Page } from '@playwright/test'
import { inSpot } from '@duck/reader'
import { madeUp } from '../src/content.ts'
import { answerAllFive, draw, enter, finish, fits, lock, pick, press, watch } from './help.ts'

const FIVE = ['The corner', 'The corner', 'stay', 'Back yard', 'Low road']
let faults: string[]
test.beforeEach(({ page }) => { faults = watch(page) })
test.afterEach(async ({ page }) => { expect(faults).toEqual([]); await fits(page) })

const begin = async (page: Page) => {
  await page.goto('/')
  await press(page, 'Draw what you would do')
  await expect(page.getByRole('heading', { name: 'Seat 1 of 5' })).toBeVisible()
}
const reveal = async (page: Page, places = FIVE) => { await begin(page); await answerAllFive(page, places) }

test('Another team and Practise this give the same old note before writing', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await reveal(page, ['stay'])
  await press(page, 'Show it with 1 of 5')
  await press(page, 'Finish with these words')
  await finish(page)
  await enter(page.getByRole('button', { name: 'Another team' }))
  const note = page.locator('form.start-in .note')
  await expect(note).toContainText('may be out of date')
  const text = await note.innerText()
  const id = await page.getByLabel('Opponent').inputValue()
  await page.goto('/habits?habit=' + id)
  await enter(page.getByRole('link', { name: 'Practise this' }))
  await expect(note).toHaveText(text)
  await press(page, 'Use my words')
  await expect(page.locator('.start-say .note + label textarea')).toBeVisible()
  for (const width of [320, 390, 768, 1366]) {
    await page.setViewportSize({ width, height: 800 })
    await fits(page)
  }
})

test('drawn_spot_is_scored_spot', async ({ page }) => {
  await begin(page)
  const { scene, spot } = madeUp.scenes.find((s) => s.scene.id === new URLSearchParams(new URL(page.url()).hash.slice(1)).get('round'))!
  expect(scene.players.length).toBeGreaterThan(5)
  const points: { x: number; y: number }[] = []
  for (let x = 0.25; x < madeUp.world.size.w; x += 0.5) for (let y = 0.25; y < madeUp.world.size.h; y += 0.5) points.push({ x, y })
  const drawn = await page.locator('[data-ring] path, [data-spot] path').first().evaluate((e, all) => {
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

test('no arrow covers the word at the spot, and a screen reader hears arrows, not people', async ({ page }) => {
  await reveal(page, ['The corner', 'The corner', 'The corner', 'The corner', 'The corner'])
  await expect(page.getByRole('heading', { name: '5 arrows, 1 plan.' })).toBeVisible()
  const map = page.locator('svg.map').first()
  await expect(map).toHaveAttribute('aria-label', /^5 arrows, 1 plan\./)
  const top = await map.locator('[data-spot] text').evaluate((word) => {
    const box = word.getBoundingClientRect()
    const over = [...word.closest('svg')!.querySelectorAll('[data-arrow] path')]
    return { after: over.every((arrow) => arrow.compareDocumentPosition(word) & Node.DOCUMENT_POSITION_FOLLOWING), arrows: over.length, hit: document.elementsFromPoint(box.x + box.width / 2, box.y + box.height / 2)[0] === word }
  })
  expect(top).toEqual({ after: true, arrows: expect.any(Number), hit: true })
  expect(top.arrows).toBeGreaterThanOrEqual(5)
})

test('the round you write about sits beside the form where there is room, and is not drawn where there is none', async ({ page }) => {
  await reveal(page)
  await press(page, 'Change the words')
  await expect(page.getByRole('heading', { name: 'Change the words' })).toBeVisible()
  await expect(page.locator('svg.map')).toHaveCount(await page.locator('.beside').evaluate((box) => box.clientWidth >= 44 * parseFloat(getComputedStyle(document.documentElement).fontSize) ? 1 : 0))
})

test('no place name peeks out from under an arrow, and the ring of somebody who stays is whole', async ({ page }) => {
  await begin(page)
  for (const place of ['The corner', 'Back yard', 'Low road']) {
    await pick(page, place)
    const touching = await page.locator('.drawing').evaluate((map) => {
      const line = map.querySelector<SVGPathElement>('[data-arrow] path')!
      const points = Array.from({ length: 200 }, (_, i) => line.getPointAtLength((line.getTotalLength() * i) / 199))
      return [...map.querySelectorAll<SVGTextElement>(':scope > text')].filter((t) => { const b = t.getBBox(); return points.some((p) => p.x > b.x && p.x < b.x + b.width && p.y > b.y && p.y < b.y + b.height) }).map((t) => t.textContent)
    })
    expect(touching, place).toEqual([])
    await lock(page).click()
    await expect(page.getByRole('heading', { name: `Seat ${{ 'The corner': 2, 'Back yard': 3, 'Low road': 4 }[place]} of 5` })).toBeVisible()
  }
  await page.goBack()
  for (const seat of [1, 2, 3, 4, 5]) {
    if (seat === 1) await press(page, 'Draw what you would do')
    await expect(page.getByRole('heading', { name: `Seat ${seat} of 5` })).toBeVisible()
    await press(page, 'Stay here')
    const cut = await page.locator('[data-hold] circle').last().evaluate((ring) => {
      const [a, b] = [ring.getBoundingClientRect(), ring.closest('svg')!.getBoundingClientRect()]
      return Math.max(b.left - a.left, b.top - a.top, a.right - b.right, a.bottom - b.bottom)
    })
    // On a phone the word in the ring needs the room, so a ring by the edge may lose a hair of its line.
    expect(cut, `seat ${seat}`).toBeLessThanOrEqual(page.viewportSize()!.width > 1000 ? 0 : 3)
    await lock(page).click()
  }
})

test('any press during the reveal shows the finished picture', async ({ page }) => {
  await reveal(page)
  const next = page.getByRole('button', { name: 'Change the words' })
  await expect(page.locator('svg.map').first()).toBeVisible()
  expect(await next.evaluate((e) => !!e.closest('[inert]'))).toBe(true)
  await page.mouse.click(8, 300)
  expect(await next.evaluate((e) => !!e.closest('[inert]'))).toBe(false)
  await expect(page.getByRole('heading', { name: /5 arrows/ })).toBeVisible()
})

/** Two presses, 40 ms apart, on the button that is there now, whatever the first one changes. */
const twice = (page: Page, name: string, how: 'mouse' | 'keys' | 'code') => {
  const button = page.getByRole('button', { name, exact: true })
  if (how === 'mouse') return button.dblclick()
  if (how === 'keys') return button.focus().then(() => page.keyboard.press('Shift')).then(() => page.keyboard.press('Enter')).then(() => page.keyboard.press('Enter'))
  return button.evaluate(async (e) => { (e as HTMLElement).click(); await new Promise((r) => setTimeout(r, 40)); if (e.isConnected) (e as HTMLElement).click() })
}
for (const how of ['mouse', 'keys', 'code'] as const) test(`every button that turns something on and off acts once when pressed twice, ${how}`, async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { did: string[] }
    w.did = []
    window.print = () => { w.did.push('print') }
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => { w.did.push('copy') } } })
  })
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await begin(page)
  await twice(page, 'Stay here', how)
  await expect(button('Stay here')).toHaveAttribute('aria-pressed', 'true')
  await lock(page).click()
  await press(page, 'Show it with 1 of 5')
  await expect(button('Play it back')).toBeEnabled()
  await page.waitForTimeout(2600)
  await twice(page, 'Where the player stood', how)
  await expect(button('Where the player stood')).toHaveAttribute('aria-pressed', 'true')
  await twice(page, 'Play it back', how)
  await expect(button('Show all arrows')).toBeVisible()
  await page.waitForTimeout(450)
  await twice(page, 'Pause', how)
  await expect(button('Play')).toBeVisible()
  await page.waitForTimeout(450)
  await twice(page, 'Play', how)
  await expect(button('Pause')).toBeVisible()
  const slider = page.getByLabel(/^Second/)
  await slider.fill((await slider.getAttribute('max'))!)
  await page.waitForTimeout(450)
  await twice(page, 'Play again', how)
  await expect(button('Pause')).toBeVisible()
  await twice(page, 'Show all arrows', how)
  await expect(button('Play it back')).toBeVisible()
  await press(page, 'Finish with these words')
  await finish(page)
  await twice(page, 'Print it', how)
  await twice(page, 'Copy for team chat', how)
  await expect(page.getByText('Copied.')).toBeVisible()
  expect(await page.evaluate(() => (window as unknown as { did: string[] }).did)).toEqual(['print', 'copy'])
})

test('a double tap on a slow phone is one step, and Back undoes it once', async ({ page, browserName }, info) => {
  await begin(page)
  // Only Chromium can slow its processor down, and one size is enough.
  if (browserName !== 'chromium' || info.project.name !== 'phone') return
  for (let i = 1; i <= 5; i++) {
    await expect(page.getByRole('heading', { name: `Seat ${i} of 5` })).toBeVisible()
    await pick(page, { index: 1 })
    if (i < 5) await lock(page).click()
  }
  const slow = await page.context().newCDPSession(page)
  const show = lock(page)
  let early = 0
  // Measured: the old page still took a press 20 to 60 ms after the first one, and Back then needed two presses.
  // The first pair has no gap at all, so it is always on the old page, however quickly the next one is drawn.
  for (const wait of [0, 15, 25, 35, 45, 60]) {
    await expect(page.getByRole('heading', { name: 'Seat 5 of 5' })).toBeVisible()
    await expect(show).toBeEnabled()
    await slow.send('Emulation.setCPUThrottlingRate', { rate: 10 })
    const [steps, again] = await show.evaluate(async (e, wait) => {
      const idx = () => Number((history.state as { idx?: number } | null)?.idx)
      const from = idx()
      ;(e as HTMLElement).click()
      if (wait) await new Promise((go) => setTimeout(go, wait))
      const again = e.isConnected
      ;(e as HTMLElement).click()
      await new Promise((go) => setTimeout(go, 1000))
      return [idx() - from, again] as const
    }, wait)
    await slow.send('Emulation.setCPUThrottlingRate', { rate: 1 })
    if (again) early++
    expect(steps, `${wait} ms between the taps`).toBe(1)
    await page.goBack()
  }
  // Without a second tap on the old page this test would prove nothing.
  expect(early).toBeGreaterThan(0)
})

test('the second of two quick presses does not touch what took the place of the button', async ({ page }, info) => {
  await page.goto('/')
  await press(page, 'Draw what you would do')
  await pick(page, 'The corner')
  await lock(page).click({ trial: true }) // Waits until it stands still.
  await page.waitForTimeout(500) // On a small phone the first page's button stood here too, and nobody is as quick as this test.
  const box = (await lock(page).boundingBox())!
  // The next page may put its time slider exactly there, as it does on an iPad.
  await page.addStyleTag({ content: `[aria-label="Seat 2 of 5"] .slider { position: fixed; z-index: 99; left: 0; top: ${box.y}px; width: ${box.x + box.width}px; height: ${box.height}px; }` })
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2]
  if (info.project.use.hasTouch) { await page.touchscreen.tap(x, y); await page.touchscreen.tap(x, y) } else await page.mouse.dblclick(x, y)
  await expect(page.getByRole('heading', { name: 'Seat 2 of 5' })).toBeVisible()
  await expect(page.getByText('Leave at 0 s')).toBeVisible()
  // A press that comes later is meant.
  await page.waitForTimeout(500)
  if (info.project.use.hasTouch) await page.touchscreen.tap(x, y); else await page.mouse.click(x, y)
  await expect(page.getByText('Leave at 0 s')).toHaveCount(0)
})

test('double presses all the way through never do a step twice', async ({ page }) => {
  const double = (name: string | RegExp) => page.getByRole('button', { name }).dblclick()
  await page.goto('/')
  await double('Draw what you would do')
  for (let seat = 1; seat <= 5; seat++) {
    await expect(page.getByRole('heading', { name: `Seat ${seat} of 5` })).toBeVisible()
    await pick(page, 'The corner')
    await lock(page).dblclick()
  }
  await double(/^Skip$/)
  await expect(page.getByRole('heading', { name: '5 arrows, 1 plan.' })).toBeVisible()
  await double('Change the words')
  await expect(page.getByRole('heading', { name: 'Change the words' })).toBeVisible()
  await double('Try it on a similar round')
  await expect(page.getByRole('heading', { name: 'Seat 1 of 5' })).toBeVisible()
})

test('the first visit shows each hint until it is done, once, and keeps nothing else', async ({ page }) => {
  await begin(page)
  const finger = page.locator('[data-finger]')
  await expect(finger).toBeVisible()
  await expect(page.locator('.guide')).toBeEmpty()
  await expect(finger).toHaveCount(0)
  await expect(page.getByText('Drag where you go', { exact: true })).toBeVisible()
  await expect(lock(page)).toBeDisabled()
  expect(await page.evaluate(() => Object.keys(sessionStorage).filter(k => k.startsWith('duck-draft-')))).toEqual([])
  await draw(page, 5, 2)
  await expect(page.locator('.ghost')).toHaveCount(0)
  await expect(page.locator('.guide')).toHaveText('Set when')
  await page.getByLabel(/Leave at/).fill('3')
  await expect(page.locator('.guide')).toBeEmpty()
  await lock(page).click()
  await expect(page.getByRole('heading', { name: 'Seat 2 of 5' })).toBeVisible()
  await expect(page.locator('.ghost')).toHaveCount(0)
  expect(await page.evaluate(() => Object.keys(localStorage))).toEqual(['duck-hints-seen'])
})

test('a still drag leaves on the first key and stays gone after reload', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await begin(page)
  const finger = page.locator('[data-finger]')
  await expect(finger).toBeVisible()
  expect(await finger.evaluate(e => e.getAnimations().length)).toBe(0)
  expect(await finger.evaluate(e => {
    const box = e.getBoundingClientRect()
    return [...e.closest('svg')!.querySelectorAll('[data-dot] rect')].some(dot => {
      const r = dot.getBoundingClientRect()
      return r.left < box.right && r.right > box.left && r.top < box.bottom && r.bottom > box.top
    })
  })).toBe(false)
  await expect(page.getByText('Drag where you go', { exact: true })).toBeVisible()
  await page.keyboard.press('Tab')
  await expect(finger).toHaveCount(0)
  await expect(page.getByText('Drag where you go', { exact: true })).toBeVisible()
  await expect(page.getByLabel('Use an ability?')).toHaveAccessibleDescription(/drone/i)
  await page.getByLabel(/Leave at/).press('ArrowRight')
  await pick(page, 'The corner')
  await expect(page.locator('.guide')).toBeEmpty()
  await page.reload()
  await expect(lock(page)).toBeEnabled()
  await expect(finger).toHaveCount(0)
  await expect(page.locator('.guide')).toBeEmpty()
})

test('a press outside the map stops the finger without drawing', async ({ page }, info) => {
  await begin(page)
  const finger = page.locator('[data-finger]')
  await expect(finger).toBeVisible()
  expect(await finger.evaluate(e => {
    const animations = e.getAnimations()
    animations.forEach(a => a.pause())
    return animations.map(a => a.effect?.getTiming().iterations)
  })).toEqual([1])
  if (info.project.use.hasTouch) await page.touchscreen.tap(4, 4)
  else { await page.mouse.move(4, 4); await page.mouse.down() }
  await expect(finger).toHaveCount(0)
  await expect(lock(page)).toBeDisabled()
  if (!info.project.use.hasTouch) await page.mouse.up()
  await pick(page, 'The corner')
  await expect(page.locator('.guide')).toHaveText('Set when')
  await page.getByLabel(/Leave at/).press('Home')
  await expect(page.locator('.guide')).toBeEmpty()
  await press(page, 'Stay here')
  await press(page, 'Stay here')
  await expect(page.locator('.guide')).toBeEmpty()
  await press(page, 'Stay here')
  await expect(page.locator('.guide')).toBeEmpty()
  await lock(page).click()
  await expect(page.getByRole('heading', { name: 'Seat 2 of 5' })).toBeVisible()
  await expect(finger).toHaveCount(0)
})

test('playable filters share a row above the map and leave the first move in view', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  for (const [width, height] of [[1366, 768], [1920, 1080], [768, 1024], [390, 844], [320, 568]] as const) {
    await page.setViewportSize({ width, height })
    const map = page.locator('svg.map')
    const row = page.getByRole('group', { name: 'Round filters' })
    await expect(row).toBeVisible()
    await page.evaluate(() => document.fonts.ready)
    await expect(row.getByRole('combobox')).toHaveCount(width >= 768 ? 4 : 1)
    const fields = row.locator('button:visible, select:visible')
    await expect(fields).toHaveCount(width >= 768 ? 4 : 2)
    const boxes = await fields.evaluateAll(all => all.map(e => {
      const { top, bottom } = e.getBoundingClientRect()
      return { top, bottom }
    }))
    expect(new Set(boxes.map(b => b.top)).size).toBe(1)
    expect(boxes[0]!.bottom).toBeLessThanOrEqual((await map.boundingBox())!.y)
    for (const part of [map, page.locator('.sentence'), page.locator('.main-button')]) {
      // On the smallest phone the line that says what this is takes three rows. There more than half of the map shows, and letters are a little wider on some computers.
      await expect(part, String(width)).toBeInViewport({ ratio: width === 320 && part === map ? 0.5 : 1 })
    }
    await fits(page)
  }
  await page.getByLabel('Opponent').selectOption({ index: 1 })
  await expect(page.locator('.note')).toContainText('Swans')
  await expect(page.locator('.sentence')).toContainText('Go around the alarm box')
  await expect(page.locator('main')).toContainText('The box cannot reach the stairs.')
  await page.locator('.main-button').press('Enter')
  await expect(lock(page)).toBeVisible()
})

test('a path that is too long says so in the exact words, and still lets you try', async ({ page }) => {
  await begin(page)
  await pick(page, 'Far shed')
  await page.getByLabel(/Leave at/).fill('19')
  const guide = page.locator('.guide')
  await expect(guide).toHaveText(/That takes more than the usual top speed\./)
  await lock(page).click()
  await expect(page.getByRole('alert')).toContainText('That takes more than the usual top speed.')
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
  await expect(page.getByRole('heading', { name: /5 arrows/ })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('heading', { name: /5 arrows/ })).toBeVisible()
  await expect(page.locator('[data-arrow]')).toHaveCount(5)
  await page.goForward()
  await expect(page.getByRole('heading', { name: 'Change the words' })).toBeVisible()
})

test('when the browser will not save, the page says so and the loop still finishes', async ({ page }) => {
  await page.addInitScript(() => { Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError') } })
  await begin(page)
  await expect(page.getByText('Not saved.', { exact: false }).first()).toBeVisible()
  await answerAllFive(page, FIVE)
  await press(page, 'Finish with these words')
  await expect(page.getByRole('button', { name: 'Make the card' })).toBeVisible()
})

// The later screens come while seat 1 draws, so that seat 1 is there sooner.
const later = '**/assets/After-*.js'
test('the reveal starts during seat 1 and a slow download keeps the five locked arrows', async ({ page }) => {
  let send = () => {}
  const held = new Promise<void>(done => { send = done })
  await page.route(later, async route => { await held; await route.continue() })
  const requested = page.waitForRequest(later)
  await begin(page)
  await requested
  await answerAllFive(page, FIVE)
  await expect(page.getByRole('status').filter({ hasText: 'One moment' })).toBeVisible()
  await expect(page.locator('[data-arrow]')).toHaveCount(0)
  send()
  await expect(page.getByRole('heading', { name: /5 arrows/ })).toBeVisible()
  await expect(page.locator('[data-arrow]')).toHaveCount(5)
})

test('when the later screens do not come, no arrow is lost and one press brings them', async ({ page }) => {
  await page.route(later, r => r.abort())
  await begin(page)
  await answerAllFive(page, FIVE)
  await expect(page.getByRole('alert')).toContainText('Your sentence and your arrow are still in this tab.')
  await page.unroute(later)
  await press(page, 'Try again')
  await expect(page.getByRole('heading', { name: /5 arrows/ })).toBeVisible()
  await expect(page.locator('[data-arrow]')).toHaveCount(5)
  faults = faults.filter(f => !/^Failed to load resource: (net::ERR_FAILED|WebKit encountered an internal error)/.test(f))
})

test('the whole loop works with no connection', async ({ page, context }) => {
  await begin(page)
  await page.waitForFunction(() => performance.getEntriesByType('resource').some(r => /\/After-/.test(r.name) && (r as PerformanceResourceTiming).responseEnd > 0))
  await page.waitForLoadState('networkidle')
  await context.setOffline(true)
  await expect(page.getByText(/offline|No connection/i)).toBeVisible()
  await answerAllFive(page, FIVE)
  await expect(page.getByRole('heading', { name: /5 arrows/ })).toBeVisible()
  await press(page, 'Finish with these words')
  await finish(page)
  await expect(page.getByRole('heading', { name: /One job|Round recap/ })).toBeVisible()
  // The link is made on this device, so it needs no connection either.
  await expect(page.getByRole('button', { name: 'Copy a link to this round' })).toBeEnabled()
  await context.setOffline(false)
  await expect(page.getByText(/offline|No connection/i)).toHaveCount(0)
})

// The next step comes down in its own file, right after the first page. When it cannot, nobody may end on an empty page.
const steps = '**/assets/Steps-*.js'
// Firefox does not log Chromium's ERR_FAILED. Observe the actual request in every engine.
const heldBack = (page: Page) => page.waitForEvent('requestfailed', (request) => /\/assets\/Steps-.*\.js/.test(request.url()))
test('with the next step not here yet, the first page stays and says so, and the button works once it can load', async ({ page }) => {
  const failed = heldBack(page)
  await page.route(steps, (r) => r.abort())
  await page.goto('/')
  await press(page, 'Use my words')
  await page.getByLabel('Your sentence').fill('Two of us take the pond.')
  await press(page, 'Draw what you would do')
  await expect(page.getByRole('alert')).toContainText('The next page did not load.')
  await expect(page.getByLabel('Your sentence')).toHaveValue('Two of us take the pond.')
  await page.unroute(steps)
  await press(page, 'Draw what you would do')
  await expect(page.getByRole('heading', { name: 'Seat 1 of 5' })).toBeVisible()
  await expect(page.getByText('Two of us take the pond.')).toBeVisible()
  await expect(page.getByRole('alert')).toHaveCount(0)
  expect((await failed).failure()).toBeTruthy()
  faults = faults.filter((f) => !/^Failed to load resource: (net::ERR_FAILED|WebKit encountered an internal error)/.test(f))
})
test('while the next step is still on its way, the first page waits for it, and one press is enough', async ({ page }) => {
  let send = () => {}
  const held = new Promise<void>((done) => { send = done })
  await page.route(steps, async (r) => { await held; await r.continue() })
  await page.goto('/', { waitUntil: 'domcontentloaded' })
  await press(page, 'Draw what you would do')
  await expect(page.getByRole('button', { name: 'One moment' })).toBeVisible()
  send()
  await expect(page.getByRole('heading', { name: 'Seat 1 of 5' })).toBeVisible()
})
test('a link that opens on a step says so too when the step cannot load, and tries again in place', async ({ page }) => {
  const failed = heldBack(page)
  await page.route(steps, (r) => r.abort())
  await page.goto('/#round=pond-1&step=draw&words=Two+of+us+take+the+pond.')
  await expect(page.getByRole('alert')).toContainText('Check your connection.')
  await page.unroute(steps)
  await press(page, 'Try again')
  await expect(page.getByRole('heading', { name: 'Seat 1 of 5' })).toBeVisible()
  await expect(page.getByText('Two of us take the pond.')).toBeVisible()
  expect((await failed).failure()).toBeTruthy()
  faults = faults.filter((f) => !/^Failed to load resource: (net::ERR_FAILED|WebKit encountered an internal error)/.test(f))
})

test('while the first page waits it is locked, so what it shows is what is sealed', async ({ page }) => {
  let send = () => {}
  const held = new Promise<void>((done) => { send = done })
  await page.route(steps, async (r) => { await held; await r.continue() })
  await page.goto('/', { waitUntil: 'domcontentloaded' })
  await press(page, 'Use my words')
  const [words, team] = [page.getByLabel('Your sentence'), page.getByLabel('Opponent')]
  await words.fill('Two of us take the pond.')
  const first = await team.inputValue()
  const other = (await team.locator('option').evaluateAll((all) => all.map((o) => (o as HTMLOptionElement).value))).find((v) => v !== first)!
  await press(page, 'Draw what you would do')
  await expect(page.getByRole('button', { name: 'One moment' })).toBeVisible()
  // Whatever still can be changed now, is changed.
  if (await words.isEditable()) await words.fill('Nobody goes near the pond.')
  if (await team.isEnabled()) await team.selectOption(other)
  for (const box of await page.getByRole('checkbox').all()) await expect(box).toBeDisabled()
  const [said, against] = [await words.inputValue(), await team.inputValue()]
  send()
  await expect(page.getByRole('heading', { name: 'Seat 1 of 5' })).toBeVisible()
  await expect(page.getByText(said)).toBeVisible()
  const round = new URLSearchParams(new URL(page.url()).hash.slice(1)).get('round')
  expect(madeUp.scenes.find((s) => s.scene.id === round)!.habitId).toBe(against)
})
test('somebody who left the first page while it waited is not pulled back', async ({ page }) => {
  let send = () => {}
  const held = new Promise<void>((done) => { send = done })
  await page.route(steps, async (r) => { await held; await r.continue() })
  await page.goto('/how')
  await page.evaluate(() => { history.pushState(null, '', '/'); dispatchEvent(new PopStateEvent('popstate')) })
  await press(page, 'Draw what you would do')
  await expect(page.getByRole('button', { name: 'One moment' })).toBeVisible()
  await page.goBack()
  await expect(page).toHaveURL(/\/how$/)
  const came = page.waitForResponse(steps)
  send()
  await came
  await page.waitForTimeout(500)
  await expect(page).toHaveURL(/\/how$/)
})

test('a page that is still loading is not lost when the next step arrives first', async ({ page }) => {
  let [send, open] = [() => {}, () => {}]
  const [held, shut] = [new Promise<void>((done) => { send = done }), new Promise<void>((done) => { open = done })]
  await page.route(steps, async (r) => { await held; await r.continue() })
  await page.route(/assets\/More-/, async (r) => { await shut; await r.continue() })
  await page.goto('/', { waitUntil: 'domcontentloaded' })
  await press(page, 'Draw what you would do')
  await expect(page.getByRole('button', { name: 'One moment' })).toBeVisible()
  const menu = page.getByRole('button', { name: 'Menu' })
  if (await menu.isVisible()) await menu.click()
  await page.getByRole('link', { name: 'How it works' }).first().click()
  await expect(page).toHaveURL(/\/how$/)
  const came = page.waitForResponse(steps)
  send()
  await came
  await page.waitForTimeout(500)
  await expect(page).toHaveURL(/\/how$/)
  open()
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await expect(page).toHaveURL(/\/how$/)
})

/** Drags on the pad between two places on the map. */
const drag = async (page: Page, from: number[], to: number[]) => {
  const map = page.locator('svg.map.drawing')
  await map.scrollIntoViewIfNeeded()
  const box = (await map.boundingBox())!
  const at = ([x, y]: number[]) => [box.x + (x! * box.width) / 76, box.y + (y! * box.width) / 76] as const
  await page.mouse.move(...at(from))
  await page.mouse.down()
  // Only Chromium delivers fractional mouse pixels. Pick a representable pixel on the
  // far side of the target so rounding cannot shrink a one metre walk below the minimum.
  const [x, y] = at(to)
  const [sx, sy] = at(from)
  const pixel = (v: number, start: number) => v > start ? Math.ceil(v) : v < start ? Math.floor(v) : Math.round(v)
  await page.mouse.move(pixel(x, sx), pixel(y, sy))
  await page.mouse.up()
}
for (const wide of [0, 256, 326]) test(`short moves can be read and nothing moves, ${wide ? `map ${wide} px wide` : 'map as it is'}`, async ({ page }) => {
  await begin(page)
  if (wide) await page.addStyleTag({ content: `svg.map { width: ${wide}px !important; height: auto !important; }` })
  const moves = [[6, 6, 8.5, 6], [7, 21, 6, 20.5], [5, 29, 7.5, 29], [15, 25, 16, 25.5], [19, 34, 19, 31.5]]
  for (const [i, [x, y, tx, ty]] of moves.entries()) {
    await expect(page.getByRole('heading', { name: `Seat ${i + 1} of 5` })).toBeVisible()
    // Twice, because the second press starts on whatever the first drag left there.
    for (let n = 0; n < 2; n++) {
      if (n) {
        const mark = (await page.locator('[data-dot="You"] text').boundingBox())!
        const map = (await page.locator('svg.map.drawing').boundingBox())!
        const one = map.width / 76
        await drag(page, [(mark.x + mark.width / 2 - map.x) / one, (mark.y + mark.height / 2 - map.y) / one], [tx!, ty!])
      } else await drag(page, [x!, y!], [tx!, ty!])
      const line = await page.locator('svg.map [data-arrow]').evaluate((g) => ({ head: g.querySelector('[data-head]')!.getAttribute('transform')!, long: [...g.querySelectorAll('path')][0]!.getTotalLength() }))
      const [hx, hy] = line.head.match(/[-\d.]+/g)!.map(Number)
      expect(Math.hypot(hx! - tx!, hy! - ty!), 'the tip is where the finger stopped').toBeLessThan(0.7)
      expect(line.long, 'no detour').toBeLessThan(3)
    }
    await page.waitForTimeout(600) // two quick presses on one place count as one
    await lock(page).click()
  }
  await press(page, /^Skip$/)
  await expect(page.getByRole('heading', { name: /5 arrows/ })).toBeVisible()
  await expect(page.locator('svg.map').first().locator('[data-over]')).toHaveCount(5)
  const marks = await page.locator('svg.map').first().evaluate((svg) => {
    const s = svg as unknown as SVGSVGElement
    const map = s.getBoundingClientRect()
    return [...s.querySelectorAll('[data-dot] text')].map((t) => {
      const b = t.getBoundingClientRect()
      const c = t.parentElement!.querySelector('circle')!
      return { x: c.cx.baseVal.value, y: c.cy.baseVal.value, inside: b.left >= map.left && b.right <= map.right && b.top >= map.top && b.bottom <= map.bottom, px: parseFloat(getComputedStyle(t).fontSize) * (map.width / 76) }
    })
  })
  expect(marks).toHaveLength(5)
  for (const [i, m] of marks.entries()) {
    expect(m.inside).toBe(true)
    expect(m.px).toBeGreaterThan(13.9)
    expect(Math.hypot(m.x - moves[i]![0]!, m.y - moves[i]![1]!), 'the dot is on the start').toBeLessThan(0.01)
  }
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

test('in the replay no player runs over the word at the spot', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await reveal(page)
  await press(page, 'Play it back')
  const slider = page.getByLabel(/^Second/)
  const end = Number(await slider.getAttribute('max'))
  const hit: number[] = []
  for (let at = 0; at <= end; at += 0.5) {
    await slider.fill(String(at))
    const over = await page.locator('svg.map').first().evaluate((map) => {
      const word = map.querySelector('[data-spot] rect')!.getBoundingClientRect()
      return [...map.querySelectorAll('[data-dot]')].some((d) => { const r = d.getBoundingClientRect(); return r.left + r.width / 2 > word.left && r.left + r.width / 2 < word.right && r.top + r.height / 2 > word.top && r.top + r.height / 2 < word.bottom })
    })
    if (over) hit.push(at)
  }
  expect(hit).toEqual([])
  // The clock never says the entry's second before the entry is there.
  await slider.fill('7.8')
  await expect(page.getByText(/^Second 7\. The first attacker goes in at second 8\.$/)).toBeVisible()
})

test('where the player stood is a button, with the count and the dates', async ({ page }) => {
  await reveal(page)
  await expect(page.locator('[data-stood]')).toHaveCount(0)
  await press(page, 'Where the player stood')
  await expect(page.locator('[data-stood]').first()).toBeVisible()
  // Every number can be read: no diamond covers another one, and together they hold every round.
  await page.locator('svg.map').first().evaluate((map) => map.scrollIntoView({ block: 'center' }))
  const seen = await page.locator('[data-stood]').evaluateAll((all) => all.map((e) => { const t = e.querySelector('text')!.getBoundingClientRect(); return { rounds: Number(e.getAttribute('data-stood')), open: document.elementsFromPoint(t.x + t.width / 2, t.y + t.height / 2)[0]!.closest('[data-stood]') === e } }))
  expect(seen.every((s) => s.open)).toBe(true)
  expect(seen.reduce((s, x) => s + x.rounds, 0)).toBe(madeUp.habits.find((h) => h.team === 'The Geese')!.cells.reduce((s, c) => s + c.count, 0))
  await expect(page.getByText(/The player stood here in these rounds\. \d+ of \d+ rounds .*\w+ \d+, \d{4} to/)).toBeVisible()
})

test('the card prints on one page, copies as text and saves as a picture', async ({ page, context, browserName }, info) => {
  if (browserName === 'chromium') await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  else await page.addInitScript(() => {
    // No permission to read the system clipboard. Capture the text only after the native write succeeds.
    const write = navigator.clipboard.writeText.bind(navigator.clipboard)
    navigator.clipboard.writeText = async (text) => { await write(text); Object.assign(window, { copied: text }) }
  })
  await reveal(page)
  await press(page, 'Finish with these words')
  await finish(page)
  await press(page, 'Copy for team chat')
  await expect(page.getByText('Copied.')).toBeVisible()
  const text = browserName === 'chromium' ? await page.evaluate(() => navigator.clipboard.readText())
    : await page.evaluate(() => (window as Window & { copied?: string }).copied)
  expect(text).toMatch(/\d+ of \d+ rounds/)
  expect(text).toMatch(/[Mm]ade-up/)
  expect(text).toContain('Answered by you')
  expect(text).not.toMatch(/\d{4}-\d{2}-\d{2}/)
  const [file] = await Promise.all([page.waitForEvent('download'), press(page, 'Save as picture')])
  expect(file.suggestedFilename()).toMatch(/^last-line-[a-z0-9-]+-the-[a-z]+\.png$/)
  await expect(page.getByText(`Asked your browser to download ${file.suggestedFilename()}.`)).toBeVisible()
  const bytes = await (await file.createReadStream()).toArray().then((parts) => Buffer.concat(parts as Buffer[]))
  expect(bytes.subarray(1, 4).toString()).toBe('PNG')
  expect(bytes.length).toBeGreaterThan(20_000)
  // Without the coach there is no room kept for the coach.
  await page.emulateMedia({ media: 'print' })
  expect(await page.locator('.poster').first().evaluate((e) => getComputedStyle(e).paddingTop)).toBe('0px')
  await expect(page.locator('.print')).toBeVisible()
  if (browserName !== 'chromium' || info.project.name !== 'laptop') return // Only Chromium exposes PDF pagination.
  for (const format of ['A4', 'Letter'] as const) {
    const pdf = (await page.pdf({ format, printBackground: false })).toString('latin1')
    expect(pdf.match(/\/Type\s*\/Page[^s]/g), format).toHaveLength(1)
  }
})

test('the reveal, the compare page and the share card say where each fact came from', async ({ page, context }) => {
  if (!process.env.E2E_ENGINE) await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  // Other browsers do not let a test read the clipboard, so there the page gets one we can read.
  else await page.addInitScript(() => {
    let text = ''
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (t: string) => { text = t }, readText: async () => text } })
  })
  await reveal(page)
  await expect(page.locator('.reveal-said .source-tag')).toHaveText('Answered by you')
  await expect(page.locator('[data-strip] .source-tag')).toHaveText(['Answered by you', 'Counted in made-up rounds'])
  await press(page, 'Change the words')
  await press(page, 'Try it on a similar round')
  await answerAllFive(page, FIVE.map(() => 'stay'))
  await press(page, 'Put both side by side')
  await expect(page.locator('main .source-tag')).toHaveText(['Counted in made-up rounds', 'Answered by you', 'Counted in made-up rounds', 'Answered by you'])
  await press(page, 'Finish with these words')
  await finish(page)
  await expect(page.locator('.print .source-tag')).toHaveText(['Answered by you', 'Counted in made-up rounds', 'Answered by you'])
  await press(page, 'Copy for team chat')
  await expect(page.getByText('Copied.')).toBeVisible()
  const text = await page.evaluate(() => navigator.clipboard.readText())
  expect(text).toContain('Answered by you')
  expect(text).toContain('Counted in made-up rounds')
})

test('with reduced motion nothing on the first pages moves', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await expect(page.locator('[data-opening]')).toHaveAttribute('data-opening', 'still')
  await press(page, 'Draw what you would do')
  await expect(page.getByRole('heading', { name: 'Seat 1 of 5' })).toBeVisible()
  expect(await page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running' && Number(a.effect?.getComputedTiming().duration) > 1).length)).toBe(0)
})

test('a link to one habit opens its round, and leaves the address so Back works', async ({ page }) => {
  const [, second] = madeUp.habits.filter((h) => madeUp.scenes.some((s) => s.habitId === h.id))
  await page.goto('/how')
  await page.locator('h1').first().waitFor()
  await page.evaluate(() => document.fonts.ready)
  await page.goto(`/?habit=${second!.id}`)
  const opponent = page.getByLabel('Opponent')
  await expect(opponent).toHaveValue(second!.id)
  await expect.poll(() => page.evaluate(() => location.search)).toBe('')
  await press(page, 'Draw what you would do')
  await expect(page.getByRole('heading', { name: 'Seat 1 of 5' })).toBeVisible()
  expect(page.url()).toContain(`round=${madeUp.scenes.find((s) => s.habitId === second!.id)!.scene.id}`)
  await page.goBack()
  await expect(opponent).toHaveValue(second!.id)
  await page.goBack()
  await expect(page).toHaveURL(/\/how$/)
})

test('a link to a habit nobody knows opens the first page as usual', async ({ page }) => {
  await page.goto('/?habit=no-such-habit')
  await expect(page.getByRole('heading', { name: /Same words/ })).toBeVisible()
  await expect(page.getByLabel('Opponent')).toHaveValue(madeUp.scenes[0]!.habitId)
  await expect.poll(() => page.evaluate(() => location.search)).toBe('')
})

for (const width of [320, 360, 380]) test(`the menu fits a screen of ${width} px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 640 })
  for (const path of ['/', '/together', '/how', '/privacy', '/coach', '/nowhere']) {
    await page.goto(path)
    await expect(page.locator('h1').first()).toBeVisible()
    // Every word of the menu is on the screen, not only inside a page that grew.
    const inside = async (links: Locator) => {
      for (const link of await links.all()) {
        const box = (await link.boundingBox())!
        expect(box.x, path).toBeGreaterThanOrEqual(0)
        expect(box.x + box.width, `${path} ${await link.innerText()}`).toBeLessThanOrEqual(width)
        expect(box.height, `${path} ${await link.innerText()}`).toBeGreaterThanOrEqual(47.5)
      }
    }
    await inside(page.getByRole('banner').locator('a, button').filter({ visible: true }))
    await press(page, 'Menu')
    const links = page.getByRole('dialog', { name: 'Menu' }).getByRole('link')
    await expect(links).toHaveCount(5)
    // The sheet swings in, so wait until it hangs still.
    await expect.poll(() => page.locator('dialog.menu').evaluate((e) => e.getAnimations().length)).toBe(0)
    await inside(links)
    await page.keyboard.press('Escape')
    await fits(page)
  }
})

test('200 letters without one space never make a page wider than the screen', async ({ page, context }) => {
  const long = '待機'.repeat(100)
  await page.goto('/')
  await press(page, 'Use my words')
  await page.getByLabel('Your sentence').fill(long)
  await press(page, 'Draw what you would do')
  await expect(page.getByRole('heading', { name: 'Seat 1 of 5' })).toBeVisible()
  await fits(page)
  await answerAllFive(page, FIVE)
  await expect(page.getByRole('heading', { name: /5 arrows/ })).toBeVisible()
  await fits(page)
  await press(page, 'Change the words')
  await page.getByLabel('New sentence').fill(`${'y'.repeat(99)} ${'x'.repeat(100)}`)
  await page.getByLabel('Nobody spends').check()
  await fits(page)
  await press(page, 'Try it on a similar round')
  await answerAllFive(page, FIVE)
  await press(page, 'Put both side by side')
  await expect(page.getByRole('heading', { name: 'New words' })).toBeVisible()
  await fits(page)
  await press(page, 'Write the last line')
  await page.getByLabel('Give one player the job').check()
  for (const name of ['Who checks it?', 'With what?', 'When?', 'Skip it if']) await page.getByLabel(name).fill('z'.repeat(60))
  await fits(page)
  await page.getByLabel('Which seat?').selectOption('Seat 1')
  await page.getByLabel('Skip it if').fill('their ' + 'z'.repeat(54))
  await finish(page)
  await expect(page.getByRole('button', { name: 'Print it' })).toBeVisible()
  await fits(page)
  // The same words in a room: the coach, a player and the big screen.
  const together = await context.newPage()
  watch(together, faults)
  await together.goto('/together')
  await together.getByLabel('One sentence for tomorrow').fill(long)
  await press(together, 'Lock the words and send them')
  await expect(lock(together)).toBeVisible()
  await fits(together)
  await pick(together, 'The corner')
  await lock(together).click()
  await expect(together.getByText('Which word did you act on?')).toBeVisible()
  await fits(together)
  await press(together, 'Show it with 1 of 5')
  await expect(together.getByLabel('Big screen').locator('[data-arrow]')).toHaveCount(1)
  await fits(together)
})

test('with reduced motion a button stays still when pressed', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  for (const name of ['Draw what you would do', 'Use my words']) {
    const box = (await page.getByRole('button', { name }).boundingBox())!
    await page.mouse.move(box.x + 20, box.y + 20)
    await page.mouse.down()
    expect(await page.getByRole('button', { name }).evaluate((e) => getComputedStyle(e).scale), name).toBe('none')
    expect(await page.getByRole('button', { name }).boundingBox()).toEqual(box)
    await page.mouse.move(2, 400)
    await page.mouse.up()
  }
})
test('the whole name of every opponent can be read, also on the widths between', async ({ page }, info) => {
  await page.goto('/')
  const cut = () => page.getByLabel('Opponent').evaluate((field: HTMLSelectElement) => {
    const css = getComputedStyle(field)
    const room = field.clientWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight)
    return [...field.options].filter((o) => {
      const words = document.createElement('span')
      Object.assign(words.style, { position: 'absolute', whiteSpace: 'nowrap', fontFamily: css.fontFamily, fontSize: css.fontSize, fontWeight: css.fontWeight })
      words.textContent = o.text
      document.body.append(words)
      const wide = words.getBoundingClientRect().width
      words.remove()
      return wide < 20 || wide > room
    }).map((o) => o.text)
  })
  expect(await cut()).toEqual([])
  if (info.project.name !== 'laptop') return
  for (const width of [320, 768, 1024]) {
    await page.setViewportSize({ width, height: 768 })
    expect(await cut(), `${width}`).toEqual([])
  }
})

test('the first count has its source, and a made-up round gives no reason for its choice', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('.note .source-tag')).toHaveText('Counted in made-up rounds')
  await expect(page.locator('.start-side')).not.toContainText(madeUp.scenes[0]!.pickedBecause)
})

test('only the last seat gives a reason and one press can skip it', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await begin(page)
  for (const skip of [false, true]) {
    await answerAllFive(page, FIVE.slice(0, 4))
    await press(page, 'Stay here')
    await lock(page).click()
    await expect(page.getByRole('heading', { name: /Which word/ })).toBeVisible()
    await expect(page.locator('.reveal')).toHaveCount(0)
    await fits(page)
    if (skip) await press(page, /^Skip$/)
    else {
      await page.getByRole('button', { name: 'clear', exact: true }).press('Enter')
      await enter(page.getByRole('button', { name: 'I chose this' }))
    }
    await expect(page.locator('.reveal')).toBeVisible()
    await expect(page.locator('[data-said] u')).toHaveCount(skip ? 0 : 1)
    if (!skip) {
      await expect(page.getByLabel('Paths')).toContainText('Seat 5 chose "clear".')
      await press(page, 'Change the words')
      await press(page, 'Try it on a similar round')
    }
  }
})

test('the example link plays a labelled reveal, a private result link opens an empty pad', async ({ page }) => {
  await page.goto('/?example=reveal')
  await expect(page.locator('main')).toContainText('Made-up example')
  await expect(page.locator('.reveal-map [data-arrow]')).toHaveCount(5)
  await page.goto('/#round=pond-1&step=reveal&words=Stay.')
  await expect(page.locator('h1')).toContainText('Seat 1 of 5')
  await expect(page.locator('[data-arrow]')).toHaveCount(0)
})
