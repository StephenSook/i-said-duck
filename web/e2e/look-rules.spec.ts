// Walks every page and measures what the browser really shows: contrast in the pixels, text size, places to press,
// words that are cut off or lie on each other, focus rings, 200% zoom, and movement with reduced motion on.
// It also times the first button on a slow phone and weighs what was sent before it. One worker only: see playwright.look.config.ts.
import { test, expect, type Browser, type BrowserContext, type Locator, type Page, type Route, type TestInfo } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { unexpected, type Known } from '../../scripts/check_look.ts'
import { add, budgets, excess, laptopLimit, lcpLimit, measure, phoneLimit } from '../../scripts/check_size.ts'
import { TAB, answerAllFive, openTabs, watch } from './help.ts'
import { paint as checkPaint, restingPicture } from './eyes.ts'
import { bothTeams } from '../src/habits/fake.ts'

// Tracing injects scripts and takes snapshots under CPU throttling. The walk
// already captures two full-page bitmaps per state to measure glyph contrast.
test.use({ trace: 'off' })

const DIST = new URL('../dist/', import.meta.url).pathname
const START = 'Draw what you would do'

/** The middle one of an odd number of tries, held against a limit from the rule book. */
function timing(times: number[], limit: number, name: string) {
  const median = times.toSorted((a, b) => a - b)[(times.length - 1) / 2]
  if (times.length < 3 || median === undefined || !(median <= limit)) throw Error(`${name}: ${median} ms, the limit is ${limit} ms`)
  return median
}

/**
 * Presses the first button the moment it can be pressed. Marks three moments: the button exists, the button is on the
 * screen with nothing over it, and what the press asked for is there. It looks at every change of the page and at every
 * frame, because a file of styles or a font can move a button without any change in the page itself.
 */
const pressAtOnce = (start: string) => {
  const once = (name: string) => { if (!performance.getEntriesByName(name).length) performance.mark(name) }
  let pressed = false
  let over = false
  const look = () => {
    if (over) return
    if (document.querySelector('h1')?.textContent.trim() === 'Seat 1 of 5') {
      once('seat-ready')
      over = true
      return observer.disconnect()
    }
    const button = [...document.querySelectorAll('button')].find((b) => b.textContent === start)
    if (!button || button.disabled || pressed) return
    once('button-there')
    const b = button.getBoundingClientRect()
    if (!button.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2))) return
    once('first-action')
    pressed = true
    button.click()
  }
  const observer = new MutationObserver(look)
  observer.observe(document, { childList: true, subtree: true, characterData: true })
  const frame = () => { look(); if (!over) requestAnimationFrame(frame) }
  requestAnimationFrame(frame)
}
type Came = { path: string; from: number; to: number }
const came = (page: Page) =>
  page.evaluate(() => {
    const files = [...performance.getEntriesByType('navigation'), ...performance.getEntriesByType('resource')] as PerformanceResourceTiming[]
    return files.filter((f) => f.responseEnd > 0 && f.name.startsWith(location.origin))
      .map((f): Came => ({ path: f.entryType === 'navigation' ? '/index.html' : new URL(f.name).pathname, from: f.startTime, to: f.responseEnd }))
  })
const mark = (page: Page, name: string) => page.evaluate((n) => performance.getEntriesByName(n)[0]?.startTime ?? Infinity, name)
const isText = (f: string) => /\.(html|css|js)$/.test(f)
const isFont = (f: string) => f.startsWith('/fonts/')
const SLOW_PHONE = { latency: 150, bytes: 200000, cpu: 4 }
type PaintWindow = Window & { largestPaints?: number[] }
const watchLargestPaint = () => {
  const w = window as PaintWindow
  w.largestPaints = []
  new PerformanceObserver((list) => w.largestPaints!.push(...list.getEntries().map((entry) => entry.startTime)))
    .observe({ type: 'largest-contentful-paint', buffered: true })
}
async function throttle(page: Page, line: { latency: number; bytes: number; cpu: number }) {
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Network.enable')
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: true })
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: line.latency, downloadThroughput: line.bytes, uploadThroughput: line.bytes })
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: line.cpu })
}

/** Opens the first page with nothing kept from before, and presses the button at once. Times are from the start of the visit. */
async function coldStart(browser: Browser, info: TestInfo, line: { latency: number; bytes: number; cpu: number }) {
  const { viewport, hasTouch, isMobile, baseURL } = info.project.use
  const page = await browser.newPage({ viewport, hasTouch, isMobile, baseURL })
  const errors = watch(page)
  try {
    await throttle(page, line)
    await page.addInitScript(pressAtOnce, START)
    // Wait for load before Playwright's own waiting script goes in, so that script is outside the measured time.
    await page.goto('/')
    await page.waitForFunction(() => performance.getEntriesByName('seat-ready').length, {}, { timeout: 15000 })
    const [there, action, seat] = [await mark(page, 'button-there'), await mark(page, 'first-action'), await mark(page, 'seat-ready')]
    expect(errors).toEqual([])
    return { there, action, seat, files: await came(page) }
  } finally {
    await page.close()
  }
}
async function largestPaint(browser: Browser, info: TestInfo) {
  const { viewport, hasTouch, isMobile, baseURL } = info.project.use
  const page = await browser.newPage({ viewport, hasTouch, isMobile, baseURL })
  try {
    await throttle(page, SLOW_PHONE)
    await page.addInitScript(watchLargestPaint)
    await page.goto('/')
    await page.getByRole('button', { name: START }).waitFor()
    await page.evaluate(() => document.fonts.ready)
    await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
    const paints = await page.evaluate(() => (window as PaintWindow).largestPaints ?? [])
    if (!paints.length) throw Error('Slow phone LCP: no largest picture or text was painted')
    return paints.at(-1)!
  } finally {
    await page.close()
  }
}
const round = (all: number[]) => all.map((n) => Math.round(n)).join(', ')

