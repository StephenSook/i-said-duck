import { test, expect, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { unexpected } from '../../scripts/check_look.ts'
import { phoneLimit } from '../../scripts/check_size.ts'

// Tracing injects scripts and takes snapshots under CPU throttling. The walk
// already captures two full-page bitmaps per state to measure glyph contrast.
test.use({ trace: 'off' })

function timing(times: number[], report = false) {
  const median = times.toSorted((a, b) => a - b)[1]!
  if (report) console.log('Slow phone ms', times, 'median', median)
  if (times.length !== 3 || !(median <= phoneLimit)) throw Error('Slow phone exceeds ' + phoneLimit + 'ms')
}

test('first action on a cold slow phone', async ({ browser, baseURL }, info) => {
  test.skip(info.project.name !== 'phone')
  test.setTimeout(90000)
  const times: number[] = []
  for (let i = 0; i < 3; i++) {
    const page = await browser.newPage({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
      baseURL,
    })
    const errors = watch(page)
    try {
      const cdp = await page.context().newCDPSession(page)
      await cdp.send('Network.enable')
      await cdp.send('Network.setCacheDisabled', { cacheDisabled: true })
      await cdp.send('Network.emulateNetworkConditions', {
        offline: false,
        latency: 150,
        downloadThroughput: 200000,
        uploadThroughput: 200000,
      })
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
      await page.addInitScript(() => {
        let pressed = false
        const observer = new MutationObserver(() => {
          if (document.querySelector('h1')?.textContent === 'Seat 1 of 5') {
            performance.mark('seat-ready')
            observer.disconnect()
          }
          const button = document.querySelector<HTMLButtonElement>('main button')
          if (!button || button.disabled || pressed || button.textContent !== 'Draw what you would do') return
          const b = button.getBoundingClientRect()
          if (!button.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2))) return
          performance.mark('first-action')
          pressed = true
          button.click()
        })
        observer.observe(document, { childList: true, subtree: true, characterData: true })
      })
      // The marks use the navigation time origin. Wait for load before injecting
      // Playwright's polling script so its startup is outside the measured path.
      await page.goto('/')
      await page.waitForFunction(() => performance.getEntriesByName('seat-ready').length, {}, { timeout: 15000 })
      times.push(await page.evaluate(() => Math.round(performance.getEntriesByName('first-action')[0]!.startTime)))
      expect(errors).toEqual([])
    } finally {
      await page.close()
    }
  }
  timing(times, true)
})

const controls =
  'button,input:not([type=hidden]),textarea,select,summary,a[href],[role=button],[role=link],[tabindex]:not([tabindex="-1"])'
async function audit(page: Page, first = false) {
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
  return page.evaluate(
    async ({ normal, blank, controls, first, changed }) => {
      const issues: string[] = []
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
      const content = document.querySelector('main')
      if (content && content.scrollWidth > content.clientWidth + 1) issues.push('sideways scroll in main')
      if ([...document.querySelectorAll('h1')].filter(visible).length !== 1) issues.push('one h1 required')
      if (changed || document.getAnimations().some((a) => a.playState === 'running')) issues.push('reduced motion')
      const canvas = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!
      const lines: { x: number; y: number; right: number; bottom: number; label: string }[] = []
      function read(e: Element, r: DOMRect, text: string) {
        const svg = e instanceof SVGElement
        const style = getComputedStyle(e)
        const label = e.localName + ' ' + text.trim().slice(0, 32)
        const x = r.left + scrollX,
          y = r.top + scrollY,
          right = x + r.width,
          bottom = y + r.height
        if (r.width < 1 || r.height < 1) return
        let alpha = 1
        for (let a: Element | null = e; a; a = a.parentElement) {
          const s = getComputedStyle(a)
          alpha *= Number(s.opacity)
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
        const need = size >= 24 || (size >= 18.66 && Number(style.fontWeight) >= 700) ? 3 : 4.5
        let count = 0,
          low = 0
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
            const front = lum(R + (c[0]! - R) * alpha, G + (c[1]! - G) * alpha, B + (c[2]! - B) * alpha)
            if (Math.max(front / back, back / front) < need) low++
          }
        }
        if (!count || low / count > 0.1) issues.push('contrast ' + label)
      }
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const e = node.parentElement!
        if (!node.textContent?.trim() || e.closest('script,style,select,textarea,.sr-only') || !visible(e)) continue
        const range = document.createRange()
        range.selectNodeContents(node)
        for (const r of range.getClientRects()) read(e, r, node.textContent)
      }
      const items = [...document.querySelectorAll<HTMLElement>(controls)].filter(visible)
      const targets = items.map((e) => (e.closest('label.choice') ?? e).getBoundingClientRect())
      if (first && document.querySelector('main h1')) {
        document.documentElement.style.zoom = '2'
        const heading = document.querySelector('main h1')!
        const sibling = heading.nextElementSibling
        if (sibling && heading.getBoundingClientRect().bottom > sibling.getBoundingClientRect().top + 1)
          issues.push('zoom title covered')
        document.documentElement.style.zoom = ''
      }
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
        if (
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
          read(e, e.getBoundingClientRect(), name)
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
      document.documentElement.style.zoom = '2'
      for (const [i, e] of items.entries()) {
        e.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' })
        const b = e.getBoundingClientRect()
        if (!visible(e) || !e.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2)))
          issues.push('zoom ' + names[i])
      }
      document.documentElement.style.zoom = ''
      scrollTo(0, 0)
      return issues
    },
    { normal: normal.toString('base64'), blank: blank.toString('base64'), controls, first, changed },
  )
}

