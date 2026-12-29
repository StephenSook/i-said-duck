import { expect, test, type Page } from '@playwright/test'
import { answerAllFive, lock, pick, press, whole } from './help.ts'

test.use({ reducedMotion: 'reduce' })

async function replay(page: Page) {
  await page.goto('/')
  await press(page, 'Draw what you would do')
  await pick(page, 'Long gate')
  await page.getByLabel(/^Leave at/).fill('7')
  await lock(page).click()
  await press(page, 'Show it with 1 of 5')
  await press(page, 'Play it back')
  const slider = page.getByRole('slider', { name: /^Second/ })
  await slider.evaluate(e => e.scrollIntoView({ block: 'center' }))
  return slider
}

async function frame(page: Page, second: number) {
  const slider = page.getByRole('slider', { name: /^Second/ })
  await expect(slider).toHaveValue(String(second))
  await expect(slider).toHaveAccessibleName(new RegExp('^Second ' + Math.floor(second) + '\\.'))
  await expect(page.locator('.reveal label b').first()).toHaveText(String(Math.floor(second)))
  await expect(slider).toHaveAttribute('aria-valuetext', new RegExp('^Second ' + second + '\\. '))
  await whole(page)
  expect(await page.evaluate(() => scrollX)).toBe(0)
  const head = page.locator('[data-arrow="1"] [data-head]')
  await expect(head).toBeVisible()
  return head.evaluate(e => (e as SVGGraphicsElement).transform.baseVal.getItem(0).matrix.e)
}

test('the dot and arrow wait seven replay seconds, then follow the arrow keys both ways', async ({ page }) => {
  const slider = await replay(page)
  const start = await frame(page, 0)
  const dot = page.locator('[data-dot="1"] text')
  const x = await dot.getAttribute('x')
  for (let i = 1; i <= 14; i++) {
    await slider.press('ArrowRight')
    expect(await frame(page, i / 2)).toBe(start)
    await expect(dot).toHaveAttribute('x', x!)
  }
  await slider.press('ArrowUp')
  expect(await frame(page, 7.5)).toBeGreaterThan(start)
  await expect(dot).not.toHaveAttribute('x', x!)
  await slider.press('ArrowDown')
  expect(await frame(page, 7)).toBe(start)
  await slider.press('End')
  const end = await frame(page, 19)
  for (let i = 0; i < 19; i++) await slider.press('ArrowLeft')
  const mid = await frame(page, 9.5)
  expect(mid).toBeGreaterThan(start)
  expect(mid).toBeLessThan(end)
  await slider.press('Home')
  expect(await frame(page, 0)).toBe(start)
})

test('drag the thumb out and back, and hold it during play', async ({ page, hasTouch, browserName }) => {
  test.skip(!!hasTouch && browserName !== 'chromium', 'CDP touch input needs Chromium')
  const slider = await replay(page)
  const touch = hasTouch ? await page.context().newCDPSession(page) : null
  const down = async (x: number, y: number) => {
    if (touch) await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
    else {
      await page.mouse.move(x, y)
      await page.mouse.down()
    }
  }
  const move = async (x: number, y: number) => {
    if (touch) await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y }] })
    else await page.mouse.move(x, y, { steps: 5 })
  }
  const up = async () => {
    if (touch) await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    else await page.mouse.up()
  }
  const box = (await slider.boundingBox())!
  const y = box.y + box.height / 2
  const mid = box.x + box.width / 2
  const start = await frame(page, 0)
  await down(box.x + 8, y)
  await move(mid, y)
  const half = await frame(page, 9.5)
  await move(box.x + box.width - 1, y)
  const end = await frame(page, 19)
  expect(end).toBeCloseTo(28.5)
  expect(start).toBeLessThan(half)
  expect(half).toBeLessThan(end)
  await move(mid, y)
  expect(await frame(page, 9.5)).toBeCloseTo(half)
  await move(box.x + 1, y)
  expect(await frame(page, 0)).toBe(start)
  await up()

  await slider.fill('8')
  await page.getByRole('button', { name: 'Play', exact: true }).click()
  await expect(slider).not.toHaveValue('8')
  const track = (await slider.boundingBox())!
  const value = Number(await slider.inputValue())
  await down(track.x + 8 + (track.width - 16) * value / 19, track.y + track.height / 2)
  const held = await slider.inputValue()
  const arrow = page.locator('[data-arrow="1"] [data-head]')
  const position = await arrow.getAttribute('transform')
  await page.waitForTimeout(350)
  expect(await slider.inputValue()).toBe(held)
  await expect(arrow).toHaveAttribute('transform', position!)
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible()
  await up()
  if (touch) {
    const swipe = await slider.evaluateHandle(e => {
      const { left, top } = e.getBoundingClientRect()
      const beside = left - 5
      const root = document.scrollingElement!
      const start = {
        before: scrollY, room: root.scrollHeight - root.clientHeight - scrollY,
        beside, y: top, hit: document.elementFromPoint(beside, top)?.tagName, target: '',
      }
      // A finger can hit a nearby control even when the point is outside it.
      document.addEventListener('touchstart', event => {
        start.target = (event.target as Element).tagName
      }, { once: true, capture: true, passive: true })
      return start
    })
    const { before, room, beside, y, hit } = await swipe.jsonValue()
    expect(room, 'room to scroll below the slider').toBeGreaterThan(0)
    expect(beside).toBeGreaterThan(0)
    expect(hit).toBeDefined()
    expect(hit).not.toBe('INPUT')
    await down(beside, y)
    for (const dy of [15, 50, 100, 150]) await move(beside, y - dy)
    await up()
    const { target } = await swipe.jsonValue()
    await swipe.dispose()
    expect(target).toBeTruthy()
    await expect.poll(() => page.evaluate(() => scrollY), { message: `Point on ${hit}, touch on ${target}, ${room}px left` }).toBeGreaterThan(before)
    expect(await slider.inputValue()).toBe(held)
    await whole(page)
  }
})

test('the round clock stops before the hand of the coach', async ({ page }) => {
  const five = ['The corner', 'The corner', 'stay', 'Back yard', 'Low road']
  await page.goto('/')
  await press(page, 'Draw what you would do')
  await answerAllFive(page, five)
  await press(page, 'Change the words')
  await press(page, 'Try it on a similar round')
  await answerAllFive(page, five)
  await press(page, 'Put both side by side')
  const slider = page.getByRole('slider', { name: 'Round time' })
  const hand = page.locator('.look-over .edge-hands path')
  for (const width of [320, 390, 768, 1366]) {
    await page.setViewportSize({ width, height: 768 })
    await expect(hand.first()).toBeAttached()
    const { right, top, bottom } = await slider.evaluate(e => e.getBoundingClientRect().toJSON())
    const touching = await hand.evaluateAll((parts, bar) => parts.filter(p => {
      const box = p.getBoundingClientRect()
      return box.width && box.left < bar.right && box.top < bar.bottom && box.bottom > bar.top
    }).length, { right, top, bottom })
    expect(touching, `${width} px`).toBe(0)
  }
})
