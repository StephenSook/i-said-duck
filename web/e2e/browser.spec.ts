import { expect, test } from '@playwright/test'
import { lock, press, whole } from './help.ts'

test('only the drawing pointer can finish a stroke and an interruption keeps the path', async ({ page }, info) => {
  await page.goto('/')
  await press(page, 'Draw what you would do')
  const map = page.locator('svg.drawing')
  await map.scrollIntoViewIfNeeded()
  const dot = (await map.locator('[data-dot="You"] > :is(rect, circle)').boundingBox())!
  const unit = (await map.boundingBox())!.width / 76
  const x = dot.x + dot.width / 2
  const y = dot.y + dot.height / 2
  const tip = map.locator('[data-head]')
  const scroll = await page.evaluate(() => scrollY)
  if (info.project.use.hasTouch) {
    await page.touchscreen.tap(x + 6 * unit, y + 2 * unit)
    await expect(lock(page)).toBeEnabled()
  }
  await map.evaluate(el => el.addEventListener('pointerdown', e => el.setAttribute('data-active', String((e as PointerEvent).pointerId))))
  for (const stop of ['pointercancel', 'lostpointercapture', 'blur']) {
    await page.mouse.move(x, y)
    await page.mouse.down()
    const pointerId = Number(await map.getAttribute('data-active'))
    await page.mouse.move(x + 3 * unit, y + unit)
    const first = await tip.getAttribute('transform')
    const other = { pointerType: 'touch', pointerId: pointerId + 1, isPrimary: false }
    for (const event of ['pointerdown', 'pointermove', 'pointerup']) await map.dispatchEvent(event, other)
    await page.mouse.move(x + 6 * unit, y + 2 * unit)
    const last = await tip.getAttribute('transform')
    expect(last).not.toBe(first)
    if (stop === 'blur') await page.evaluate(() => window.dispatchEvent(new Event('blur')))
    else await map.dispatchEvent(stop, { pointerId, isPrimary: true })
    await page.mouse.move(x + 9 * unit, y + 3 * unit)
    await page.mouse.up()
    await expect(tip).toHaveAttribute('transform', last!)
    await expect(lock(page)).toBeEnabled()
  }
  expect(await page.evaluate(() => scrollY)).toBe(scroll)
  await page.reload()
  await expect(tip).toBeVisible()
})

test('phone fields keep a readable size and the menu restores keyboard focus', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 })
  await page.goto('/')
  const menu = page.getByRole('button', { name: 'Menu' })
  await menu.click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(menu).toBeFocused()
  await press(page, 'Use my words')
  await expect(page.getByLabel('Your sentence')).toBeVisible()
  for (const path of ['', '/habits', '/together']) {
    if (path) await page.goto(path)
    if (path === '/habits') await press(page, 'More filters')
    const fields = page.locator('textarea:visible, input[type=text]:visible, select:visible')
    await fields.first().waitFor()
    expect(await fields.evaluateAll(all => all.filter(el => parseFloat(getComputedStyle(el).fontSize) < 16).map(el => el.outerHTML.slice(0, 80)))).toEqual([])
    await whole(page)
  }
})

test('a swipe over the map scrolls the page and never changes the arrow', async ({ page, browserName }, info) => {
  test.skip(!info.project.use.hasTouch || browserName !== 'chromium', 'Only Chromium lets a test move a finger. Safari was tried on a real iPhone.')
  await page.goto('/')
  await press(page, 'Draw what you would do')
  const map = page.locator('svg.drawing')
  const spot = async () => {
    const [dot, box] = await Promise.all([map.locator('[data-dot="You"] > :is(rect, circle)').first().boundingBox(), map.boundingBox()])
    return { x: dot!.x + dot!.width / 2, y: dot!.y + dot!.height / 2, unit: box!.width / 76, box: box! }
  }
  const session = await page.context().newCDPSession(page)
  const finger = async (from: { x: number; y: number }, to: { x: number; y: number }) => {
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', touchPoints: { x: number; y: number }[]) => session.send('Input.dispatchTouchEvent', { type, touchPoints })
    await touch('touchStart', [from])
    for (let i = 1; i <= 12; i++) await touch('touchMove', [{ x: from.x + ((to.x - from.x) * i) / 12, y: from.y + ((to.y - from.y) * i) / 12 }])
    await touch('touchEnd', [])
  }
  const tip = map.locator('[data-head]')
  await page.evaluate(() => scrollTo(0, 0))
  let at = await spot()
  const top = () => page.evaluate(() => scrollY)
  // From the dot a finger draws, and the page stands still.
  await finger(at, { x: at.x + 14 * at.unit, y: at.y + 1.5 * at.unit })
  await expect(tip).toBeVisible()
  expect(await top()).toBe(0)
  const drawn = await tip.getAttribute('transform')
  // Away from it a swipe moves the page and leaves the arrow alone.
  const far = { x: at.box.x + at.box.width * 0.8, y: at.box.y + at.box.height * 0.7 }
  await finger(far, { x: far.x, y: far.y - 160 })
  await expect.poll(top).toBeGreaterThan(40)
  await expect(tip).toHaveAttribute('transform', drawn!)
  await finger({ x: far.x, y: 300 }, { x: far.x - 90, y: 300 })
  await expect(tip).toHaveAttribute('transform', drawn!)
  // A tap still walks there. Behind a wall it says why, and the arrow stays.
  await page.evaluate(() => scrollTo(0, 0))
  at = await spot()
  await page.touchscreen.tap(at.x + 20 * at.unit, at.y + at.unit)
  await expect(page.getByText('That is behind a wall.')).toBeVisible()
  await expect(tip).toHaveAttribute('transform', drawn!)
  await page.touchscreen.tap(at.x + 15 * at.unit, at.y + 3 * at.unit)
  await expect(tip).not.toHaveAttribute('transform', drawn!)
})
