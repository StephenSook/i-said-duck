// Walks every page and measures what the browser really shows: contrast in the pixels, text size, places to press,
// words that are cut off or lie on each other, focus rings, 200% zoom, and movement with reduced motion on.
// It also times the first button on a slow phone and weighs what was sent before it. One worker only: see playwright.look.config.ts.
import { test, expect, type BrowserContext, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { unexpected, type Known } from '../../scripts/check_look.ts'
import { add, budgets, excess, measure, phoneLimit } from '../../scripts/check_size.ts'
import { openTabs, watch } from './help.ts'

// Tracing injects scripts and takes snapshots under CPU throttling. The walk
// already captures two full-page bitmaps per state to measure glyph contrast.
test.use({ trace: 'off' })

const DIST = new URL('../dist/', import.meta.url).pathname
const START = 'Draw what you would do'

function timing(times: number[]) {
  const median = times.toSorted((a, b) => a - b)[1]!
  if (times.length !== 3 || !(median <= phoneLimit)) throw Error('Slow phone exceeds ' + phoneLimit + 'ms')
  return median
}

/** Presses the first button the moment it can be pressed, and marks that moment. */
const pressAtOnce = (start: string) => {
  let pressed = false
  const observer = new MutationObserver(() => {
    if (document.querySelector('h1')?.textContent.trim() === 'Seat 1 of 5') {
      performance.mark('seat-ready')
      observer.disconnect()
    }
    const button = [...document.querySelectorAll('button')].find((b) => b.textContent === start)
    if (!button || button.disabled || pressed) return
    const b = button.getBoundingClientRect()
    if (!button.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2))) return
    performance.mark('first-action')
    pressed = true
    button.click()
  })
  observer.observe(document, { childList: true, subtree: true, characterData: true })
}
const pathsBefore = (page: Page, mark?: string) =>
  page.evaluate((name) => {
    const at = name ? performance.getEntriesByName(name)[0]!.startTime : Infinity
    const files = [...performance.getEntriesByType('navigation'), ...performance.getEntriesByType('resource')] as PerformanceResourceTiming[]
    return files.filter((f) => f.responseEnd > 0 && f.responseEnd <= at && f.name.startsWith(location.origin)).map((f) => (f.entryType === 'navigation' ? '/index.html' : new URL(f.name).pathname))
  }, mark)

test('first action on a cold slow phone, and what was sent before it', async ({ browser, baseURL }, info) => {
  test.skip(info.project.name !== 'phone')
  test.setTimeout(90000)
  const times: number[] = []
  const arrived = new Set<string>()
  for (let i = 0; i < 3; i++) {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, baseURL })
    const errors = watch(page)
    try {
      const cdp = await page.context().newCDPSession(page)
      await cdp.send('Network.enable')
      await cdp.send('Network.setCacheDisabled', { cacheDisabled: true })
      await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: 200000, uploadThroughput: 200000 })
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
      await page.addInitScript(pressAtOnce, START)
      // The marks use the navigation time origin. Wait for load before injecting
      // Playwright's polling script so its startup is outside the measured path.
      await page.goto('/')
      await page.waitForFunction(() => performance.getEntriesByName('seat-ready').length, {}, { timeout: 15000 })
      times.push(await page.evaluate(() => Math.round(performance.getEntriesByName('first-action')[0]!.startTime)))
      for (const path of await pathsBefore(page, 'first-action')) arrived.add(path)
      expect(errors).toEqual([])
    } finally {
      await page.close()
    }
  }
  console.log('Slow phone, first button in ms', times, 'median', times.toSorted((a, b) => a - b)[1])
  // The source check adds up a list of files. This is the list a browser really waited for.
  const needed = measure(DIST)
  const text = (all: Iterable<string>) => [...all].filter((f) => /\.(html|css|js)$/.test(f)).sort()
  console.log('Before the first button', add(DIST, text(arrived)).critical, 'of', budgets.critical, 'bytes. Fonts', needed.fonts, 'of', budgets.fonts)
  expect(text(arrived)).toEqual(text(needed.files))
  expect(excess({ critical: add(DIST, text(arrived)).critical, fonts: needed.fonts })).toEqual([])
  timing(times)
})

test('the first button works while the fonts are still on their way', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone')
  const held: string[] = []
  // Never answered. If anything waited for a font, the button would never come.
  await page.route('**/fonts/**', (route) => void held.push(new URL(route.request().url()).pathname))
  await page.addInitScript(pressAtOnce, START)
  await page.goto('/', { waitUntil: 'commit' })
  await page.waitForFunction(() => performance.getEntriesByName('seat-ready').length, {}, { timeout: 15000 })
  expect(held.sort()).toEqual(measure(DIST).files.filter((f) => f.startsWith('/fonts/')).sort())
  expect(held.length).toBeGreaterThan(0)
  expect(await page.evaluate(() => document.fonts.status)).toBe('loading')
  await page.unrouteAll({ behavior: 'ignoreErrors' })
})

