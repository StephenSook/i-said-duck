import { expect, test, type Page } from '@playwright/test'

let faults: string[]
test.beforeEach(({ page }) => {
  faults = []
  page.on('console', (m) => { if (m.type() === 'error') faults.push(m.text()) })
  page.on('pageerror', (e) => faults.push(e.message))
})
test.afterEach(async ({ page }) => {
  expect(faults).toEqual([])
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 'page is too wide').toBeLessThanOrEqual(0)
  await expect(page.locator('body')).not.toContainText(/NaN|undefined|\[object/)
})

const START = 'Draw what you would do'
const button = (page: Page, name: string) => page.getByRole('button', { name })

/** Hold the page clock, so a test can look at one exact moment of a movement. */
async function openHeld(page: Page, path: string) {
  await page.clock.install({ time: 0 })
  await page.clock.pauseAt(1000)
  await page.goto(path, { waitUntil: 'commit' })
  await expect(async () => {
    await page.clock.runFor(5)
    expect(await page.locator('.lb').count()).toBe(1)
  }).toPass({ intervals: [10], timeout: 15_000 })
}
/** How far each part is turned. Drawings carry their turn as an attribute, words carry it as a style. */
const turns = (page: Page, css: string) => page.locator(css).evaluateAll((all) => all.map((e) => {
  const m = e instanceof SVGGraphicsElement ? e.transform.baseVal.consolidate()?.matrix : new DOMMatrix(getComputedStyle(e).transform)
  return Math.round((m?.b ?? 0) * 1000) / 1000 + 0
}))

async function answerSeats(page: Page, places: readonly string[], from = 1) {
  for (const [i, place] of places.entries()) {
    await expect(page.getByRole('heading', { name: `Seat ${i + from} of 5` })).toBeVisible()
    await page.getByLabel(/No drawing/).selectOption(place)
    await button(page, 'Lock my arrow').click()
  }
}

const FIVE = ['Back yard', 'Back yard', 'Home wall', 'Home wall', 'Long gate']
/** Draw all five, because the reveal only ever shows arrows that somebody drew. Held: the clock stops before the last one. */
async function toReveal(page: Page, held = false) {
  if (held) await page.clock.install({ time: 0 })
  await page.goto('/look/b')
  await button(page, START).click()
  await answerSeats(page, FIVE.slice(0, 4))
  if (held) await page.clock.pauseAt(100_000)
  await answerSeats(page, FIVE.slice(4), 5)
  if (held) await expect(async () => { await page.clock.runFor(5); expect(await page.locator('.lb-answer').count()).toBe(1) }).toPass({ intervals: [10], timeout: 15_000 })
}

const DRAWN = 'the reveal of a round somebody drew'
const open = (page: Page, path: string) => path === DRAWN ? toReveal(page) : page.goto(path)

test('the first button is in view, and one press starts the round', async ({ page }) => {
  await page.goto('/look/b')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/Same words\.\s+Five\s+ways\./)
  await expect(button(page, START)).toBeInViewport({ ratio: 1 })
  await button(page, START).click()
  await expect(page.getByRole('heading', { name: 'Seat 1 of 5' })).toBeVisible()
})

test('a press during the opening ends it at once', async ({ page }) => {
  await openHeld(page, '/look/b')
  await page.clock.runFor(60)
  expect((await turns(page, '.lb-stage .lb-word')).some((b) => Math.abs(b) > 0.1), 'the title should still be swinging').toBe(true)
  await page.mouse.move(4, 300)
  await page.mouse.down()
  expect(await turns(page, '.lb-stage .lb-word')).toEqual([0, 0, 0, 0])
  await page.mouse.up()
})

test('the first press on the button counts even while the title swings', async ({ page }) => {
  await openHeld(page, '/look/b')
  const box = (await button(page, START).boundingBox())!
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
  await page.clock.runFor(200)
  await expect(page).toHaveURL(/step=draw/)
})

