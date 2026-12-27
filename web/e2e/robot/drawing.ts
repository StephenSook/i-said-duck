import type { Page } from '@playwright/test'
import assert from 'node:assert/strict'
import { drawing } from './monkey.ts'
import { audit, monitor } from './audit.ts'
import { open } from './crawl.ts'

export async function torture(page: Page) {
  const errors = monitor(page)
  const session = await page.context().newCDPSession(page)
  const original = page.viewportSize()!
  const arrow = page.locator('[data-arrow] path').first()
  // Playwright calls a perfectly level line hidden, because it has no height. The head always has some.
  const head = page.locator('[data-arrow] [data-head]')
  const map = page.locator('.drawing')
  const lock = page.getByRole('button', { name: 'Lock my arrow' })
  for (const kind of ['point', 'dense', 'outside', 'touch', 'turn', 'hidden', 'pen']) {
    await open(page, '/')
    const { x, y } = await drawing(page)
    const width = (await map.boundingBox())!.width
    const dx = width / 20
    if (kind === 'touch') {
      const finger = { x, y, id: 1 }
      const second = { x: x + dx, y: y + 20, id: 2 }
      await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [finger] })
      finger.x += dx
      await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [finger] })
      await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [finger, second] })
      await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    } else if (kind === 'pen') {
      for (const type of ['mousePressed', 'mouseMoved', 'mouseReleased'] as const) {
        await session.send('Input.dispatchMouseEvent', {
          type,
          pointerType: 'pen',
          x: type === 'mousePressed' ? x : x + dx,
          y,
          button: 'left',
          buttons: type === 'mouseReleased' ? 0 : 1,
          force: type === 'mouseReleased' ? 0 : 0.6,
        })
      }
      await head.waitFor()
      const before = await arrow.getAttribute('d')
      await session.send('Input.dispatchMouseEvent', {
        type: 'mouseMoved',
        pointerType: 'pen',
        x: x + 2 * dx,
        y,
        buttons: 0,
      })
      assert.equal(await arrow.getAttribute('d'), before)
    } else {
      await page.mouse.move(x, y)
      await page.mouse.down()
      if (kind === 'dense') {
        await map.evaluate(
          (svg, { x, y, dx }) => {
            for (let i = 1; i < 5000; i++)
              svg.dispatchEvent(
                new PointerEvent('pointermove', {
                  pointerId: 1,
                  isPrimary: true,
                  bubbles: true,
                  buttons: 1,
                  clientX: x + (dx * (i % 4)) / 3,
                  clientY: y,
                }),
              )
          },
          { x, y, dx },
        )
      } else if (kind !== 'point') {
        await page.mouse.move(x + dx, y)
        await head.waitFor()
        if (kind === 'outside') {
          const before = await arrow.getAttribute('d')
          await page.mouse.move(1, 1)
          assert.equal(await arrow.getAttribute('d'), before)
        }
        if (kind === 'turn') {
          await page.setViewportSize({ width: original.height, height: original.width })
          await page.mouse.move(y, x)
        }
        if (kind === 'hidden') {
          await session.send('Emulation.setFocusEmulationEnabled', { enabled: false })
          const other = await page.context().newPage()
          await other.bringToFront()
          // Headless Chromium may keep both targets visible. Model the visibility API in that case.
          await page.evaluate(() => {
            if (document.hidden) return
            Object.defineProperties(document, {
              hidden: { value: true, configurable: true },
              visibilityState: { value: 'hidden', configurable: true },
            })
            document.dispatchEvent(new Event('visibilitychange'))
          })
          assert(await page.evaluate(() => document.hidden))
          await page.bringToFront()
          await other.close()
          await page.evaluate(() => {
            if (!Object.hasOwn(document, 'hidden')) return
            Reflect.deleteProperty(document, 'hidden')
            Reflect.deleteProperty(document, 'visibilityState')
            document.dispatchEvent(new Event('visibilitychange'))
          })
        }
      }
      await page.mouse.up()
      await page.setViewportSize(original)
    }
    if (kind === 'point') assert(await lock.isDisabled())
    else await head.waitFor()
    assert.deepEqual(await audit(page, errors, true), [], kind)
    await page.getByLabel(/No drawing/).selectOption({ index: 1 })
    await lock.click()
    await page.getByRole('heading', { name: 'Seat 2 of 5' }).waitFor()
    console.log('Drawing', kind)
  }
}
