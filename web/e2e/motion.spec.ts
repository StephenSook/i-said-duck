import { expect, test, type Page } from '@playwright/test'
import { frameLimit, frameShareLimit, longestFrameLimit } from '../../scripts/check_size.ts'
import { pick, press, TAB } from './help.ts'

const path = '/look/kit'
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const pose = (page: Page, selector: string) => page.locator(selector).evaluateAll(nodes =>
  nodes.map(n => [getComputedStyle(n).transform, getComputedStyle(n).opacity]))
type FrameWindow = Window & { frameTimes?: Promise<number[]> }
/** Counts frames from just before the press, so a slow first picture counts too. */
async function frameTimes(page: Page, act: () => Promise<void>) {
  await page.evaluate(async () => {
    const next = () => new Promise<number>(resolve => requestAnimationFrame(resolve))
    let before = await next()
    const started = before
    ;(window as FrameWindow).frameTimes = (async () => {
      const frames: number[] = []
      while (before - started < 2700) {
        const now = await next()
        frames.push(now - before)
        before = now
      }
      return frames
    })()
  })
  await act()
  return page.evaluate(() => (window as FrameWindow).frameTimes!)
}
function smooth(name: string, frames: number[]) {
  const slow = frames.filter(frame => frame > frameLimit).length
  const worst = Math.max(...frames)
  console.log(`${name}: ${frames.length} frames, ${slow} over ${frameLimit} ms, worst ${worst.toFixed(1)} ms`)
  expect(frames.length, 'at least 60 frames were counted').toBeGreaterThanOrEqual(60)
  expect(worst, 'no frame was over the maximum').toBeLessThanOrEqual(longestFrameLimit)
  expect(slow / frames.length, 'no more than the allowed share of frames was slow').toBeLessThanOrEqual(frameShareLimit)
}

test('kit stays out of the first page', async ({ page }) => {
  await page.goto('/')
  await page.locator('h1').first().waitFor()
  expect(await page.evaluate(() => performance.getEntriesByType('resource').map(r => r.name).filter(n => /Kit-|gsap/i.test(n)))).toEqual([])
})

test('modal focus, scoped keys, scene status, history and skip', async ({ page }) => {
  await page.goto(path)
  await button(page, 'Menu').click()
  await expect(button(page, 'Close')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(button(page, 'Menu')).toBeFocused()
  await page.keyboard.press('ArrowLeft')
  const status = page.getByRole('status')
  await expect(status).toHaveText('1. Say it')
  await page.locator('.wheel').focus()
  await page.keyboard.press('ArrowLeft')
  await expect(status).toHaveText('4. Fix it')
  await expect(page.locator('.scene[inert]')).toHaveCount(3)
  await page.keyboard.press(TAB)
  await expect(button(page, 'Back')).toBeFocused()
  await page.keyboard.press('ArrowRight')
  await expect(status).toHaveText('1. Say it')
  await button(page, 'Show sky').dblclick()
  await expect(page).toHaveURL(/sky=1/)
  await page.goBack()
  await expect(page).toHaveURL(/kit$/)
  await page.getByText('Skip cards').click()
  await expect(page.locator('.split-word')).toBeInViewport()
})

test('all parts are still under reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto(path)
  await expect(page.getByRole('heading', { name: 'Motion kit' })).toBeVisible()
  await expect(page.locator('h1')).toHaveText('Motion kit')
  await expect(page.locator('.plain-list li')).toHaveCount(4)
  await button(page, 'Show sky').hover()
  await button(page, 'Show sky').click()
  for (const name of ['Menu', 'Details']) {
    await button(page, name).click()
    await expect(page.locator('dialog[open]')).toBeVisible()
    await button(page, 'Close').click()
    await expect(page.locator('dialog[open]')).toHaveCount(0)
  }
  await button(page, 'Next').click()
  await expect(page.getByText('Getting clouds')).toHaveCount(0)
  await expect(page.getByRole('status')).toHaveText('2. Draw it')
  await page.locator('footer').scrollIntoViewIfNeeded()
  const parts = '.glyph,.bounce,.paint,.disc,.scene,.plain-list li,.double-frame div,.drift div,.peek svg'
  const before = await pose(page, parts)
  await page.waitForTimeout(250)
  expect(await pose(page, parts)).toEqual(before)
  expect(await page.locator('.glyph,.drift div,.double-frame div,.peek svg').evaluateAll(nodes =>
    nodes.every(n => getComputedStyle(n).transform === 'none' && getComputedStyle(n).opacity === '1'))).toBeTruthy()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy()
})