test('a cold slow phone: the press works in time, and only the files we weigh come first', async ({ browser }, info) => {
  test.skip(info.project.name !== 'phone')
  test.setTimeout(90000)
  const needed = measure(DIST)
  const text = needed.files.filter(isText).sort()
  const tries = []
  for (let i = 0; i < 3; i++) tries.push(await coldStart(browser, info, SLOW_PHONE))
  console.log('Slow phone in ms: button there', round(tries.map((t) => t.there)), '| button works', round(tries.map((t) => t.action)), '| seat 1 on the screen', round(tries.map((t) => t.seat)), '| limit', phoneLimit)
  console.log('Before the first button', needed.critical, 'of', budgets.critical, 'bytes. Fonts', needed.fonts, 'of', budgets.fonts)
  for (const { there, files } of tries) {
    // Any other file on the line while a weighed file is still coming slows the button down. The rest is fetched ahead, after that.
    const last = Math.max(...files.filter((f) => text.includes(f.path)).map((f) => f.to))
    expect(files.filter((f) => isText(f.path) && f.from < last).map((f) => f.path).sort(), 'on the line before the button').toEqual(text)
    expect(last, 'the button came after the last file we weigh').toBeLessThanOrEqual(there)
  }
  expect(excess({ critical: needed.critical, fonts: needed.fonts })).toEqual([])
  // The limit is for the whole action. A button that takes a press and then waits is not a first button that works.
  timing(tries.map((t) => t.seat), phoneLimit, 'Slow phone, seat 1')
})

test('a cold slow phone: the largest picture or text paints in time', async ({ browser }, info) => {
  test.skip(info.project.name !== 'phone')
  test.skip(info.project.use.browserName !== 'chromium')
  test.setTimeout(90000)
  const times = []
  for (let i = 0; i < 3; i++) times.push(await largestPaint(browser, info))
  console.log('Slow phone LCP in ms:', round(times), '| limit', lcpLimit)
  timing(times, lcpLimit, 'Slow phone LCP')
})

test('a cold laptop: the press works in time', async ({ browser }, info) => {
  test.skip(info.project.name !== 'laptop')
  test.setTimeout(90000)
  const tries = []
  // A home line: 40 ms there and back, 10 Mbit a second, and the processor as it is.
  for (let i = 0; i < 5; i++) tries.push(await coldStart(browser, info, { latency: 40, bytes: 1250 * 1000, cpu: 1 }))
  console.log('Laptop in ms: button there', round(tries.map((t) => t.there)), '| button works', round(tries.map((t) => t.action)), '| seat 1 on the screen', round(tries.map((t) => t.seat)), '| limit', laptopLimit)
  timing(tries.map((t) => t.seat), laptopLimit, 'Laptop, seat 1')
})

test('the first button works with the weighed files alone, while the fonts and all others never come', async ({ page }) => {
  const needed = measure(DIST).files
  const held: string[] = []
  // Never answered. A file the button waits for and nobody weighed would leave the page without a button.
  await page.route((url) => !needed.filter(isText).includes(url.pathname === '/' ? '/index.html' : url.pathname), (route) => void held.push(new URL(route.request().url()).pathname))
  await page.addInitScript(pressAtOnce, START)
  await page.goto('/', { waitUntil: 'commit' })
  await expect.poll(() => mark(page, 'first-action'), { timeout: 15000, message: 'the button is on the screen and takes the press' }).toBeLessThan(Infinity)
  // The press was taken: the page says so, and waits for the next step, which is held.
  await expect(page.getByRole('button', { name: 'One moment' })).toBeVisible()
  await expect(button(page, 'Play the example')).toHaveCount(0)
  expect(held.filter(isFont).sort()).toEqual(needed.filter(isFont).sort())
  expect(held.filter(isFont).length).toBeGreaterThan(0)
  expect(held.filter(isText).length, 'the next step was held as well').toBeGreaterThan(0)
  expect(await page.evaluate(() => document.fonts.status)).toBe('loading')
  await page.unrouteAll({ behavior: 'ignoreErrors' })
})

test('the whole first action works while the fonts are still on their way', async ({ page }) => {
  const held: string[] = []
  await page.route('**/fonts/**', (route) => void held.push(new URL(route.request().url()).pathname))
  await page.addInitScript(pressAtOnce, START)
  await page.goto('/', { waitUntil: 'commit' })
  await expect.poll(() => mark(page, 'seat-ready'), { timeout: 15000, message: 'seat 1 is on the screen' }).toBeLessThan(Infinity)
  expect(held.length).toBeGreaterThan(0)
  await page.unrouteAll({ behavior: 'ignoreErrors' })
})