function watch(page: Page) {
  const errors: string[] = []
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push('console ' + m.text())
  })
  page.on('pageerror', (e) => errors.push('console ' + e.message))
  return errors
}
function coverage(opened: Set<string>) {
  if (!opened.size) throw Error('zero pages')
  const routes = readFileSync(new URL('../src/main.tsx', import.meta.url), 'utf8')
  for (const m of routes.matchAll(/<Route\s+path="([^"]+)"/g))
    if (!opened.has(m[1]!)) throw Error('unvisited route ' + m[1])
}

test('look through every route and round', async ({ page }, info) => {
  test.setTimeout(300000)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const errors = watch(page)
  const opened = new Set<string>()
  const issues: string[] = []
  const known = JSON.parse(readFileSync(new URL('../../scripts/look-known.json', import.meta.url), 'utf8'))
  const exceptions: { steps: string[]; issue: string; reason: string }[] = known.browser[info.project.name] ?? []
  const expected = exceptions.flatMap(({ steps, issue, reason }) => {
    if (!steps.length) throw Error('stale exception ' + issue)
    return steps.map((step) => ({ issue: step + ' ' + issue, reason }))
  })
  const see = async (step: string) => {
    await page.locator('main').waitFor()
    const found = await audit(page, step === 'start')
    const here = found.map((f) => step + ' ' + f)
    issues.push(...here)
    const allowed = exceptions
      .filter((e) => e.steps.includes(step))
      .map((e) => ({ issue: step + ' ' + e.issue, reason: e.reason }))
    if (unexpected(here, allowed).length)
      await info.attach(step, { contentType: 'image/png', body: await page.screenshot({ fullPage: true }) })
  }
  const open = async (path: string, step = path) => {
    await page.goto(path === '*' ? '/missing' : path)
    await see(step)
    opened.add(path)
  }
  const press = async (name: string) => page.getByRole('button', { name, exact: true }).click()
  const choose = async (index: number) => page.getByLabel(/No drawing/).selectOption({ index })
  await open('/', 'start')
  // Hold and release away from the button. This also exercises :active on touch projects.
  const button = page.locator('main button').first()
  await button.evaluate((e) => {
    e.addEventListener('transitionrun', (event) =>
      e.setAttribute('data-transition', (event as TransitionEvent).propertyName),
    )
  })
  await button.hover()
  await page.mouse.down()
  await page.evaluate(
    () => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
  )
  await page.mouse.move(0, 0)
  await page.mouse.up()
  const transition = await button.getAttribute('data-transition')
  if (transition) issues.push('press reduced motion ' + transition)
  await press('Use my words')
  await see('edit')
  const sentence = page.locator('textarea')
  const initial = await sentence.inputValue()
  await sentence.fill('')
  await press('Draw what you would do')
  await see('invalid sentence')
  await sentence.fill(initial)
  await press('Draw what you would do')
  for (const round of [1, 2]) {
    for (let seat = 1; seat <= 5; seat++) {
      await page.getByRole('heading', { name: 'Seat ' + seat + ' of 5' }).waitFor()
      await see('round ' + round + ' seat ' + seat)
      await choose(seat)
      if (seat === 2) await page.getByLabel(/Use an ability/).selectOption('Drone')
      await see('path ' + round + ' seat ' + seat)
      await press('Lock my arrow')
    }
    await see('locked ' + round)
    await press('Show all five')
    await see('reveal ' + round)
    await press('Play it back')
    await see('replay ' + round)
    await press('Show all arrows')
    if (round === 1) {
      await press('Change the words')
      await see('rewrite')
      await press('Try it on a similar round')
    }
  }
  await press('Put both side by side')
  await see('compare')
  await press('Write the last line')
  await see('finish')
  const leave = page.getByLabel(/Leave this open/)
  if (await leave.count()) await leave.check()
  await press('Make the card')
  await see('result')
  await press('Copy for team chat')
  await page.getByRole('status').filter({ hasText: /Cop/ }).waitFor()
  await see('copied')
  await page.goto('/')
  await page.locator('select').selectOption({ index: 1 })
  await see('other opponent')
  await press('Draw what you would do')
  await choose(1)
  await press('Lock my arrow')
  await press('Show it with 1 of 5')
  await see('missing seats')
  await press('Finish with these words')
  await see('early finish')
  if (await leave.count()) await leave.check()
  await press('Make the card')
  await see('old notes')
  await open('/together')
  await press('Lock the words and send them')
  await see('empty sentence')
  await page.locator('textarea').fill('Clear it.')
  await press('Lock the words and send them')
  await page.getByLabel(/No drawing/).waitFor()
  await see('shared draw')
  await choose(1)
  await press('Lock my arrow')
  await see('reason')
  await press('Clear')
  await see('picked word')
  await press('I chose this')
  await see('waiting')
  await press('Show it with 1 of 5')
  await see('partial')
  await press('Change the words')
  await see('shared rewrite')
  await page.locator('textarea').fill('Clear it together.')
  await press('Lock the words and send them')
  for (let seat = 1; seat <= 5; seat++) {
    await press('Seat ' + seat)
    await choose(seat)
    await see('shared path ' + seat)
    await press('Lock my arrow')
    await see('shared reason ' + seat)
    await press('Clear')
    await press('I took it this way')
    await see('shared waiting ' + seat)
  }
  await press('Show all five')
  await see('shared reveal')
  await press('Start over')
  await see('shared reset')
  await open('/habits')
  await page.locator('summary').click()
  await see('table')
  for (const [i, item] of (await page.getByRole('radio').all()).entries()) {
    await item.press('Space')
    await see('habit ' + i)
  }
  await open('/habits?team=Nobody', 'no matches')
  await open('/how')
  await open('*')
  coverage(opened)
  expect(errors).toEqual([])
  console.log(info.project.name, opened.size, 'URLs', issues.length, 'findings')
  expect(unexpected(issues, expected)).toEqual([])
})