test('a link to the reveal shows no arrows before anybody has drawn, and starts a round', async ({ page }) => {
  await page.goto('/look/b?step=reveal')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/Nobody has\s+answered\s+yet\./)
  await expect(page.locator('[data-arrow]')).toHaveCount(0)
  await button(page, START).click()
  await expect(page.getByRole('heading', { name: 'Seat 1 of 5' })).toBeVisible()
})

test('the reveal shows the five arrows you drew and the open spot', async ({ page }) => {
  await toReveal(page)
  await expect(page.getByText('All five are you')).toBeVisible()
  await expect(page.getByRole('heading', { name: /5 arrows,\s+3 plans\./ })).toBeVisible()
  await expect(page.locator('[data-arrow]')).toHaveCount(5)
  await expect(page.locator('[data-spot="open"]')).toContainText('Nobody')
  await expect(page.getByText('Nobody goes to that spot.')).toBeVisible()
  await expect(page.locator('tbody tr')).toHaveCount(3)
  await expect(page.locator('.lb-lean')).toHaveCount(5)
  await expect(page.locator('.lb-crowd .lean-hands [data-part="duck"]')).toHaveCount(1)
  await expect(button(page, 'Change the words')).toBeVisible()
})

test('the reveal gives eyes time: arrows first, the answer later, and a key skips to the end', async ({ page }) => {
  await toReveal(page, true)
  await page.clock.runFor(1300)
  await expect(page.locator('[data-arrow]')).toHaveCount(5)
  await expect(page.locator('[data-spot]')).toHaveAttribute('data-spot', 'shut')
  await expect(page.locator('.lb-result h1')).toBeHidden()
  await page.keyboard.press('a')
  await page.clock.runFor(200)
  await expect(page.locator('[data-spot]')).toHaveAttribute('data-spot', 'open')
  await expect(page.locator('.lb-result h1')).toBeVisible()
  await expect(button(page, 'Change the words')).toBeVisible()
})

test('one person can play, change the words and play again', async ({ page }) => {
  await page.goto('/look/b')
  await button(page, START).click()
  await answerSeats(page, ['Back yard', 'Back yard', 'Home wall', 'The corner', 'Middle gap'])
  await expect(page.getByText('All five are you')).toBeVisible()
  await expect(page.getByRole('heading', { name: /5 arrows,\s+\d plans?\./ })).toBeVisible()
  await button(page, 'Change the words').click()
  const words = 'Seat 4 clears the corner. Everyone else waits.'
  await page.getByLabel('Your sentence').fill(words)
  await button(page, 'Draw it again').click()
  await expect(page.getByText(words)).toBeVisible()
  await answerSeats(page, ['Home wall', 'Home wall', 'Home wall', 'The corner', 'Home wall'])
  await expect(page.getByRole('heading', { name: /5 arrows,\s+\d plans?\./ })).toBeVisible()
  // Back at the start, the first press still works.
  await page.getByRole('link', { name: 'I Said Duck, first page' }).click()
  await button(page, START).click()
  await expect(page.getByRole('heading', { name: 'Seat 1 of 5' })).toBeVisible()
})

test('the keyboard alone can start, answer and lock', async ({ page }) => {
  await page.goto('/look/b')
  await expect(button(page, START)).toBeVisible()
  const reach = async (name: string) => {
    for (let i = 0; i < 20; i++) {
      await page.keyboard.press('Tab')
      const at = await page.evaluate(() => {
        const e = document.activeElement as HTMLElement
        const s = getComputedStyle(e)
        return { name: e.getAttribute('aria-label') ?? (e as HTMLSelectElement).labels?.[0]?.textContent ?? e.textContent ?? '', ring: s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 2 }
      })
      expect(at.ring, `no focus ring on ${at.name}`).toBe(true)
      if (at.name.includes(name)) return
    }
    throw new Error(`Tab never reached ${name}`)
  }
  await reach(START)
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { name: 'Seat 1 of 5' })).toBeVisible()
  await expect(page.locator('div:has(> .lb)'), 'focus moves to the new step').toBeFocused()
  await reach('No drawing')
  await page.keyboard.type('Back')
  await reach('Lock my arrow')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { name: 'Seat 2 of 5' })).toBeVisible()
})