/** Widths and heights people really have, with and without the bars of the browser, and the edges of our own rules. */
const SCREENS = [[320, 568], [360, 640], [360, 740], [360, 800], [360, 840], [360, 900], [375, 667], [375, 812], [390, 664], [390, 844], [393, 852], [412, 732], [412, 824], [412, 915], [430, 839], [430, 840], [430, 932], [480, 960], [600, 960], [767, 969], [768, 970], [768, 1024], [780, 1139], [820, 1180], [844, 390], [1023, 1140], [1024, 768], [1280, 720], [1366, 768], [1440, 900], [1920, 1080]] as const
test('the first button is on the screen at every size, before and after the fonts come', async ({ page }, info) => {
  test.skip(info.project.name !== 'laptop')
  const waiting: Route[] = []
  let hold = true
  await page.route('**/fonts/**', (route) => (hold ? void waiting.push(route) : route.continue()))
  await page.goto('/', { waitUntil: 'commit' })
  await button(page, START).waitFor()
  const off: string[] = []
  const look = async (when: string) => {
    for (const [width, height] of SCREENS) {
      await page.setViewportSize({ width, height })
      // At some sizes the button stands after the map, as another element. Let the page settle before asking for it.
      await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))))
      const out = await button(page, START).evaluate((b) => {
        const r = b.getBoundingClientRect()
        const on = r.top >= 0 && r.left >= 0 && r.bottom <= innerHeight && r.right <= innerWidth && b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
        return on ? '' : `its lower edge is at ${Math.round(r.bottom)}`
      })
      if (out) off.push(`${width} by ${height}, ${when}: ${out}`)
    }
  }
  await look('before the fonts')
  expect(waiting.length, 'the fonts were held').toBeGreaterThan(0)
  hold = false
  for (const route of waiting) await route.continue()
  await page.evaluate(() => document.fonts.ready)
  expect(await page.evaluate(() => [...document.fonts].filter((f) => f.status === 'loaded').length), 'the fonts are here now').toBeGreaterThan(0)
  await look('with the fonts')
  expect(off).toEqual([])
})

test('everything on the first load', async ({ page }) => {
  await page.goto('/', { waitUntil: 'networkidle' })
  await expect(page.getByRole('button', { name: START })).toBeVisible()
  // The question which season to load is not a file. It is asked once, and the answer is a few bytes.
  const all = (await came(page)).map((f) => f.path)
  expect(all.filter((f) => f === '/solo/now')).toHaveLength(1)
  const files = all.filter((f) => f !== '/solo/now')
  const { fonts, scripts, total } = add(DIST, files)
  console.log('First load in bytes: scripts', scripts, 'of', budgets.scripts, ', fonts', fonts, 'of', budgets.fonts, ', total', total, 'of', budgets.total, 'in', files.length, 'files')
  expect(fonts, 'the fonts are in the count').toBeGreaterThan(0)
  expect(excess({ fonts, scripts, total })).toEqual([])
})

const controls =
  'button,input:not([type=hidden]),textarea,select,summary,a[href],[role=button],[role=link],[tabindex]:not([tabindex="-1"])'
