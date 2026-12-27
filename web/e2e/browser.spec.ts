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
    const fields = page.locator('textarea:visible, input[type=text]:visible, select:visible')
    await fields.first().waitFor()
    expect(await fields.evaluateAll(all => all.filter(el => parseFloat(getComputedStyle(el).fontSize) < 16).map(el => el.outerHTML.slice(0, 80)))).toEqual([])
    await whole(page)
  }
})
