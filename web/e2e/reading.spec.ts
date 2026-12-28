import { expect, test, type Locator, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { hideMarks, paint } from './eyes.ts'
import { answerAllFive, finish, lock, pick, press, sayWhy } from './help.ts'

test.use({ reducedMotion: 'reduce' })

// A page can hide an overrun with overflow:clip. Check the actual lines of
// text against their clipping ancestors, and hit-test controls after scrolling.
async function layout(page: Page) {
  return page.evaluate(async () => {
    await document.fonts.ready
    const faults = new Set<string>()
    if (document.documentElement.scrollWidth > innerWidth || scrollX) faults.add('sideways scroll')
    const root = document.querySelector('dialog[open]') ?? document.body
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
    const range = document.createRange()
    const lines: { name: string; r: DOMRect; e: Element }[] = []
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const e = node.parentElement!
      const name = node.textContent!.trim().slice(0, 40)
      if (!name || e.closest('script, style, select, textarea, .sr-only, [inert], svg:not(.map)')) continue
      if (!e.checkVisibility({ visibilityProperty: true, opacityProperty: true })) continue
      const heading = e.closest('thead')
      if (heading && getComputedStyle(heading).clipPath === 'inset(50%)') continue
      range.selectNodeContents(node)
      for (const r of range.getClientRects()) {
        if (!r.width || !r.height) continue
        if (r.left < -1 || r.right > innerWidth + 1) faults.add('outside ' + name)
        // Range includes the empty space above capitals and below the baseline.
        const ink = new DOMRect(r.left, r.top + r.height * 0.18, r.width, r.height * 0.64)
        for (const other of lines) {
          const b = other.r
          if (Math.min(ink.right, b.right) - Math.max(ink.left, b.left) > 1 &&
              Math.min(ink.bottom, b.bottom) - Math.max(ink.top, b.top) > 1)
            faults.add('text overlap ' + name + ' / ' + other.name)
        }
        lines.push({ name, r: ink, e })
        for (let p: Element | null = e; p && p !== document.body; p = p.parentElement) {
          const css = getComputedStyle(p)
          if (css.display === 'inline' || !p.getClientRects().length) continue
          const b = p.getBoundingClientRect()
          if (/auto|scroll/.test(css.overflowX) && p.scrollWidth > p.clientWidth + 1 && !p.closest('svg.map'))
            faults.add('sideways scroll inside ' + name)
          if ((/hidden|clip/.test(css.overflowX) && (r.left < b.left - 1 || r.right > b.right + 1)) ||
              (/hidden|clip/.test(css.overflowY) && (r.top < b.top - 1 || r.bottom > b.bottom + 1)))
            faults.add('clipped ' + name)
        }
      }
    }
    if (!lines.length) faults.add('no visible words')
    // A plain panel can hide a line without overlapping it with another word.
    const top = scrollY
    for (const { name, r, e } of lines) {
      if (e instanceof SVGElement) continue
      const y = top + r.top + r.height / 2
      if (y < scrollY || y > scrollY + innerHeight) scrollTo({ top: y - innerHeight / 2, behavior: 'instant' })
      for (const cover of document.elementsFromPoint(r.left + r.width / 2, y - scrollY)) {
        if (cover.contains(e) || e.contains(cover)) break
        const css = getComputedStyle(cover)
        if (cover.checkVisibility({ opacityProperty: true }) && (css.backgroundColor.startsWith('rgb(') || cover.matches('img, canvas'))) {
          faults.add('covered ' + name)
          break
        }
      }
    }
    scrollTo({ top, behavior: 'instant' })
    const controls = Array.from(root.querySelectorAll<HTMLElement>('button, a[href], input, select, textarea, summary, [role=button], [tabindex="0"]'))
      .filter(e => !e.closest('[inert]') && e.checkVisibility({ visibilityProperty: true }) && e.getBoundingClientRect().width)
    if (!controls.length) faults.add('no controls')
    const ruler = document.createElement('canvas').getContext('2d')!
    const boxes = controls.map(e => e.getBoundingClientRect())
    const label = (e: HTMLElement) => e.getAttribute('aria-label') || e.innerText.slice(0, 32) || e.tagName
    for (const [i, e] of controls.entries()) {
      const a = boxes[i]!
      if (a.left < -1 || a.right > innerWidth + 1) faults.add('outside ' + label(e))
      if (e.matches('button, a.button, a.toggle, summary, select') && a.height < 47.5) faults.add('short ' + label(e))
      if (e instanceof HTMLSelectElement && !e.checkVisibility({ opacityProperty: true })) {
        const copy = e.previousElementSibling
        if (!copy?.checkVisibility({ opacityProperty: true }) || copy.textContent !== e.selectedOptions[0]?.text)
          faults.add('missing value ' + label(e))
      }
      if (e instanceof HTMLSelectElement && e.checkVisibility({ opacityProperty: true })) {
        const style = getComputedStyle(e)
        const width = e.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)
        const value = e.selectedOptions[0]?.text ?? ''
        ruler.font = style.fontWeight + ' ' + style.fontSize + ' ' + style.fontFamily
        ruler.letterSpacing = style.letterSpacing === 'normal' ? '0px' : style.letterSpacing
        ruler.wordSpacing = style.wordSpacing === 'normal' ? '0px' : style.wordSpacing
        if (ruler.measureText(value).width > width + 1) faults.add('clipped option ' + value)
      }
      for (let j = 0; j < i; j++) {
        if (controls[j]!.contains(e) || e.contains(controls[j]!)) continue
        const b = boxes[j]!
        if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
            Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1)
          faults.add('overlap ' + label(e) + ' / ' + label(controls[j]!))
      }
      if (e.matches(':disabled')) continue
      if (matchMedia('(forced-colors: active)').matches) {
        e.focus({ preventScroll: true })
        const ring = getComputedStyle(e.closest('.hb-pick') ?? e)
        if (e !== document.activeElement || ring.outlineStyle === 'none' || parseFloat(ring.outlineWidth) < 2 ||
            ring.outlineColor === 'rgba(0, 0, 0, 0)' || ring.outlineColor === ring.backgroundColor)
          faults.add('missing focus ' + label(e))
      }
      e.scrollIntoView({ block: 'center', behavior: 'instant' })
      const b = e.getClientRects()[0]!
      if (!e.contains(document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2)))
        faults.add('unreachable ' + label(e))
    }
    return [...faults]
  })
}