async function audit(page: Page, { first = false, zoom = false } = {}) {
  await page.evaluate(async () => {
    await document.fonts.ready
    scrollTo(0, 0)
  })
  await page.mouse.move(0, 0)
  const changed = await page.evaluate(async () => {
    const names = ['x', 'y', 'width', 'height', 'opacity', 'transform', 'fill', 'd', 'stroke-dasharray']
    const frame = () =>
      new Map([...document.body.querySelectorAll('*')].map((e) => {
        const { x, y, width, height } = e.getBoundingClientRect()
        const style = getComputedStyle(e)
        return [e, [Math.round(x + scrollX), Math.round(y + scrollY), width, height, style.opacity, style.transform, style.fill, e.getAttribute('d'), e.getAttribute('stroke-dasharray')]]
      }))
    const tick = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
    await tick()
    const before = frame()
    await tick()
    await tick()
    const after = frame()
    const moved: string[] = []
    for (const e of new Set([...before.keys(), ...after.keys()])) {
      const [was, is] = [before.get(e), after.get(e)]
      const what = !was ? 'came' : !is ? 'left' : names.filter((_, i) => was[i] !== is[i]).map((n) => `${n} ${was[names.indexOf(n)]} to ${is[names.indexOf(n)]}`).join(', ')
      if (what) moved.push(`${e.localName}.${e.getAttribute('class') ?? ''} ${what}`)
    }
    for (const a of document.getAnimations()) if (a.playState === 'running') moved.push('runs ' + ((a as CSSAnimation).animationName ?? (a as CSSTransition).transitionProperty ?? 'an animation'))
    return moved.length ? moved.length + ' parts, ' + moved.slice(0, 3).join(' | ') : ''
  })
  // A picture of the whole page moves a bar that sticks to the window, so for the paint checks it lies in its own place.
  await page.addStyleTag({ content: '.lock-bar, .retry { position: static !important }' })
  const normal = await restingPicture(page, { fullPage: true, scale: 'css' })
  const edges = await checkPaint(page, normal, 'edges')
  // Keep backgrounds, borders, SVG strokes and art in place. Only remove glyph fills.
  const blank = await restingPicture(page, {
    fullPage: true,
    scale: 'css',
    style:
      '* ,*::placeholder {-webkit-text-fill-color:transparent!important} svg text,svg tspan{fill-opacity:0!important}',
  })
  await page.keyboard.press(TAB)
  await page.evaluate(() => scrollTo(0, 0))
  const seen = await page.evaluate(
    async ({ normal, blank, controls, first, changed }) => {
      const issues: string[] = []
      const looked = { words: 0, controls: 0 }
      const pixels = async (data: string) => {
        const img = new Image()
        img.src = 'data:image/png;base64,' + data
        await img.decode()
        const canvas = document.createElement('canvas')
        canvas.width = img.width
        canvas.height = img.height
        const ctx = canvas.getContext('2d')!
        ctx.drawImage(img, 0, 0)
        return ctx.getImageData(0, 0, img.width, img.height)
      }
      const [paint, bg] = await Promise.all([pixels(normal), pixels(blank)])
      const lum = (r: number, g: number, b: number) => {
        const linear = (n: number) => (n <= 10 ? n / 3294.6 : ((n / 255 + 0.055) / 1.055) ** 2.4)
        return 0.05 + 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b)
      }
      const visible = (e: Element) =>
        e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && e.getBoundingClientRect().width > 0
      if (document.documentElement.scrollWidth > document.documentElement.clientWidth + 1)
        issues.push(
          'sideways scroll ' + (document.documentElement.scrollWidth - document.documentElement.clientWidth) + 'px',
        )
      if ([...document.querySelectorAll('h1')].filter(visible).length !== 1) issues.push('one h1 required')
      if (changed) issues.push('reduced motion ' + changed)
      // With a menu or a sheet open, the page behind it is out of reach and dimmed on purpose.
      const scope = document.querySelector(':modal') ?? document.body
      const wide = document.documentElement.clientWidth
      const canvas = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!
      const lines: { x: number; y: number; right: number; bottom: number; label: string }[] = []
      /** Slid out of sight inside a part that scrolls by itself, like a wide table. */
      const slidAway = (e: Element, r: DOMRect) => {
        for (let a = e.parentElement; a && a !== document.body; a = a.parentElement) {
          const s = getComputedStyle(a)
          const box = a.getBoundingClientRect()
          if (/auto|scroll/.test(s.overflowX + s.overflowY) && (r.left < box.left - 1 || r.right > box.right + 1 || r.top < box.top - 1 || r.bottom > box.bottom + 1)) return true
        }
        return false
      }
      function read(e: Element, r: DOMRect, text: string) {
        const svg = e instanceof SVGElement
        const style = getComputedStyle(e)
        const label = e.localName + ' ' + text.trim().slice(0, 32)
        const x = r.left + scrollX,
          y = r.top + scrollY,
          right = x + r.width,
          bottom = y + r.height
        if (r.width < 1 || r.height < 1 || slidAway(e, r)) return
        if (x < -1 || right > wide + 1) issues.push('off the side ' + label)
        let alpha = 1
        let faded = false
        for (let a: Element | null = e; a; a = a.parentElement) {
          const s = getComputedStyle(a)
          alpha *= Number(s.opacity)
          faded ||= Number(s.opacity) < 1
          const box = a.getBoundingClientRect()
          if (
            (['hidden', 'clip'].includes(s.overflowX) && (r.left < box.left - 1 || r.right > box.right + 1)) ||
            (['hidden', 'clip'].includes(s.overflowY) && (r.top < box.top - 2 || r.bottom > box.bottom + 2))
          ) {
            issues.push('cut off ' + label)
            break
          }
        }
        // Exclude the leading above and below a line from the collision test.
        const inset = svg
          ? r.height * 0.15
          : Math.max(
              r.height * 0.15,
              (r.height -
                parseFloat(style.lineHeight) * (style.transform === 'none' ? 1 : new DOMMatrix(style.transform).d)) /
                2 || 0,
            )
        for (const other of lines)
          if (
            Math.min(right, other.right) - Math.max(x, other.x) > 1 &&
            Math.min(bottom - inset, other.bottom) - Math.max(y + inset, other.y) > 1
          )
            issues.push('overlap ' + other.label + ' / ' + label)
        lines.push({ x, y: y + inset, right, bottom: bottom - inset, label })
        const placeholder = e.matches(':placeholder-shown')
        const ink = svg ? style.fill : placeholder ? getComputedStyle(e, '::placeholder').color : style.color
        canvas.clearRect(0, 0, 1, 1)
        canvas.fillStyle = ink
        canvas.fillRect(0, 0, 1, 1)
        const c = canvas.getImageData(0, 0, 1, 1).data
        alpha *= (c[3]! / 255) * (svg ? Number(style.fillOpacity) : 1)
        const size = parseFloat(style.fontSize) * (e instanceof SVGGraphicsElement ? e.getScreenCTM()!.a : 1)
        looked.words++
        if (size < 13.9) issues.push('small text ' + size.toFixed(1) + 'px ' + label)
        const need = size >= 24 || (size >= 18.66 && Number(style.fontWeight) >= 700) ? 3 : 4.5
        let count = 0,
          low = 0,
          best = 1
        for (let j = Math.max(0, Math.floor(y)); j < Math.min(bg.height, bottom); j++) {
          for (let i = Math.max(0, Math.floor(x)); i < Math.min(bg.width, right); i++) {
            const k = (j * bg.width + i) * 4
            const R = bg.data[k]!,
              G = bg.data[k + 1]!,
              B = bg.data[k + 2]!
            if (Math.abs(R - paint.data[k]!) + Math.abs(G - paint.data[k + 1]!) + Math.abs(B - paint.data[k + 2]!) < 3)
              continue
            count++
            const back = lum(R, G, B)
            // Faded with its own background, a letter takes on what lies under both. Only the painted pixel knows that colour.
            const painted = lum(paint.data[k]!, paint.data[k + 1]!, paint.data[k + 2]!)
            best = Math.max(best, painted / back, back / painted)
            const front = lum(R + (c[0]! - R) * alpha, G + (c[1]! - G) * alpha, B + (c[2]! - B) * alpha)
            if (Math.max(front / back, back / front) < need) low++
          }
        }
        if (!count || best < need || (!faded && low / count > 0.1)) issues.push('contrast ' + label)
      }
      const walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT)
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const e = node.parentElement!
        if (!node.textContent?.trim() || e.closest('script,style,select,textarea,.sr-only') || !visible(e)) continue
        // Column names that a phone keeps for screen readers only.
        const head = e.closest('thead')
        if (head && getComputedStyle(head).clipPath === 'inset(50%)') continue
        const range = document.createRange()
        range.selectNodeContents(node)
        for (const r of range.getClientRects()) read(e, r, node.textContent)
      }
      const items = [...scope.querySelectorAll<HTMLElement>(controls)].filter(visible)
      const targets = items.map((e) => (e.closest('label.choice') ?? e).getBoundingClientRect())
      if (first) {
        const main = document.querySelector('main button')
        const r = main?.getBoundingClientRect()
        if (
          !r ||
          !main ||
          !visible(main) ||
          r.top < 0 ||
          r.bottom > innerHeight ||
          r.left < 0 ||
          r.right > innerWidth ||
          !main.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
        )
          issues.push('first button')
      }
      // A link in the middle of a sentence is as tall as its line, and moving it out would break the sentence.
      const sentence = items.map((e) => e.localName === 'a' && getComputedStyle(e).display === 'inline' && e.parentElement!.textContent.trim() !== e.textContent.trim())
      const names: string[] = []
      items.forEach((e, i) => {
        const labelled = e
          .getAttribute('aria-labelledby')
          ?.split(/\s+/)
          .map((id) => document.getElementById(id)?.textContent)
          .join(' ')
        const associated =
          'labels' in e ? ((e as HTMLInputElement).labels?.[0]?.cloneNode(true) as HTMLElement | undefined) : undefined
        associated?.querySelectorAll('input,select,textarea').forEach((child) => child.remove())
        const label = associated?.textContent
        const name = (
          labelled ||
          e.getAttribute('aria-label') ||
          label ||
          e.innerText ||
          e.title ||
          e.querySelector('img')?.alt ||
          ''
        )
          .trim()
          .slice(0, 32)
        names.push(name)
        if (!name) issues.push('unnamed ' + e.localName + ' ' + i)
        const r = targets[i]!
        if (e instanceof HTMLSelectElement) {
          const s = getComputedStyle(e)
          canvas.font = s.fontWeight + ' ' + s.fontSize + ' ' + s.fontFamily
          if (
            canvas.measureText(e.selectedOptions[0]?.textContent ?? '').width >
            e.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight) + 1
          )
            issues.push('cut off select ' + name)
        }
        const inLine = sentence[i]!
        // The rule book: buttons are 48 px high and 8 px apart. It holds for everything a finger can press or fill in.
        if (!inLine && r.height < 47.5) issues.push(`low ${r.height.toFixed(0)}px ${name}`)
        if (!inLine)
          for (let j = 0; j < i; j++) {
            const b = targets[j]!
            if (sentence[j] || items[j]!.contains(e) || e.contains(items[j]!)) continue
            const gap = Math.hypot(Math.max(0, b.left - r.right, r.left - b.right), Math.max(0, b.top - r.bottom, r.top - b.bottom))
            if (gap >= 7.5) continue
            // Many controls in one row are one finding, named by the row.
            const row = e.parentElement === items[j]!.parentElement && e.parentElement!.classList[0]
            const issue = `close ${gap.toFixed(0)}px ` + (row ? 'in ' + row : names[j] + ' / ' + name)
            if (!row || !issues.includes(issue)) issues.push(issue)
          }
        if (
          e instanceof HTMLSelectElement ||
          ((e instanceof HTMLTextAreaElement || (e instanceof HTMLInputElement && e.type === 'text')) &&
            (e.value || e.placeholder))
        )
{
          // The words of a field are inside its padding. A label can sit in the padding above them.
          const b = e.getBoundingClientRect()
          const s = getComputedStyle(e)
          const px = (v: string) => parseFloat(v) || 0
          const left = b.left + px(s.borderLeftWidth) + px(s.paddingLeft), top = b.top + px(s.borderTopWidth) + px(s.paddingTop)
          read(e, new DOMRect(left, top, b.right - px(s.borderRightWidth) - px(s.paddingRight) - left, b.bottom - px(s.borderBottomWidth) - px(s.paddingBottom) - top), name)
        }
      })
      for (const [i, e] of items.entries()) {
        if (e.matches(':disabled')) continue
        e.focus({ preventScroll: true })
        const s = getComputedStyle(e)
        if (
          document.activeElement !== e ||
          s.outlineStyle === 'none' ||
          !parseFloat(s.outlineWidth) ||
          s.outlineColor === 'rgba(0, 0, 0, 0)'
        )
          issues.push('focus ' + names[i])
      }
      scrollTo(0, 0)
      looked.controls = items.length
      return { issues, looked }
    },
    { normal: normal.toString('base64'), blank: blank.toString('base64'), controls, first, changed },
  )
  seen.issues.push(...edges.faults)
  if (zoom) seen.issues.push(...(await atTwice(page)))
  return seen
}

