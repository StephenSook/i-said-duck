import { expect, test, type Page } from '@playwright/test'
import { pathLength, pointAlong, readArrows } from '@duck/reader'
import constants from '@duck/contracts/constants.json' with { type: 'json' }
import type { Answer, Place, SceneRecord, Seat } from '@duck/contracts'
import scenes from '../../content/made-up/scenes.json' with { type: 'json' }
import places from '../../content/made-up/places.json' with { type: 'json' }

if (process.env.TABLE_CHROMIUM) test.use({ launchOptions: { executablePath: process.env.TABLE_CHROMIUM } })

test('the example repeats on an empty table and leaves chosen paths alone', async ({ page }) => {
  await page.clock.install({ time: 0 })
  await page.clock.pauseAt(10_000)
  await page.goto('/table', { waitUntil: 'networkidle' })
  const demo = page.locator('[data-idle-demo]')
  for (let i = 0; i < 2; i++) {
    await page.clock.fastForward(19_999)
    await expect(demo).toHaveCount(0)
    await page.clock.fastForward(1)
    await expect(demo).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(demo).toHaveCount(0)
  }
  const first = page.getByLabel('Seat 1 destination')
  await first.selectOption('Back yard')
  await first.blur()
  await page.clock.fastForward(20_000)
  await expect(demo).toHaveCount(0)
  await expect(first).toHaveValue('Back yard')
})

const choices = ['Back yard', 'The corner', 'Low road', 'Middle gap', 'Stay here']
const leaves = [0, 6, 2, 4, 0]
async function choose(page: Page) {
  await page.goto('/table')
  await expect(page.getByText(/All five are you/)).toBeVisible()

  for (const [i, place] of choices.entries()) {
    for (const [field, value] of [['place', place], ['leave', String(leaves[i])]] as const) {
      if (field === 'leave' && place === 'Stay here') continue
      const name = field + (i + 1)
      await page.locator('[name=' + name + ']').selectOption(value)
    }
  }
  await page.getByText('Open table').click()
}

test('the time sheet agrees with flat playback and the reader', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await choose(page)
  const { scene, spot, entryAt } = scenes[0] as unknown as SceneRecord
  const routes = (places as Record<string, Place[]>)[scene.id]!
  const answers: Answer[] = choices.map((name, i) => {
    const seat = (i + 1) as Seat
    const path = routes.find(p => p.name === name)?.routeFrom[seat] ?? [scene.players.find(p => p.seat === seat)!]
    return { seat, path, roundId: scene.id, stamp: null, endLevel: 0, leaveAt: leaves[i]! }
  })
  const reading = readArrows(answers, spot, [], entryAt)
  // Engines differ in the last bits of floating point path lengths.
  expect(Number(await page.locator('[data-open]').getAttribute('data-open'))).toBeCloseTo(reading.uncoveredFor, 12)
  await expect(page.getByRole('table')).toContainText('0.59 s')
  await expect(page.getByRole('table')).toContainText('Stays put')
  await expect(page.locator('section svg text').filter({ hasText: 'x2' })).toBeVisible()
  await expect(page.getByRole('table')).toContainText('11.4 s')
  for (const second of [0, 3.25, 6.5, 9, 18]) {
    await page.getByRole('slider').fill(String(second))
    await expect(page.locator('[data-second]').first()).toHaveAttribute('data-second', String(second))
    for (const a of answers) {
      const length = pathLength(a.path)
      const flat = pointAlong(a.path, length ? (second - a.leaveAt) * constants.runSpeed / length : 0)
      const marker = page.locator(`[data-seat="${a.seat}"] circle`)
      const { x, y } = await marker.evaluate(el => (el as SVGCircleElement).dataset)
      expect(Math.hypot(Number(x) - flat.x, Number(y) - flat.y)).toBeLessThan(0.001)
    }
  }
  await page.getByText('Turn right').click()
  const label = page.locator('[data-seat="1"] text')
  const before = await label.boundingBox()
  await page.keyboard.press('ArrowLeft')
  await expect.poll(() => label.boundingBox()).not.toEqual(before)
  await page.keyboard.press('3')
  await expect(page.getByRole('button', { name: '3', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('[data-seat="1"]').first()).toHaveAttribute('opacity', '0.45')
  await expect(page.locator('canvas').locator('..')).toHaveAttribute('aria-hidden', 'true')
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy()
})

test('flat playback survives missing WebGL', async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext
    Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
      value(this: HTMLCanvasElement, kind: string) {
        return kind.includes('webgl') ? null : Reflect.apply(original, this, [kind])
      },
    })
  })
  await choose(page)
  await expect(page.getByText(/3D is unavailable/)).toBeVisible()
  await expect(page.getByText(/spot stays open for 0.59 s after the first attacker goes in at 8 s/)).toBeVisible()
  await expect(page.locator('section [data-spot]')).toHaveAttribute('data-spot', 'open')
  await page.getByRole('slider').fill('15')
  await expect(page.locator('section [data-spot]')).toHaveAttribute('data-spot', 'shut')
})