test('drawing, pause and visibility stop the footer loop', async ({ page }) => {
  await page.addInitScript(() => {
    const request = window.requestAnimationFrame.bind(window)
    window.requestAnimationFrame = callback => request(t => {
      const root = document.documentElement
      root.dataset.frames = String(Number(root.dataset.frames ?? 0) + 1)
      callback(t)
    })
  })
  await page.goto(path)
  const figures = '.peek svg'
  await page.locator('footer').scrollIntoViewIfNeeded()
  const first = await pose(page, figures)
  await expect.poll(() => pose(page, figures)).not.toEqual(first)
  // The opening title moves for 0.9 s of its own. Let it end, so only the loop is under test.
  await page.waitForTimeout(1000)
  await button(page, 'Pause loops').click()
  const still = async () => {
    await page.waitForTimeout(200)
    const before = await pose(page, figures)
    const scheduled = await page.evaluate(() => document.documentElement.dataset.frames)
    await page.waitForTimeout(200)
    expect(await page.evaluate(() => document.documentElement.dataset.frames)).toBe(scheduled)
    expect(await pose(page, figures)).toEqual(before)
  }
  await still()
  await button(page, 'Resume loops').click()
  await page.evaluate(() => scrollTo(0, 0))
  await page.waitForTimeout(150)
  await still()
  await button(page, 'Menu').click()
  await button(page, 'Start drawing').click()
  await page.keyboard.press('Escape')
  await page.locator('footer').scrollIntoViewIfNeeded()
  await still()
})

test('4x CPU frame intervals and layout shifts', async ({ page }, info) => {
  test.skip(info.project.name !== 'laptop')
  test.skip(info.project.use.browserName !== 'chromium', 'CPU throttling and layout shift tracing require CDP.')
  const client = await page.context().newCDPSession(page)
  await client.send('Emulation.setCPUThrottlingRate', { rate: 4 })
  await page.goto(path)
  await page.locator('h1').waitFor()
  await page.evaluate(() => document.fonts.ready)
  const stats = await page.evaluate(async () => {
    const shifts: number[] = []
    const observer = new PerformanceObserver(list => {
      for (const entry of list.getEntries()) shifts.push((entry as PerformanceEntry & { value: number }).value)
    })
    observer.observe({ type: 'layout-shift' })
    const frames: number[] = []
    document.querySelector<HTMLButtonElement>('.wheel-nav button')!.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }))
    const start = performance.now()
    let prev = start
    while (prev - start < 1050) {
      const now = await new Promise<number>(r => requestAnimationFrame(r))
      if (prev !== start) frames.push(now - prev)
      prev = now
    }
    observer.disconnect()
    frames.sort((a, b) => a - b)
    return { frames: frames.length, median: frames[Math.floor(frames.length / 2)], p95: frames[Math.floor(frames.length * .95)], worst: frames.at(-1), shifts }
  })
  console.log('4x wheel, milliseconds', stats)
  // Linux moves a letter by a part of a pixel now and then, which scores about 0.000004. Nobody can see that.
  // 0.001 is one hundredth of the 0.1 that counts as a good page.
  expect(stats.shifts.reduce((a, b) => a + b, 0)).toBeLessThan(0.001)
})

test('laptop frames stay smooth while arrows open and play back', async ({ page }, info) => {
  // CI keeps the slow-phone LCP check. Frame smoothness is a laptop promise, so MOTION_CHECK=1 runs its exact table limits on a person's laptop instead of inventing easier numbers for CI's missing graphics card.
  test.skip(!process.env.MOTION_CHECK, 'Run on a laptop with MOTION_CHECK=1')
  test.skip(info.project.name !== 'laptop')
  test.skip(info.project.use.browserName !== 'chromium')
  test.setTimeout(120_000)
  const places = ['Back yard', 'Back yard', 'Home wall', 'Home wall', 'Long gate']
  for (let run = 1; run <= 3; run++) {
    await page.goto('/')
    await page.evaluate(() => sessionStorage.clear())
    await page.reload()
    await press(page, 'Draw what you would do')
    for (const place of places) {
      await pick(page, place)
      await press(page, 'Lock my arrow')
    }
    smooth(`Reveal ${run}`, await frameTimes(page, () => press(page, 'Skip')))
    await expect(page.getByRole('button', { name: 'Change the words' })).toBeVisible()
    smooth(`Play it back ${run}`, await frameTimes(page, () => press(page, 'Play it back')))
    await expect.poll(async () => Number(await page.getByRole('slider').inputValue())).toBeGreaterThan(0)
  }
})