/** 200% zoom in a browser on a laptop is the same page in a window half as wide and half as high. A phone has no such zoom. */
async function atTwice(page: Page) {
  const size = page.viewportSize()!
  await page.setViewportSize({ width: Math.floor(size.width / 2), height: Math.floor(size.height / 2) })
  const issues = await page.evaluate(async (controls) => {
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
    const issues: string[] = []
    const root = document.documentElement
    if (root.scrollWidth > root.clientWidth + 1) issues.push('zoom sideways scroll ' + (root.scrollWidth - root.clientWidth) + 'px')
    const scope = document.querySelector(':modal') ?? document.body
    const heading = scope.querySelector('main h1')
    let next = heading?.nextElementSibling
    while (next && !next.getClientRects().length) next = next.nextElementSibling
    if (heading && next && heading.getBoundingClientRect().bottom > next.getBoundingClientRect().top + 1 && heading.getBoundingClientRect().right > next.getBoundingClientRect().left + 1)
      issues.push('zoom title covered')
    for (const e of scope.querySelectorAll<HTMLElement>(controls)) {
      if (!e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) || !e.getClientRects().length) continue
      e.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' })
      const b = e.getClientRects()[0]!
      const hit = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2)
      if (!hit || !(e.contains(hit) || e.closest('label')?.contains(hit)))
        issues.push('zoom ' + (e.getAttribute('aria-label') ?? (e as HTMLInputElement).labels?.[0]?.textContent ?? e.textContent).trim().slice(0, 32) + ' is under ' + (hit?.localName ?? 'nothing'))
    }
    scrollTo(0, 0)
    return issues
  }, controls)
  await page.setViewportSize(size)
  return issues
}