test('browser faults trigger their own diagnostics', async ({ page }, info) => {
  test.skip(info.project.name !== 'laptop')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const errors = watch(page)
  await page.setContent(
    '<!doctype html><style>body{margin:0}button{outline:none;height:15px} @keyframes move {to{transform:translateX(1px)}}</style>' +
      '<p style="color:#aaa">Pale</p><svg width="180" height="50"><rect width="180" height="50" fill="#111"/><text x="15" y="30" fill="#222">Map</text></svg>' +
      '<div style="width:200vw;animation:move 1s infinite">Wide</div>' +
      '<div style="width:15px;white-space:nowrap;overflow:hidden">Clipped</div>' +
      '<div style="position:absolute">First</div><div style="position:absolute">Second</div>' +
      '<main style="margin-top:110vh"><button></button></main>' +
      '<input aria-label="blocked" style="pointer-events:none"><script>console.error("plant")</script>',
  )
  const faults = [...(await audit(page, true)), ...errors]
  for (const rule of [
    'contrast p Pale',
    'contrast text Map',
    'target',
    'sideways scroll',
    'cut off',
    'overlap',
    'focus',
    'one h1',
    'unnamed',
    'first button',
    'reduced motion',
    'zoom blocked',
    'console plant',
  ])
    expect(
      faults.some((f) => f.startsWith(rule)),
      rule + ' missing from ' + faults.join(', '),
    ).toBeTruthy()
  expect(() => coverage(new Set())).toThrow('zero pages')
  expect(() => coverage(new Set(['/']))).toThrow('unvisited route')
  expect(() => timing([2501, 1, 3000])).toThrow('Slow phone exceeds')
})