test('ten seeded interruptions per move', async ({ page }, info) => {
  test.skip(info.project.name !== 'laptop')
  test.setTimeout(240_000)
  let seed = 7219
  const random = () => ((seed = (Math.imul(seed, 1_664_525) + 1_013_904_223) >>> 0) / 2 ** 32)
  const interrupt = async (ms: number) => {
    await page.waitForTimeout(Math.floor(ms * (.05 + random() * .9)))
    if (random() < .5) await page.keyboard.press('Shift')
    else await page.evaluate(() => document.body.click())
  }
  const click = (name: string) => button(page, name).dispatchEvent('click', { detail: 1 })
  const matrix = (selector: string) => page.locator(selector).first().evaluate(node => {
    const { a, b, e, f } = new DOMMatrix(getComputedStyle(node).transform)
    return [a, b, e, f]
  })
  for (let n = 0; n < 10; n++) {
    await page.goto(path)
    await page.locator('h1').waitFor()
    await interrupt(900)
    expect(await page.locator('h1 .glyph').evaluateAll(nodes => nodes.every(node =>
      new DOMMatrix(getComputedStyle(node).transform).isIdentity && getComputedStyle(node).opacity === '1'))).toBeTruthy()
    const menu = button(page, 'Menu')
    await menu.dispatchEvent('pointermove', { pointerType: 'mouse' })
    for (const [event, duration, scale] of [['pointerover', 400, 1.06], ['pointerdown', 120, .97], ['pointerup', 120, 1], ['pointerover', 400, 1.06], ['pointerout', 200, 1]] as const) {
      await menu.dispatchEvent('pointermove', { pointerType: 'mouse' })
      await menu.dispatchEvent(event, { pointerType: 'mouse' })
      await interrupt(duration)
      expect((await matrix('.milk'))[0]).toBeCloseTo(scale)
    }
    for (const name of ['Menu', 'Details']) {
      await click(name)
      await interrupt(name === 'Menu' ? 500 : 400)
      expect(await matrix('dialog[open]')).toEqual([1, 0, 0, 0])
      await click('Close')
      await interrupt(200)
      await expect(button(page, name)).toBeFocused()
    }
    await click('Next')
    await interrupt(1000)
    expect((await matrix('.disc'))[1]).toBeCloseTo(-1)
    await click('Show sky')
    await expect(page.locator('.sky-stage')).toHaveCount(1)
    await interrupt(700)
    expect(await page.locator('.paint').evaluate(node => node.getBoundingClientRect().left >= innerWidth)).toBeTruthy()
    await page.mouse.move(5 + n, 5)
    await page.locator('.double-frame').scrollIntoViewIfNeeded()
    await interrupt(800)
    const [a, b] = await matrix('.double-frame > div')
    expect(Math.hypot(a!, b!)).toBeCloseTo(1)
    expect(Math.atan2(b!, a!)).toBeCloseTo(7 * Math.PI / 180)
    for (const section of ['.drift', '.stack', '.split-word']) {
      await page.locator(section).evaluate((node, fraction) => {
        const rect = node.getBoundingClientRect()
        scrollBy(0, rect.top + (node.matches('.stack') ? fraction * (rect.height - innerHeight) : (fraction - .75) * innerHeight))
      }, random())
      await page.waitForTimeout(70)
      const target = section + ' :is(li,.glyph,div)'
      const before = await pose(page, target)
      await interrupt(50)
      expect(await pose(page, target)).toEqual(before)
    }
    await page.locator('footer').scrollIntoViewIfNeeded()
    await page.waitForTimeout(Math.floor(random() * 2000))
    await click('Pause loops')
    await expect(button(page, 'Resume loops')).toHaveAttribute('aria-pressed', 'true')
    const frozen = await pose(page, '.peek svg')
    await page.waitForTimeout(80)
    expect(await pose(page, '.peek svg')).toEqual(frozen)
    // The next visit in this tab remembers the switch.
    await click('Resume loops')
    await expect(button(page, 'Pause loops')).toHaveAttribute('aria-pressed', 'false')
    await page.evaluate(() => scrollTo(0, 0))
  }
})

test('curtain finishes with pending and failed content', async ({ page }) => {
  let release!: () => void
  const pending = new Promise<void>(resolve => { release = resolve })
  await page.route('**/Sky-*.js', async route => {
    await pending
    await route.abort()
  })
  await page.goto(path)
  await button(page, 'Show sky').click()
  await expect(page.getByText('Getting clouds')).toBeVisible()
  await expect(page.locator('.paint')).toBeInViewport()
  await expect(page.locator('.paint')).not.toBeInViewport()
  await button(page, 'Next').click()
  await expect(page.getByText('2. Draw it')).toBeVisible()
  release()
  await expect(page.getByRole('alert')).toContainText('Reload')
  await button(page, 'Show sun').click()
  await expect(page.getByRole('alert')).toHaveCount(0)
})