type Exception = { issue: string; reason: string; where: string[] }
const known = JSON.parse(readFileSync(new URL('../../scripts/look-known.json', import.meta.url), 'utf8')) as { browser: Exception[] }

/** One walk: looks at each state, and at the end holds what it found against the list of exceptions. */
function walk(name: string, project: string, attach: (step: string, body: Buffer) => Promise<void>) {
  const found: string[] = []
  const steps: string[] = []
  const total = { words: 0, controls: 0 }
  const place = (step: string) => `${project} / ${name} / ${step}`
  return {
    steps,
    /** `sign` is something only this state shows. Without it a slow machine measures the page before, and calls it this one. */
    async see(page: Page, step: string, sign: string | RegExp | Locator, first = false) {
      const shown = typeof sign === 'string' || sign instanceof RegExp ? page.getByRole('heading', { level: 1, name: sign }) : sign
      await expect(shown.first(), 'the state is on the screen: ' + step).toBeVisible({ timeout: 15000 })
      const { issues, looked } = await audit(page, { first, zoom: project === 'laptop' })
      expect(looked.words, 'no words were looked at: ' + step).toBeGreaterThan(0)
      expect(steps, 'two steps with one name').not.toContain(step)
      steps.push(step)
      total.words += looked.words
      total.controls += looked.controls
      const allowed = known.browser.filter((e) => e.where.includes(place(step))).map((e) => e.issue)
      if (issues.some((i) => !allowed.includes(i))) await attach(step, await page.screenshot({ fullPage: true }))
      found.push(...issues.map((i) => place(step) + ' : ' + i))
    },
    add: (issue: string) => found.push(place('press') + ' : ' + issue),
    done(errors: string[]) {
      const expected: Known[] = known.browser.flatMap(({ issue, reason, where }) => {
        if (!where.length) throw Error('stale exception ' + issue)
        return where.filter((w) => w.startsWith(`${project} / ${name} / `)).map((w) => ({ issue: w + ' : ' + issue, reason }))
      })
      console.log(`${project}, ${name}: ${steps.length} states, ${total.words} pieces of text, ${total.controls} controls, ${found.length} findings, ${expected.length} of them on the list`)
      expect(total.controls, 'no controls were looked at').toBeGreaterThan(0)
      expect(errors).toEqual([])
      expect(unexpected(found, expected)).toEqual([])
    },
  }
}
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: true })
const press = (page: Page, name: string | RegExp) => button(page, name).click()
const choose = (page: Page, index: number) => page.getByLabel(/No drawing/).selectOption({ index })

/** The pages in main.tsx. A page nobody walks through is a fault. */
function pages() {
  const list = [...readFileSync(new URL('../src/main.tsx', import.meta.url), 'utf8').matchAll(/^\s+'([^']+)': page\(/gm)].map((m) => m[1]!)
  if (list.length < 5) throw Error('zero pages')
  return list
}
function coverage(opened: Set<string>) {
  const missed = pages().filter((path) => !opened.has(path))
  if (missed.length) throw Error('unvisited route ' + missed.join(', '))
}
const WALKED = { alone: ['/'], room: ['/coach', '/play', '/screen', '/together'], rest: ['/habits', '/story', '/table', '/look/kit', '/how', '/peek', '/cheat', '/privacy', '/judges', '/saved', '*'] }
test('every page belongs to a walk', () => coverage(new Set(Object.values(WALKED).flat())))