test('one button stops every small loop', async ({ page }) => {
  await openHeld(page, '/look/b')
  const strands = '.lb-first [data-sway]'
  await page.clock.runFor(3500)
  const early = await turns(page, strands)
  await page.clock.runFor(900)
  expect(await turns(page, strands), 'the wires should be moving').not.toEqual(early)
  await button(page, 'Pause the small moves').click()
  await page.clock.runFor(100)
  const held = await turns(page, strands)
  await page.clock.runFor(4000)
  expect(await turns(page, strands)).toEqual(held)
  await expect(button(page, 'Play the small moves')).toBeVisible()
})

test.describe('with less motion', () => {
  test.use({ contextOptions: { reducedMotion: 'reduce' } })
  test('every page starts as the finished picture', async ({ page }) => {
    await openHeld(page, '/look/b')
    expect(await turns(page, '.lb-stage .lb-word')).toEqual([0, 0, 0, 0])
    await expect(button(page, 'Pause the small moves')).toHaveCount(0)
  })
  test('the reveal opens finished', async ({ page }) => {
    await toReveal(page)
    await expect(page.locator('[data-spot="open"]')).toHaveCount(1)
    await expect(button(page, 'Change the words')).toBeVisible()
  })
})

test('the sheet shows everyone three ways, in parts that can move', async ({ page }) => {
  await page.goto('/look/b?step=people')
  const people = page.locator('.lb-sheet').getByRole('img')
  await expect(people).toHaveCount(18)
  const missing = await people.evaluateAll((all) => all.flatMap((svg) => ['head', 'arm-left', 'arm-right'].filter((part) => !svg.querySelector(`[data-part="${part}"]`)).map((part) => `${svg.getAttribute('aria-label')}: ${part}`)))
  expect(missing).toEqual([])
  await expect(page.getByRole('img', { name: 'The coach holds out the wire' }).locator('[data-part="strand"]')).toHaveCount(5)
  await expect(page.locator('.lb-sheet [data-part="duck"]')).toHaveCount(1)
})

test('the links sit in the bar on a laptop, and in a menu that gives focus back on a phone', async ({ page }, info) => {
  await page.goto('/look/b')
  if (info.project.name === 'laptop') {
    await expect(page.getByRole('navigation', { name: 'Main' }).getByRole('link')).toHaveText(['Habit map', 'Together', 'How it works'])
    await expect(button(page, 'Menu')).toBeHidden()
    return
  }
  await button(page, 'Menu').tap()
  const sheet = page.getByRole('dialog', { name: 'Menu' })
  await expect(sheet.getByRole('link')).toHaveText([/Habit map/, /Together/, /How it works/])
  await sheet.getByRole('button', { name: 'Close' }).tap()
  await expect(sheet).toBeHidden()
  await expect(button(page, 'Menu')).toBeFocused()
})