test('everything on the first load', async ({ page }) => {
  await page.goto('/', { waitUntil: 'networkidle' })
  await expect(page.getByRole('button', { name: START })).toBeVisible()
  const files = await pathsBefore(page)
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
    const frame = () =>
      JSON.stringify(
        [...document.body.querySelectorAll('*')].map((e) => {
          const { x, y, width, height } = e.getBoundingClientRect()
          const style = getComputedStyle(e)
          return [
            Math.round(x + scrollX),
            Math.round(y + scrollY),
            width,
            height,
            style.opacity,
            style.transform,
            style.fill,
            e.getAttribute('d'),
            e.getAttribute('stroke-dasharray'),
          ]
        }),
      )
    const tick = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
    await tick()
    const before = frame()
    await tick()
    await tick()
    return before !== frame()
  })
  const normal = await page.screenshot({ fullPage: true, scale: 'css' })
  // Keep backgrounds, borders, SVG strokes and art in place. Only remove glyph fills.
  const blank = await page.screenshot({
    fullPage: true,
    scale: 'css',
    style:
      '* ,*::placeholder {-webkit-text-fill-color:transparent!important} svg text,svg tspan{fill-opacity:0!important}',
  })
  await page.keyboard.press('Tab')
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
      if (changed || document.getAnimations().some((a) => a.playState === 'running')) issues.push('reduced motion')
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
            const painted = faded ? lum(paint.data[k]!, paint.data[k + 1]!, paint.data[k + 2]!) : back
            best = Math.max(best, painted / back, back / painted)
            const front = lum(R + (c[0]! - R) * alpha, G + (c[1]! - G) * alpha, B + (c[2]! - B) * alpha)
            if (Math.max(front / back, back / front) < need) low++
          }
        }
        if (!count || (faded ? best < need : low / count > 0.1)) issues.push('contrast ' + label)
      }
      const walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT)
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const e = node.parentElement!
        if (!node.textContent?.trim() || e.closest('script,style,select,textarea,.sr-only') || !visible(e)) continue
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
      const names = items.map((e, i) => {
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
        // A link in the middle of a sentence is as tall as its line, and moving it out would break the sentence.
        const inLine = e.localName === 'a' && getComputedStyle(e).display === 'inline' && e.parentElement!.textContent.trim() !== e.textContent.trim()
        if (
          !inLine &&
          r.height < 48 &&
          (r.height < 24 ||
            r.width < 24 ||
            targets.some(
              (b, j) =>
                j !== i &&
                Math.hypot(
                  Math.max(0, b.left - r.right, r.left - b.right),
                  Math.max(0, b.top - r.bottom, r.top - b.bottom),
                ) < 8,
            ))
        )
          issues.push('target ' + name)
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
        return name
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
    async see(page: Page, step: string, first = false) {
      await page.locator('main').first().waitFor()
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
const WALKED = { alone: ['/'], room: ['/coach', '/play', '/screen', '/together'], rest: ['/habits', '/table', '/look/kit', '/how', '*'] }
test('every page belongs to a walk', () => coverage(new Set(Object.values(WALKED).flat())))

test.describe('with reduced motion', () => {
  test.use({ contextOptions: { reducedMotion: 'reduce' } })
  test.beforeEach(() => test.setTimeout(240_000))
  const attachTo = (info: { attach: (name: string, o: { contentType: string; body: Buffer }) => Promise<void> }) => (step: string, body: Buffer) => info.attach(step, { contentType: 'image/png', body })

  test('look at one person playing alone', async ({ page }, info) => {
    const errors = watch(page)
    const w = walk('alone', info.project.name, attachTo(info))
    await page.goto('/')
    await w.see(page, 'start', true)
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
      await w.see(page, 'menu')
      await press(page, 'Close')
    }
    await press(page, 'Use my words')
    await w.see(page, 'own words')
    await page.locator('textarea').fill('')
    await press(page, START)
    await w.see(page, 'empty sentence')
    await page.goto('/')
    await page.evaluate(() => sessionStorage.clear())
    await page.reload()
    await press(page, START)
    for (const round of [1, 2]) {
      for (let seat = 1; seat <= 5; seat++) {
        await page.getByRole('heading', { name: `Seat ${seat} of 5` }).waitFor()
        const look = round === 1 && seat < 3
        if (look) await w.see(page, 'seat ' + seat)
        await choose(page, seat)
        if (seat === 2) await page.getByLabel(/Use an ability/).selectOption('Drone')
        if (look) await w.see(page, 'arrow ' + seat)
        await press(page, 'Lock my arrow')
      }
      if (round === 1) await w.see(page, 'locked')
      await press(page, 'Show all five')
      await w.see(page, 'reveal ' + round)
      if (round === 2) break
      await press(page, 'Play it back')
      await w.see(page, 'replay')
      await press(page, 'Show all arrows')
      await press(page, 'Change the words')
      await w.see(page, 'new words')
      await press(page, 'Try it on a similar round')
    }
    await press(page, 'Put both side by side')
    await w.see(page, 'side by side')
    await press(page, 'Write the last line')
    await w.see(page, 'last line')
    const leave = page.getByLabel(/Leave this open/)
    if (await leave.count()) await leave.check()
    await press(page, 'Make the card')
    await w.see(page, 'card')
    // The other team, with four seats that nobody answered.
    await page.goto('/')
    await page.evaluate(() => sessionStorage.clear())
    await page.reload()
    await page.getByLabel('Opponent').selectOption({ index: 1 })
    await w.see(page, 'other team')
    await press(page, START)
    await choose(page, 1)
    await press(page, 'Lock my arrow')
    await press(page, 'Show it with 1 of 5')
    await w.see(page, 'one of five')
    await press(page, 'Finish with these words')
    if (await leave.count()) await leave.check()
    await press(page, 'Make the card')
    await w.see(page, 'old notes')
    w.done(errors)
  })

  test('look at a room', async ({ page, context }, info) => {
    const w = walk('room', info.project.name, attachTo(info))
    const errors = watch(page)
    for (const path of ['/play', '/screen']) {
      await page.goto(path)
      await w.see(page, path)
    }
    const { coach, players, big, faults } = await openTabs(context as BrowserContext, { seats: 1 })
    const seat = players[0]!
    await w.see(coach, 'coach, lobby')
    await w.see(seat, 'seat, lobby')
    await w.see(big!, 'screen, lobby')
    await press(coach, 'Write the sentence')
    await w.see(coach, 'coach, writes')
    await w.see(big!, 'screen, waits')
    await press(coach, 'Use an example')
    await press(coach, /Lock the words/)
    await seat.getByLabel(/No drawing/).waitFor()
    await w.see(coach, 'coach, waits')
    await w.see(big!, 'screen, they draw')
    await w.see(seat, 'seat, draws')
    await choose(seat, 1)
    await press(seat, 'Lock my arrow')
    await seat.getByRole('heading', { name: /Which word/ }).waitFor()
    await w.see(seat, 'seat, why')
    await page.goto('/together')
    await w.see(page, 'together')
    await page.getByLabel('One sentence for tomorrow').fill('Clear it.')
    await press(page, 'Lock the words and send them')
    await page.getByLabel(/No drawing/).waitFor()
    await w.see(page, 'together, draws')
    await choose(page, 1)
    await press(page, 'Lock my arrow')
    await press(page, 'Clear')
    await w.see(page, 'together, picked word')
    await press(page, 'I chose this')
    await w.see(page, 'together, waits')
    await press(page, 'Show it with 1 of 5')
    await w.see(page, 'together, reveal')
    w.done([...errors, ...faults])
  })

  test('look at the other pages', async ({ page }, info) => {
    const w = walk('rest', info.project.name, attachTo(info))
    const errors = watch(page)
    const open = async (path: string, step = path) => {
      await page.goto(path)
      await page.locator('h1').first().waitFor()
      await page.waitForLoadState('networkidle')
      await w.see(page, step)
    }
    await open('/habits')
    await press(page, 'More filters')
    await w.see(page, 'more filters')
    await open('/habits?team=Nobody', 'no matches')
    for (const [i, name] of [/^Open the later match/, 'Show as a table'].entries()) {
      await page.goto('/habits')
      await page.getByRole('button', { name }).first().click()
      await w.see(page, ['later matches', 'counts as a table'][i]!)
    }
    await open('/table')
    await page.getByText('Open table').click()
    await w.see(page, 'table open')
    await open('/look/kit')
    await open('/how')
    await open('/missing', '*')
    w.done(errors)
  })
})

test('browser faults trigger their own diagnostics', async ({ page }, info) => {
  test.skip(info.project.name !== 'laptop')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const errors = watch(page)
  await page.setContent(
    '<!doctype html><style>body{margin:0}button{outline:none;height:15px} @keyframes move {to{transform:translateX(1px)}}</style>' +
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
  for (const rule of ['contrast p Pale', 'contrast text Map', 'small text 12.0px p Tiny', 'target', 'sideways scroll', 'cut off', 'overlap', 'focus', 'one h1', 'unnamed', 'first button', 'reduced motion', 'zoom blocked', 'plant'])
    expect(faults.some((f) => f.startsWith(rule)), rule + ' missing from ' + faults.join(', ')).toBeTruthy()
  expect(looked.words).toBeGreaterThan(5)
  await page.setContent('<!doctype html><main></main>')
  expect((await audit(page)).looked).toEqual({ words: 0, controls: 0 })
  expect(() => coverage(new Set())).toThrow('unvisited route')
  expect(() => coverage(new Set(['/']))).toThrow('unvisited route')
  expect(() => timing([2501, 1, 3000])).toThrow('Slow phone exceeds')
})