test.describe('with reduced motion', () => {
  test.use({ contextOptions: { reducedMotion: 'reduce' } })
  test.beforeEach(() => test.setTimeout(240_000))
  const attachTo = (info: { attach: (name: string, o: { contentType: string; body: Buffer }) => Promise<void> }) => (step: string, body: Buffer) => info.attach(step, { contentType: 'image/png', body })

  test('look at one person playing alone', async ({ page }, info) => {
    const errors = watch(page)
    const w = walk('alone', info.project.name, attachTo(info))
    await page.goto('/')
    await w.see(page, 'start', button(page, START), true)
    // Hold and release away from the button. This also exercises :active on touch projects.
    const first = button(page, START)
    await first.evaluate((e) => {
      e.addEventListener('transitionrun', (event) => e.setAttribute('data-transition', (event as TransitionEvent).propertyName))
    })
    await first.hover()
    await page.mouse.down()
    await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
    await page.mouse.move(0, 0)
    await page.mouse.up()
    const transition = await first.getAttribute('data-transition')
    if (transition) w.add('press reduced motion ' + transition)
    if (info.project.name !== 'laptop') {
      await press(page, 'Menu')
      await w.see(page, 'menu', button(page, 'Close'))
      await press(page, 'Close')
    }
    await press(page, 'Use my words')
    await w.see(page, 'own words', page.getByText(/Draw one arrow or skip\.|Nobody has answered this yet\./))
    await page.locator('textarea').fill('')
    await press(page, START)
    await w.see(page, 'empty sentence', page.getByRole('alert'))
    await page.goto('/')
    await page.evaluate(() => sessionStorage.clear())
    await page.reload()
    await press(page, START)
    for (const round of [1, 2]) {
      for (let seat = 1; seat <= 5; seat++) {
        await page.getByRole('heading', { name: `Seat ${seat} of 5` }).waitFor()
        const look = round === 1 && seat < 3
        // The paper player has its own file and comes a moment after the pad. That is loading, not movement.
        if (look) await page.locator('.seat-head svg').first().waitFor()
        if (look) await w.see(page, 'seat ' + seat, `Seat ${seat} of 5`)
        await choose(page, seat)
        if (seat === 2) await page.getByLabel(/Use an ability/).selectOption('Drone')
        if (look) await w.see(page, 'arrow ' + seat, page.locator('button:enabled', { hasText: 'Lock my arrow' }))
        await press(page, 'Lock my arrow')
      }
      await press(page, 'Skip')
      await w.see(page, 'reveal ' + round, button(page, round === 1 ? 'Change the words' : 'Put both side by side'))
      if (round === 2) break
      await press(page, 'Play it back')
      await w.see(page, 'replay', button(page, 'Show all arrows'))
      await press(page, 'Show all arrows')
      await press(page, 'Change the words')
      await w.see(page, 'new words', 'Change the words')
      await press(page, 'Try it on a similar round')
    }
    await press(page, 'Put both side by side')
    await w.see(page, 'side by side', 'Side by side')
    // The drone of seat 2 reaches the spot now, so the words worked.
    await press(page, /^(Finish with these words|Write the last line)$/)
    await w.see(page, 'last line', /^(Finish with these words|Write the last line|The last line)$/)
    // The arrows of both walks match no answer the coach marked, so the page asks to leave the line open.
    const leave = page.getByLabel(/Leave this open/)
    await leave.check()
    await press(page, 'Make the card')
    await w.see(page, 'card', page.getByText('Answers you would be happy with were locked at'))
    // The other team, with four seats that nobody answered.
    await page.goto('/')
    await page.evaluate(() => sessionStorage.clear())
    await page.reload()
    await page.getByLabel('Opponent').selectOption({ index: 1 })
    await w.see(page, 'other team', page.locator('.note', { hasNotText: 'The Geese' }))
    await press(page, START)
    await choose(page, 1)
    await press(page, 'Lock my arrow')
    await press(page, 'Show it with 1 of 5')
    await w.see(page, 'one of five', '1 arrow, 1 plan.')
    await press(page, 'Finish with these words')
    await leave.check()
    await press(page, 'Make the card')
    await w.see(page, 'old notes', 'These notes are old')
    await page.goto('/?habit=teapots-courtyard-defence-turret')
    await page.getByLabel('Pass between five players').check()
    await press(page, START)
    await answerAllFive(page, Array(5).fill('stay'))
    await w.see(page, 'ready', button(page, 'Show all five'))
    w.done(errors)
  })

  test('look at a room', async ({ page, context }, info) => {
    const w = walk('room', info.project.name, attachTo(info))
    const errors = watch(page)
    for (const path of ['/play', '/screen']) {
      await page.goto(path)
      await w.see(page, path, 'Take your seat')
    }
    const { coach, players, big, faults } = await openTabs(context as BrowserContext, { seats: 1 })
    const seat = players[0]!
    await w.see(coach, 'coach, lobby', 'Open the five seats')
    await w.see(seat, 'seat, lobby', 'You are seat 1')
    await w.see(big!, 'screen, lobby', 'Take your seats')
    await press(coach, 'Write the sentence')
    await w.see(coach, 'coach, writes', 'Say it in one sentence')
    await w.see(big!, 'screen, waits', 'Same words. Five ways.')
    await press(coach, 'Use an example')
    await press(coach, /Lock the words/)
    await seat.getByLabel(/No drawing/).waitFor()
    await w.see(coach, 'coach, waits', '0 of 5 locked')
    await w.see(big!, 'screen, they draw', /Somebody clear the alarm box/)
    await w.see(seat, 'seat, draws', 'Seat 1')
    await choose(seat, 1)
    await press(seat, 'Lock my arrow')
    await seat.getByRole('heading', { name: /Which word/ }).waitFor()
    await w.see(seat, 'seat, why', /Which word/)
    // One laptop, two ways: hand it round, or see every screen at once.
    for (const [name, demo] of [['handed round', false], ['side by side', true]] as const) {
      await page.goto('/together')
      await w.see(page, name + ', writes', page.getByLabel('One sentence for tomorrow'))
      if (demo) {
        await press(page, 'Show coach and player side by side')
        await w.see(page, name, 'Same words. Five ways.')
      }
      await page.getByLabel('One sentence for tomorrow').fill('Clear it.')
      await press(page, 'Lock the words and send them')
      await page.getByLabel(/No drawing/).waitFor()
      await w.see(page, name + ', draws', page.getByLabel(/No drawing/))
      await choose(page, 1)
      await press(page, 'Lock my arrow')
      if (!demo) {
        await press(page, 'Clear')
        await w.see(page, name + ', picked word', page.locator('[aria-pressed=true]', { hasText: 'Clear' }))
        await press(page, 'I chose this')
        await w.see(page, name + ', waits', button(page, 'Show it with 1 of 5'))
      }
      await press(page, 'Show it with 1 of 5')
      await w.see(page, name + ', reveal', '1 arrow, 1 plan.')
    }
    w.done([...errors, ...faults])
  })

  test('look at the other pages', async ({ page }, info) => {
    const w = walk('rest', info.project.name, attachTo(info))
    const errors = watch(page)
    const open = async (path: string, sign: string | Locator, step = path) => {
      await page.goto(path)
      await page.locator('h1').first().waitFor()
      await page.waitForLoadState('networkidle')
      await w.see(page, step, sign)
    }
    await open('/habits', 'Habit map')
    await press(page, 'More filters')
    await w.see(page, 'more filters', button(page, 'Fewer filters'))
    await open('/habits?view=us', 'Our own habits', 'our own habits')
    await page.route('**/assets/habits-*.json', r => r.fulfill({ json: bothTeams() }), { times: 1 })
    await open('/habits?view=both&team=Teapots', page.getByRole('list', { name: 'Close spots' }), 'both teams')
    await open('/habits?team=Nobody', page.getByText(/Nothing is marked on this map|What this team does do here/), 'no matches')
    for (const [i, name] of [/^Open the later match/, 'Show as a table'].entries()) {
      await page.goto('/habits')
      await page.getByRole('button', { name }).first().click()
      await w.see(page, ['later matches', 'counts as a table'][i]!, [page.locator('[data-later]'), button(page, 'Show as boxes')][i]!)
    }
    await open('/table', button(page, 'Open table'))
    // Five places are asked for. An empty form only shows the browser's own warning, and the table never opens.
    for (const [i, name] of ['Back yard', 'The corner', 'Low road', 'Middle gap', 'Stay here'].entries()) await page.locator(`[name=place${i + 1}]`).selectOption(name)
    for (const [i, second] of ['0', '6', '2', '4'].entries()) await page.locator(`[name=leave${i + 1}]`).selectOption(second)
    await w.see(page, 'table filled in', page.getByText('Stays', { exact: true }))
    await press(page, 'Open table')
    await expect(button(page, 'Change paths')).toBeVisible()
    await w.see(page, 'table open', page.locator('[data-open]'))
    await open('/look/kit', 'Motion kit')
    await open('/how', 'How it works')
    await open('/peek', button(page, 'Open a practice room'))
    await open('/cheat', button(page, 'Peek'))
    await press(page, 'Make up a lock')
    await w.see(page, 'a cheat stopped', page.getByRole('heading', { name: 'Stopped' }))
    await open('/privacy', page.locator('h1'))
    await open('/judges', page.locator('h1').first())
    await open('/saved', 'This session is missing or was deleted.')
    await open('/story', page.locator('h1').first())
    for (const [i, part] of (await page.locator('main section').all()).entries()) {
      await part.scrollIntoViewIfNeeded()
      await w.see(page, `story, part ${i + 1}`, part)
    }
    await open('/missing', 'Nobody went here', '*')
    w.done(errors)
  })
})