test('turn, follow and recover from context loss', async ({ page }, info) => {
  await choose(page)
  const marker = page.locator('[data-seat="5"] circle')
  await marker.waitFor()
  const before = await marker.boundingBox()
  const canvas = (await page.locator('canvas').boundingBox())!
  const x = canvas.x + 50
  const y = canvas.y + 64
  if (info.project.use.hasTouch && info.project.use.browserName === 'chromium') {
    const session = await page.context().newCDPSession(page)
    for (const type of ['touchStart', 'touchMove', 'touchEnd'] as const) {
      await session.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: type === 'touchStart' ? x : x + 65, y }] })
    }
    const post = await marker.boundingBox()
    await page.touchscreen.tap(post!.x + post!.width / 2, post!.y - 28)
  } else {
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x + 65, y)
    await page.mouse.up()
    const post = await marker.boundingBox()
    const pointer = info.project.use.hasTouch ? page.touchscreen.tap.bind(page.touchscreen) : page.mouse.click.bind(page.mouse)
    await pointer(post!.x + post!.width / 2, post!.y - 28)
  }
  expect(await marker.boundingBox()).not.toEqual(before)
  await expect(page.getByRole('button', { name: '5', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await page.locator('canvas').evaluate(c => (c as HTMLCanvasElement).getContext('webgl2')!.getExtension('WEBGL_lose_context')!.loseContext())
  await expect(page.getByText(/3D is unavailable/)).toBeVisible()
  await expect(page.getByRole('table')).toContainText('11.4 s')
})

test('idle frames stop and twenty closes release contexts and heap', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'Forced garbage collection and heap sampling require CDP.')
  test.setTimeout(120_000)
  const session = await page.context().newCDPSession(page)
  await page.addInitScript(() => {
    const stats = { frames: 0, live: 0, created: 0 }
    const resources: WeakRef<object>[] = []
    Object.assign(window, { stats, retained: () => resources.filter(ref => ref.deref()).length })
    const raf = window.requestAnimationFrame.bind(window)
    window.requestAnimationFrame = cb => { stats.frames++; return raf(cb) }
    const original = HTMLCanvasElement.prototype.getContext
    const seen = new WeakSet()
    Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
      value(this: HTMLCanvasElement, ...args: unknown[]) {
        const gl = Reflect.apply(original, this, args)
        if (gl instanceof WebGL2RenderingContext && !seen.has(gl)) {
          seen.add(gl)
          resources.push(new WeakRef(gl), new WeakRef(this))
          for (const method of ['createBuffer', 'createProgram', 'createShader'] as const) {
            const create = gl[method].bind(gl)
            Object.defineProperty(gl, method, { value(...args: unknown[]) {
              const resource = Reflect.apply(create, gl, args)
              if (resource) resources.push(new WeakRef(resource))
              return resource
            } })
          }
          stats.live++
          stats.created++
          this.addEventListener('webglcontextlost', () => stats.live--, { once: true })
        }
        return gl
      },
    })
  })
  const stats = () => page.evaluate(() => (window as unknown as Window & { stats: { frames: number; live: number; created: number } }).stats)
  const heap = async () => {
    await session.send('HeapProfiler.collectGarbage')
    return (await session.send('Runtime.getHeapUsage')).usedSize
  }
  await choose(page)
  await page.locator('[data-open]').waitFor()
  await page.waitForTimeout(300)
  const idle = await stats()
  await page.waitForTimeout(500)
  expect((await stats()).frames).toBe(idle.frames)
  const close = async () => {
    await page.getByText('Change paths').click()
    await expect.poll(async () => (await stats()).live).toBe(0)
    await expect(page.locator('canvas')).toHaveCount(0)
  }
  await close()
  // Warm the shader and event caches before measuring a further twenty cycles.
  for (let i = 0; i < 8; i++) {
    await page.getByText('Open table').click()
    await page.locator('[data-open]').waitFor()
    await close()
  }
  const samples = [await heap()]
  for (let i = 1; i <= 20; i++) {
    await page.getByText('Open table').click()
    await page.locator('[data-open]').waitFor()
    expect((await stats()).live).toBe(1)
    await close()
    if (i % 5 === 0) samples.push(await heap())
  }
  console.log('After collection, bytes at 0, 5, 10, 15 and 20 closes', samples, await stats())
  expect((await stats()).created).toBe(29)
  expect(await page.evaluate(() => (window as unknown as { retained(): number }).retained())).toBe(0)
  // Allow runtime compilation and Playwright bookkeeping after warm-up.
  expect(samples.at(-1)! - samples[0]!).toBeLessThan(1024 * 1024)
})
