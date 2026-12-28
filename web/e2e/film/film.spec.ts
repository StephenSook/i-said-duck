import { expect, test } from '@playwright/test'
import { watch } from '../help.ts'
import { parts, prepare } from './parts.ts'
import { snapshot } from './hand.ts'
import { sizes } from './kit.ts'

for (const size of sizes) test.describe(`film at ${size.viewport.width}`, () => {
  test.use({ ...size })
  for (const part of parts) test(part.name, async ({ page, browserName }, info) => {
    test.skip(browserName !== 'chromium' || info.project.name !== 'laptop', 'One Chromium project runs both film sizes.')
    test.setTimeout(120_000)
    const faults = watch(page)
    const hand = await prepare(page, part)
    if (part.name === 'example') {
      const demo = page.getByRole('dialog', { name: 'Example' })
      await expect(demo).toBeVisible()
      const still = await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches)
      await expect(demo.locator('[data-arrow]')).toHaveCount(still ? 10 : 0)
    }
    expect(page.viewportSize()).toEqual(size.viewport)
    expect(await page.evaluate(() => devicePixelRatio)).toBe(size.deviceScaleFactor)
    expect((await snapshot(page)).madeUp).toBe(true)
    for (const step of part.steps) {
      await step.run(hand)
      const frame = await snapshot(page)
      expect(frame.words.trim()).not.toBe('')
      expect(frame.words).not.toMatch(/undefined|NaN/)
    }
    if (part.name === 'example') {
      const last = page.locator('dialog[open] .example-round').last()
      await expect(last.locator('[data-arrow]')).toHaveCount(5)
      await expect(last.locator('.big-words')).toHaveText('Seat 2 has the job.')
    }
    expect(faults).toEqual([])
  })
})

test('the browser sends timestamped JPEGs as the pointer moves', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'The recorder uses Chromium.')
  const h = await prepare(page, parts[0]!)
  const times: number[] = []
  h.cdp.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
    expect(data.startsWith('/9j/')).toBe(true)
    times.push(Number(metadata.timestamp))
    // The last frame can arrive while the page closes.
    h.cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {})
  })
  await h.cdp.send('Page.startScreencast', { format: 'jpeg', quality: 96 })
  await h.aim(page.getByRole('button', { name: 'Draw what you would do' }))
  await h.cdp.send('Page.stopScreencast')
  expect(times.length).toBeGreaterThan(1)
  expect(times.at(-1)!).toBeGreaterThan(times[0]!)
})

test('the pointer leaves the page and presses alone', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'The recorder uses Chromium.')
  const hand = await prepare(page, parts[0]!)
  const dot = page.getByTestId('film-pointer')
  await expect(dot).toHaveCSS('position', 'fixed')
  await expect(dot).toHaveCSS('pointer-events', 'none')
  await expect(dot).toHaveCSS('border-radius', '50%')
  const before = await page.getByRole('main').boundingBox()
  await dot.evaluate(e => e.remove())
  expect(await hand.page.getByRole('main').boundingBox()).toEqual(before)
})