test('browser faults trigger their own diagnostics', async ({ page }, info) => {
  test.skip(info.project.name !== 'laptop')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const errors = watch(page)
  await page.setContent(
    '<!doctype html><style>body{margin:0}button{outline:none;height:15px;border:0;background:white;width:80px} @keyframes move {to{transform:translateX(1px)}}</style>' +
      '<p style="color:#aaa">Pale</p><svg width="180" height="50"><rect width="180" height="50" fill="#111"/><text x="15" y="30" fill="#222">Map</text></svg>' +
      '<p style="font-size:12px">Tiny</p>' +
      '<div style="width:200vw;animation:move 1s infinite">Wide</div>' +
      '<div style="width:15px;white-space:nowrap;overflow:hidden">Clipped</div>' +
      '<div style="position:absolute">First</div><div style="position:absolute">Second</div>' +
      '<main style="margin-top:110vh"><button></button></main>' +
      '<input aria-label="blocked" style="pointer-events:none"><script>console.error("plant")</script>',
  )
  const { issues, looked } = await audit(page, { first: true, zoom: true })
  const faults = [...issues, ...errors]
  for (const rule of ['contrast p Pale', 'contrast text Map', 'small text 12.0px p Tiny', 'low 15px', 'edge ', 'sideways scroll', 'cut off', 'overlap', 'focus', 'one h1', 'unnamed', 'first button', 'reduced motion', 'zoom blocked', 'plant'])
    expect(faults.some((f) => f.startsWith(rule)), rule + ' missing from ' + faults.join(', ')).toBeTruthy()
  expect(looked.words).toBeGreaterThan(5)
  await page.setContent('<!doctype html><main></main>')
  expect((await audit(page)).looked).toEqual({ words: 0, controls: 0 })
  expect(() => coverage(new Set())).toThrow('unvisited route')
  expect(() => coverage(new Set(['/']))).toThrow('unvisited route')
  expect(() => timing([2501, 1, 3000], phoneLimit, 'Slow phone, seat 1')).toThrow('Slow phone, seat 1: 2501 ms')
  expect(() => timing([1, 1001, 2, 1100, 1002], laptopLimit, 'Laptop, seat 1')).toThrow('Laptop, seat 1: 1001 ms')
  expect(() => timing([1], laptopLimit, 'Laptop, seat 1')).toThrow()
})

test('a low button and a narrow gap are two different faults', async ({ page }, info) => {
  test.skip(info.project.name !== 'laptop')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const tap = async (body: string) => {
    await page.setContent('<!doctype html><style>button{height:48px;width:120px;margin:0;border:0} div{display:flex;margin-bottom:48px}</style><h1>Plant</h1>' + body)
    const { issues, looked } = await audit(page)
    expect(looked.controls).toBeGreaterThan(1)
    return issues.filter((i) => /^(low|close)/.test(i))
  }
  expect(await tap('<div style="gap:8px"><button>One</button><button>Two</button></div>'), '48 px high and 8 px apart is right').toEqual([])
  expect(await tap('<div style="gap:8px"><button>One</button><button style="height:44px">Two</button></div>')).toEqual(['low 44px Two'])
  expect(await tap('<div style="gap:6px"><button>One</button><button>Two</button></div>')).toEqual(['close 6px One / Two'])
  expect(await tap('<div style="gap:6px" class="row"><button>One</button><button>Two</button><button>Three</button></div>')).toEqual(['close 6px in row'])
  // Above each other counts as well, and so does a link that looks like a button.
  expect(await tap('<button style="display:block">One</button><a href="#" style="display:block;height:40px;width:120px;margin-top:4px">Two</a>')).toEqual(['low 40px Two', 'close 4px One / Two'])
  // A link inside a sentence is part of the text.
  expect(await tap('<button style="display:block">One</button><p style="margin:0">Read <a href="#">the notes</a> first.</p>')).toEqual([])
})
