import { expect, test, type Locator, type Page } from '@playwright/test'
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
        for (let p: Element | null = e; p && p !== document.body; p = p.parentElement) {
          const css = getComputedStyle(p)
          if (css.display === 'inline' || !p.getClientRects().length) continue
          const b = p.getBoundingClientRect()
          if ((/hidden|clip/.test(css.overflowX) && (r.left < b.left - 1 || r.right > b.right + 1)) ||
              (/hidden|clip/.test(css.overflowY) && (r.top < b.top - 1 || r.bottom > b.bottom + 1)))
            faults.add('clipped ' + name)
        }
      }
    }
    const controls = Array.from(root.querySelectorAll<HTMLElement>('button, a[href], input, select, textarea, summary, [role=button]'))
      .filter(e => !e.closest('[inert]') && e.checkVisibility({ visibilityProperty: true }) && e.getBoundingClientRect().width)
    if (!controls.length) faults.add('no controls')
    const ruler = document.createElement('canvas').getContext('2d')!
    const boxes = controls.map(e => e.getBoundingClientRect())
    const label = (e: HTMLElement) => e.getAttribute('aria-label') || e.innerText.slice(0, 32) || e.tagName
    for (const [i, e] of controls.entries()) {
      const a = boxes[i]!
      if (a.left < -1 || a.right > innerWidth + 1) faults.add('outside ' + label(e))
      if (e.matches('button, a.button, a.toggle, summary, select') && a.height < 47.5) faults.add('short ' + label(e))
      if (e instanceof HTMLSelectElement && e.checkVisibility({ opacityProperty: true })) {
        const style = getComputedStyle(e)
        const width = e.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)
        const value = e.selectedOptions[0]?.text ?? ''
        ruler.font = style.font
        if (ruler.measureText(value).width > width + 1) faults.add('clipped option ' + value)
      }
      for (let j = 0; j < i; j++) {
        const b = boxes[j]!
        if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
            Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1)
          faults.add('overlap ' + label(e) + ' / ' + label(controls[j]!))
      }
      if (e.matches(':disabled')) continue
      e.scrollIntoView({ block: 'center', behavior: 'instant' })
      const b = e.getBoundingClientRect()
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
async function read(page: Page, mode?: typeof modes[number], large = false) {
  const open = async (url: string) => {
    await page.goto(url)
    if (large) {
      await page.addStyleTag({ content: 'html { font-size: 200% !important }' })
      await expect(page.locator('html')).toHaveCSS('font-size', '32px')
    }
    await page.locator('main').waitFor()
  }
  const see = async (step: string) => {
    if (!mode) {
      expect.soft(await layout(page), step).toEqual([])
      return
    }
    const body = await page.screenshot({ fullPage: true, animations: 'disabled' })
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
      await expect(rate).toContainText(/\d+ of \d+/)
      await expect(rate.locator('p').last()).toContainText(/\w+ \d+, \d{4}/)
    }
    await selected(page.locator('.hb-view'))
    await selected(page.getByRole('group', { name: 'What the map shows' }))
    await expect(page.locator('.hb-all [aria-current=true]')).toHaveCSS('box-shadow', /inset/)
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
      await expect(page.locator('.hb-box[aria-expanded=true] span')).not.toHaveCSS('box-shadow', 'none')
    } else {
      await expect(strike).toBeVisible()
      expect(await strike.evaluate(e => parseFloat(getComputedStyle(e, '::after').height))).toBeGreaterThan(0)
    }
    await see('habit-' + habit)
  }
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
}

for (const mode of modes) {
  test(mode + ' keeps the words and shapes', async ({ page, browserName }, info) => {
    test.skip(info.project.name !== 'laptop' || browserName !== 'chromium', 'One Chromium capture per mode')
    const session = await page.context().newCDPSession(page)
    await session.send('Emulation.setEmulatedVisionDeficiency', { type: mode })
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
    await read(page, undefined, true)
  })
}

test('the layout check catches hidden text, overlap and a blocked button', async ({ page }) => {
  await page.setContent('<style>button{position:absolute;left:10px;top:50px;width:90px}</style><div style="width:10px;overflow:hidden">Clipped</div><button>Blocked</button><button>Other</button>')
  expect(await layout(page)).toEqual(expect.arrayContaining(['clipped Clipped', 'overlap Other / Blocked', 'unreachable Blocked']))
})