async function selected(group: Locator) {
  const on = group.locator('button[aria-pressed=true]')
  const off = group.locator('button[aria-pressed=false]').first()
  await expect(on).toBeVisible()
  await expect(off).toBeVisible()
  await expect(on).toHaveCSS('text-decoration-line', /underline/)
  await expect(off).not.toHaveCSS('text-decoration-line', /underline/)
}

const modes = ['achromatopsia', 'deuteranopia', 'protanopia', 'tritanopia'] as const
async function read(page: Page, mode?: typeof modes[number] | 'forced' | 'spacing' | 'large') {
  const large = mode === 'large'
  const forced = mode === 'forced'
  const visited = new Set<string>()
  const open = async (url: string) => {
    await page.goto(url)
    if (mode === 'spacing') await page.addStyleTag({ content: '* {line-height:1.5!important;letter-spacing:.12em!important;word-spacing:.16em!important} p {margin-bottom:2em!important}' })
    if (large) {
      await page.addStyleTag({ content: 'html { font-size: 200% !important }' })
      await expect(page.locator('html')).toHaveCSS('font-size', '32px')
    }
    await page.locator('main').waitFor()
  }
  const settle = () => page.evaluate(async () => {
    await document.fonts.ready
    scrollTo(0, 0)
    await new Promise<void>(done => requestAnimationFrame(() => requestAnimationFrame(() => done())))
  })
  const see = async (step: string) => {
    const path = new URL(page.url()).pathname
    visited.add(path === '/missing' ? '*' : path)
    if (forced) {
      expect(await page.evaluate(() => matchMedia('(forced-colors: active)').matches)).toBe(true)
      await page.keyboard.press('Tab')
    }
    await settle()
    if (!mode || large || mode === 'spacing' || forced) expect.soft(await layout(page), step).toEqual([])
    if (!mode || large || mode === 'spacing') return
    if (forced) await settle()
    const shot = { fullPage: true, scale: 'css', animations: 'disabled' } as const
    const body = await page.screenshot(shot)
    if (forced) {
      const edges = await paint(page, body, 'edges')
      expect.soft(edges.faults, step).toEqual([])
    }
    if (await page.locator('svg.map, .seats, svg [data-seat]').count()) {
      const marks = await paint(page, body, 'marks', await page.screenshot({ ...shot, style: hideMarks }))
      expect.soft(marks.checked, step).toBeGreaterThan(0)
      expect.soft(marks.faults, step).toEqual([])
    }
    await test.info().attach(mode + '-' + step, { body, contentType: 'image/png' })
  }
  const map = page.locator('svg.map').first()
  const seats = async (names: string[]) => {
    for (const name of names) {
      const text = map.locator('[data-dot="' + name + '"] text')
      await expect(text).toBeVisible()
      await expect(text).toHaveText(name)
    }
  }
  const numbers = ['1', '2', '3', '4', '5']
  await open('/')
  await seats(numbers)
  await expect(map.locator('[data-spot] path')).toBeVisible()
  await expect(map.locator('[data-spot] text')).toHaveText(/\d+ of \d+ rounds/)
  await expect(map.getByText('E', { exact: true }).first()).toBeVisible()
  await see('first')
  if (large) {
    const filters = page.getByRole('group', { name: 'Round filters' })
    await expect(filters.getByLabel('Opponent')).toBeVisible()
    if (page.viewportSize()!.width >= 390) await expect(filters.getByLabel('Map')).toBeVisible()
  }
  await press(page, 'Draw what you would do')
  await pick(page, 'The corner')
  await expect(lock(page)).toBeEnabled()
  await see('arrow ready')
  await lock(page).click()
  await expect(page.getByRole('heading', { name: 'Seat 2 of 5' })).toBeVisible()
  await seats(['1', 'You', '3', '4', '5'])
  await expect(map.locator('[data-spot] text')).toHaveText('They set up here')
  await expect(page.locator('[data-seat=you]')).toHaveCSS('outline-style', 'dashed')
  await expect(page.locator('[data-seat=locked]')).toHaveCSS('border-top-width', '3px')
  await expect(page.locator('[data-seat=empty]').first()).toHaveCSS('border-top-width', '0px')
  await see('drawing')
  for (const [i, place] of ['Long gate', 'Back yard', 'Home wall', 'Middle gap'].entries()) {
    await expect(page.getByRole('heading', { name: 'Seat ' + (i + 2) + ' of 5' })).toBeVisible()
    await pick(page, place)
    await lock(page).click()
  }
  await expect(page.locator('.reveal [data-arrow] [data-head]')).toHaveCount(5)
  await seats(numbers)
  // A displaced number has a line back to its start. Use that end, not the label centre.
  const starts = await map.locator('[data-arrow]').evaluateAll(arrows => arrows.map(arrow => {
    const start = arrow.querySelector('path')!.getPointAtLength(0)
    const dot = arrow.closest('svg')!.querySelector('[data-dot="' + arrow.getAttribute('data-arrow') + '"]')!
    const line = dot.querySelector('line')
    const box = dot.querySelector<SVGGraphicsElement>('rect, circle')!.getBBox()
    const x = line ? line.x1.baseVal.value : box.x + box.width / 2
    const y = line ? line.y1.baseVal.value : box.y + box.height / 2
    return { number: dot.querySelector('text')!.textContent, gap: Math.hypot(x - start.x, y - start.y) }
  }))
  expect(starts.map(s => s.number).sort()).toEqual(numbers)
  const pairs: string[] = []
  for (const [i, start] of starts.entries()) {
    expect(start.gap, 'seat ' + start.number).toBeCloseTo(0, 3)
    for (const other of starts.slice(i + 1)) pairs.push(start.number + ' vs ' + other.number + ' by start number')
  }
  expect(pairs).toHaveLength(10)
  await expect(page.locator('.reveal h1')).toContainText('5 arrows')
  await expect(page.locator('.strip-tick[data-there=true]').first()).toHaveCSS('border-radius', '0px')
  await expect(page.locator('.strip-tick[data-there=false]').first()).toHaveCSS('border-radius', '999px')
  await see('five')
  await press(page, 'Change the words')
  await page.getByLabel('New sentence').fill('Wait here.')
  await see('new-words')
  await press(page, 'Try it on a similar round')
  await answerAllFive(page, Array(5).fill('stay'))
  await expect(map.locator('[data-empty-uniform]')).toHaveAttribute('stroke-dasharray', /\d/)
  await expect(map.locator('[data-spot=open] text')).toHaveText('Nobody took this job.')
  await expect(map.locator('[data-ring] path')).toHaveAttribute('fill', /stripes/)
  await press(page, 'Play it back')
  const clock = page.getByRole('slider', { name: /^Second/ })
  await clock.fill('8')
  await expect(map.locator('[data-spot] text')).toHaveText('Open')
  await expect(map.locator('[data-ring] path')).toHaveAttribute('fill', /stripes/)
  const sound = page.getByRole('button', { name: 'Sound' })
  await expect(sound).toHaveText('Sound off')
  await sound.click()
  await expect(sound).toHaveText('Sound on')
  await see('open')
  await clock.press('End')
  await expect(map.locator('[data-spot] text')).toHaveText('After the check')
  await expect(map.locator('[data-ring] path')).not.toHaveAttribute('fill', /stripes/)
  await see('done')
  await press(page, 'Put both side by side')
  await expect(page.getByRole('heading', { name: 'First words' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'New words' })).toBeVisible()
  await expect(page.locator('[data-diff] del').first()).toHaveCSS('text-decoration-line', 'line-through')
  await expect(page.locator('[data-diff] ins').first()).toHaveCSS('text-decoration-line', 'underline')
  await see('compare')
  await press(page, 'Write the last line')
  await expect(page.getByRole('heading', { name: 'The last line' })).toBeVisible()
  await see('last-line')
  await finish(page)
  await expect(page.locator('.print h1')).toContainText('Still open')
  await expect(page.locator('.print .counts b')).toHaveText(['Before', 'After', 'Other teams'])
  for (const line of await page.locator('.print .counts li').all()) {
    await expect(line.locator('span').first()).toHaveText(/\d+ of \d+ rounds/)
    await expect(line.locator('span').last()).toHaveText(/\w+ \d+, \d{4}/)
  }
  await expect(page.locator('.print section li b')).toHaveText(numbers.map(n => 'Seat ' + n + '.'))
  await see('card')

  for (const [habit, state] of [['geese-pondside-alarm', 'Still there.'], ['lanterns-courtyard-defence-trapwire', 'Mostly gone.']] as const) {
    await open('/habits?habit=' + habit + '&later=1')
    await expect(page.locator('[data-state] b')).toHaveText(state)
    for (const part of ['early', 'later']) {
      const rate = page.locator('[data-' + part + ']')
      await expect(rate.getByText(part === 'early' ? 'First' : 'Later', { exact: true })).toBeVisible()
      await expect(rate).toContainText(/\d+ of \d+/)
      await expect(rate.locator('p').last()).toContainText(/\w+ \d+, \d{4}/)
    }
    await selected(page.locator('.hb-view'))
    await selected(page.getByRole('group', { name: 'What the map shows' }))
    if (forced) await expect(page.locator('.hb-all [aria-current=true]')).toHaveCSS('border-style', 'double')
    else await expect(page.locator('.hb-all [aria-current=true]')).toHaveCSS('box-shadow', /inset/)
    await expect(page.locator('.hb-all [aria-current=false]').first()).toHaveCSS('box-shadow', 'none')
    const strike = page.locator('[data-early] s')
    if (state === 'Still there.') {
      await expect(strike).toHaveCount(0)
      const ring = page.locator('.hb-main [data-ring]')
      await expect(ring.locator('circle').first()).toBeVisible()
      await expect(ring.locator('text').first()).toHaveText(/\d+/)
      await expect(page.locator('.hb-box[data-hit=true] span').first()).toHaveCSS('text-decoration-line', 'underline')
      await expect(page.locator('.hb-box[data-hit=false] span').first()).not.toHaveCSS('text-decoration-line', /underline/)
      await page.locator('.hb-box').first().click()
      const picked = page.locator('.hb-box[aria-expanded=true] span')
      if (forced) await expect(picked).toHaveCSS('border-width', '3px')
      else await expect(picked).not.toHaveCSS('box-shadow', 'none')
    } else {
      await expect(strike).toBeVisible()
      expect(await strike.evaluate(e => parseFloat(getComputedStyle(e, '::after').height))).toBeGreaterThan(0)
    }
    await see('habit-' + habit)
  }
  await test.info().attach('visible differences', { body: [...pairs, 'Team number vs E', 'First vs Later'].join('\n'), contentType: 'text/plain' })
  await press(page, /^Us$/)
  await expect(page.locator('.hb-own')).toContainText('Our team, first matches')
  await selected(page.locator('.hb-view'))
  await see('us')
  await open('/how')
  await expect(page.locator('.how h2')).toHaveText(['Who reaches the spot?', 'Can anyone peek early?', 'Is this habit real?', 'What we do not claim'])
  await see('how')
  await open('/story')
  await expect(page.locator('.wheel [role=status]')).toHaveText(/^1\. \S/)
  await see('story')
  if (large) {
    const wheel = page.locator('.wheel')
    await expect(wheel.getByRole('button')).toHaveText(['Back', 'Next'])
    for (const scene of [4, 3, 2]) {
      await wheel.press('ArrowLeft')
      await expect(wheel.getByRole('status')).toHaveText(new RegExp('^' + scene + '\\. '))
      await see('story scene ' + scene)
    }
  }
  await open('/together')
  await selected(page.locator('main div:has(> button.word)').first())
  await see('together-coach')
  await page.getByLabel('One sentence for tomorrow').fill('Please wait')
  await press(page, /Lock the words/)
  await press(page, 'Stay here')
  await lock(page).click()
  await sayWhy(page, 'wait')
  await press(page, 'Seat 2')
  const phone = page.locator('[data-viewer=phone]')
  await expect(phone.getByRole('button', { name: 'Seat 1' })).toHaveCSS('text-decoration-line', /line-through/)
  await expect(phone.getByRole('button', { name: 'Seat 3' })).not.toHaveCSS('text-decoration-line', /line-through/)
  await selected(phone.locator('div:has(> button[data-done])'))
  await see('together')
  await open('/?habit=teapots-courtyard-defence-turret')
  await page.getByLabel('Pass between five players').check()
  await press(page, 'Draw what you would do')
  await answerAllFive(page, Array(5).fill('stay'))
  await expect(page.getByRole('button', { name: 'Show all five' })).toBeVisible()
  await see('ready')
  await open('/table')
  for (const [i, name] of ['Back yard', 'The corner', 'Low road', 'Middle gap', 'Stay here'].entries())
    await page.locator('[name=place' + (i + 1) + ']').selectOption(name)
  await see('table form')
  await press(page, 'Open table')
  await expect(page.locator('tbody button')).toHaveCount(5)
  await see('table paths')
  for (const path of ['/play', '/screen', '/privacy', '/saved', '/look/kit', '/missing', '/coach']) {
    await open(path)
    await expect(page.locator('h1').first()).toBeVisible()
    if (path === '/coach') await expect(page.locator('.doors a')).toHaveCount(6)
    await see(path.slice(1))
  }
  await press(page, 'Write the sentence')
  await expect(page.getByLabel('One sentence for tomorrow')).toBeVisible()
  await see('coach writes')
  const routes = readFileSync(new URL('../src/main.tsx', import.meta.url), 'utf8')
  const expected = [...routes.matchAll(/^\s+'([^']+)': page\(/gm)].map(m => m[1]!)
  expect([...visited].sort()).toEqual(expected.sort())
}