test('no drawing covers a word or a control, and nothing runs off the side', async ({ page }, info) => {
  const sizes = info.project.name === 'laptop' ? [[1024, 768], [1280, 720], [1366, 768], [1440, 900], [1600, 900], [1920, 1080], [2560, 1440]] : [[320, 640], [360, 640], [390, 844], [430, 932], [768, 1024]]
  await page.emulateMedia({ reducedMotion: 'reduce' })
  for (const path of ['/look/b', DRAWN, '/look/b?step=people']) {
    await open(page, path)
    for (const [width, height] of sizes as [number, number][]) {
      await page.setViewportSize({ width, height })
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      await page.evaluate(() => document.fonts.ready)
      const wrong = await page.evaluate(() => {
        const boxed = (css: string) => [...document.querySelectorAll(css)].filter((e) => !e.closest('clipPath')).map((e) => ({ e, r: e.getBoundingClientRect() })).filter(({ r }) => r.width > 0 && r.height > 0)
        const named = (e: Element) => `${e.closest('[data-part]')?.getAttribute('data-part') ?? e.tagName} "${e.textContent?.trim().slice(0, 20)}"`
        // A turned shape is smaller than the box round it, so ask the shape itself about points inside the word.
        const covers = (e: Element, r: DOMRect, w: DOMRect) => {
          const shape = e as SVGGeometryElement
          const back = shape.getScreenCTM()!.inverse()
          const edge = e.closest('.peek-body, .lean')?.getBoundingClientRect().bottom ?? Infinity
          for (let x = Math.max(r.left, w.left + 1); x < Math.min(r.right, w.right - 1); x += 2) for (let y = Math.max(r.top, w.top + 1); y < Math.min(r.bottom, w.bottom - 1, edge); y += 2) {
            const at = new DOMPoint(x, y).matrixTransform(back)
            const { fill, stroke } = getComputedStyle(shape)
            if ((fill !== 'none' && shape.isPointInFill(at)) || (stroke !== 'none' && shape.isPointInStroke(at))) return true
          }
          return false
        }
        const words = boxed('.lb-word, .lb-say p, .lb-main, .lb-mapbox .map, .lb-bar a, .lb-bar button, .lb-facts > *')
        const art = boxed(':is(.lb-coach, .lb-peek, .lean, .lean-hands) :is(path, rect, circle)')
        const over = words.flatMap((w) => art.filter((a) => covers(a.e, a.r, w.r)).map((a) => `${named(a.e)} is over ${named(w.e)}`))
        const off = words.filter((w) => w.r.left < -1 || w.r.right > innerWidth + 1).map((w) => `${named(w.e)} runs off the side`)
        return { words: words.length, art: art.length, over, off }
      })
      expect(wrong.words, 'the check must find words').toBeGreaterThan(5)
      if (!path.endsWith('people')) expect(wrong.art, 'the check must find drawings').toBeGreaterThan(4)
      expect([...wrong.over, ...wrong.off], `${path} at ${width} by ${height}`).toEqual([])
    }
  }
})

test('text is large and strong enough, and buttons are easy to hit', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  for (const path of ['/look/b', DRAWN, '/look/b?step=people']) {
    await open(page, path)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    const read = await page.evaluate(() => {
      const paint = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!
      const rgba = (c: string) => { paint.clearRect(0, 0, 1, 1); paint.fillStyle = c; paint.fillRect(0, 0, 1, 1); return [...paint.getImageData(0, 0, 1, 1).data] as [number, number, number, number] }
      const light = (c: number[]) => { const [r, g, b] = c.map((v) => { const s = v / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4 }); return 0.2126 * r! + 0.7152 * g! + 0.0722 * b! }
      const bad: string[] = []
      let checked = 0
      const walk = document.createTreeWalker(document.querySelector('.lb')!, NodeFilter.SHOW_TEXT)
      for (let n = walk.nextNode(); n; n = walk.nextNode()) {
        const e = n.parentElement!
        if (!n.textContent!.trim() || e.closest('svg') || !e.getClientRects().length) continue
        const s = getComputedStyle(e)
        let ground: Element | null = e
        while (ground && rgba(getComputedStyle(ground).backgroundColor)[3] < 255) ground = ground.parentElement
        const [a, b] = [light(rgba(s.color)), light(ground ? rgba(getComputedStyle(ground).backgroundColor) : [255, 255, 255])]
        const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
        const size = parseFloat(s.fontSize)
        checked++
        if (size < 14) bad.push(`${n.textContent} is ${size}px`)
        if (ratio < (size >= 24 ? 3 : 4.5)) bad.push(`${n.textContent} has contrast ${ratio.toFixed(1)}`)
      }
      const small = [...document.querySelectorAll('.lb button, .lb-bar a')].filter((b) => { const r = b.getBoundingClientRect(); return r.height > 0 && r.height < 47.5 }).map((b) => `${b.textContent} is too small to hit`)
      return { bad: [...bad, ...small], checked }
    })
    expect(read.checked, 'the check must read text').toBeGreaterThan(5)
    expect(read.bad, path).toEqual([])
  }
})