for (const mode of [...modes, 'spacing', 'forced'] as const) {
  test(mode + ' keeps the words and shapes', async ({ page, browserName }, info) => {
    test.skip(!['phone', 'laptop'].includes(info.project.name) || browserName !== 'chromium', 'Chromium at 390 and 1366')
    if (mode === 'forced') await page.emulateMedia({ forcedColors: 'active' })
    else if (mode !== 'spacing') {
      const session = await page.context().newCDPSession(page)
      await session.send('Emulation.setEmulatedVisionDeficiency', { type: mode })
    }
    await read(page, mode)
  })
}

for (const scale of [2, 4]) {
  test.describe(scale * 100 + '% zoom', () => {
    test.use({ deviceScaleFactor: scale, viewport: { width: 1280 / scale, height: 720 / scale } })
    test('all steps fit the same window', async ({ page }, info) => {
      test.skip(info.project.name !== 'laptop', 'Desktop window')
      expect(await page.evaluate(() => [innerWidth, innerHeight, devicePixelRatio])).toEqual([1280 / scale, 720 / scale, scale])
      await read(page)
    })
  })
}
for (const width of [320, 390, 768, 1366]) {
  test('double text at ' + width, async ({ page }, info) => {
    test.skip(info.project.name !== 'laptop', 'Set the viewport explicitly')
    await page.setViewportSize({ width, height: 720 })
    await read(page, 'large')
  })
}

test('the layout check catches hidden text, overlap and a blocked button', async ({ page }) => {
  await page.setContent('<style>button{position:absolute;left:10px;top:50px;width:90px;background:white}</style><div style="width:10px;overflow:hidden">Clipped</div><button>Blocked</button><button>Other</button>')
  expect(await layout(page)).toEqual(expect.arrayContaining(['clipped Clipped', 'text overlap Other / Blocked', 'covered Blocked', 'overlap Other / Blocked', 'unreachable Blocked']))
})

test('the map check distinguishes a visible number from a white one on white', async ({ page }) => {
  await page.setContent('<svg class="map" style="background:white;font-size:24px"><text x="20" y="40">1</text><text x="80" y="40" fill="white">2</text></svg>')
  const shot = { fullPage: true, scale: 'css' } as const
  const result = await paint(page, await page.screenshot(shot), 'marks', await page.screenshot({ ...shot, style: hideMarks }))
  expect(result).toEqual({ checked: 2, faults: ['missing ink 2'] })
})
