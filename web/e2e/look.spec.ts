// The look of the whole product: people, titles and motion, and that none of them ever gets in the way of the words.
import { expect, test, type Page } from '@playwright/test'
import { TAB, answerAllFive, finish, openTabs, pick, press, watch } from './help.ts'

let faults: string[]
test.beforeEach(({ page }) => { faults = watch(page) })
test.afterEach(async ({ page }) => {
  expect(faults).toEqual([])
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 'page is too wide').toBeLessThanOrEqual(0)
  await expect(page.locator('body')).not.toContainText(/NaN|undefined|\[object/)
})

const START = 'Draw what you would do'
const button = (page: Page, name: string) => page.getByRole('button', { name })
const FIVE = ['Back yard', 'Back yard', 'Home wall', 'Home wall', 'Long gate']
/** Nobody sees an arrow that nobody drew, so a test draws all five. Held: the clock stops before the reveal opens. */
async function toReveal(page: Page, { held = false, places = FIVE } = {}) {
  if (held) await page.clock.install({ time: 0 })
  await page.goto('/')
  await press(page, START)
  await answerAllFive(page, places, async control => {
    if (held && await control.textContent() === 'Skip') {
      await page.clock.pauseAt(100_000)
    }
    await control.click()
  })
  if (held) await expect(async () => { await page.clock.runFor(5); expect(await page.locator('.reveal').count()).toBe(1) }).toPass({ intervals: [10], timeout: 15_000 })
}
/** How far each word of the title is turned right now. */
const turns = (page: Page) => page.locator('h1 .big-word').evaluateAll((all) => all.map((e) => Math.round(new DOMMatrix(getComputedStyle(e).transform).b * 1000) / 1000 + 0))
/** Stop the opening at one exact moment. The movements are plain CSS, so the browser can hold them there. */
async function openHeldAt(page: Page, ms: number) {
  await page.goto('/', { waitUntil: 'commit' })
  await page.waitForFunction(() => document.querySelectorAll('.opens .big-word').length > 0 && document.getAnimations().length > 8)
  await page.evaluate((at) => document.getAnimations().forEach((a) => { a.pause(); a.currentTime = at }), ms)
}

test('the first button is in view, and one press starts the round', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1, name: 'Same words. Five ways.' })).toBeVisible()
  await expect(button(page, START)).toBeInViewport({ ratio: 1 })
  await press(page, START)
  await expect(page.getByRole('heading', { name: 'Seat 1 of 5' })).toBeVisible()
})

test('the sentence, the map, the button and one coach share the first screen', async ({ page }, info) => {
  test.skip(info.project.name === 'small-phone')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  for (const part of [page.locator('.sentence'), page.locator('svg.map'), button(page, START)]) await expect(part).toBeInViewport({ ratio: 1 })
  await expect(page.locator(':is(.coach, .look-over)').filter({ visible: true })).toHaveCount(1)
  // Five strands of wire, once.
  await expect(page.locator('[data-part="strand"]').filter({ visible: true })).toHaveCount(5)
})

test('a press during the opening ends it at once, and it plays once in a visit', async ({ page }) => {
  await openHeldAt(page, 60)
  expect((await turns(page)).some((b) => Math.abs(b) > 0.1), 'the title should still be swinging').toBe(true)
  await page.mouse.move(4, 300)
  await page.mouse.down()
  expect(await turns(page)).toEqual([0, 0, 0, 0])
  await page.mouse.up()
  await page.reload()
  await expect(button(page, START)).toBeVisible()
  await expect(page.locator('.opens')).toHaveCount(0)
})

test('the first press on the button counts even while the title swings', async ({ page }) => {
  await openHeldAt(page, 60)
  const box = (await button(page, START).boundingBox())!
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
  await expect(page.getByRole('heading', { name: 'Seat 1 of 5' })).toBeVisible()
})

test('the reveal shows the five arrows you drew, the plans in a table and five faces', async ({ page }) => {
  await toReveal(page)
  await expect(page.getByText('All five are you', { exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: '5 arrows, 3 plans.' })).toBeVisible()
  await expect(page.locator('[data-arrow]')).toHaveCount(5)
  await expect(page.locator('[data-spot="open"]')).toContainText('Nobody')
  await expect(page.locator('.big-line')).toHaveText('You asked for one. Nobody went there.')
  await expect(page.locator('.reveal-more')).toContainText('Nobody goes to that spot.')
  await expect(page.locator('.plans tbody tr')).toHaveCount(3)
  await expect(page.locator('.leaning')).toHaveCount(5)
  await expect(page.locator('.lean-hands [data-part="duck"]')).toHaveCount(1)
  await expect(button(page, 'Change the words')).toBeVisible()
})

test('all five arrows start together and end together, and the answer comes later', async ({ page }) => {
  await toReveal(page, { held: true })
  await page.clock.runFor(300)
  await expect(page.locator('[data-arrow]')).toHaveCount(0)
  await page.clock.runFor(350)
  const lines = () => page.locator('[data-arrow]').evaluateAll((all) => all.map((a) => (a.querySelector('path') as SVGPathElement).getTotalLength() + 1.82)) // and the part under the head
  const some = await lines()
  await page.clock.runFor(600)
  const full = await lines()
  await expect(page.locator('[data-spot]')).toHaveAttribute('data-spot', 'shut')
  expect(some).toHaveLength(5)
  const shares = some.map((s, i) => s / full[i]!)
  expect(Math.min(...shares), 'every arrow has started').toBeGreaterThan(0.1)
  expect(Math.max(...shares), 'no arrow is done early').toBeLessThan(0.98)
  expect(Math.max(...shares) - Math.min(...shares), 'they grow at one pace').toBeLessThan(0.08)
  await expect(page.locator('.crowd')).toHaveAttribute('data-up', 'false')
  const words = page.locator('.reveal-part:has(h1)')
  await expect(words, 'the words wait').toHaveCSS('opacity', '0')
  await expect(words).toHaveAttribute('inert')
  await page.clock.runFor(200)
  expect(await lines(), 'nothing grows after the end').toEqual(full)
  await page.keyboard.press('a')
  await page.clock.runFor(200)
  await expect(page.locator('[data-spot]')).toHaveAttribute('data-spot', 'open')
  await expect(page.locator('.crowd')).toHaveAttribute('data-up', 'still')
  await expect(words).toHaveCSS('opacity', '1')
  await expect(page.locator('.reveal h1')).toBeVisible()
  await expect(button(page, 'Change the words')).toBeVisible()
})

test('a curved arrow starts and ends where the drawn one does', async ({ page }) => {
  await page.goto('/')
  await press(page, START)
  const raw: string[][] = []
  // The line goes under the head, so the end of an arrow is where its tip is.
  const read = () => page.locator('[data-arrow]').evaluateAll((all) => all.map((a) => {
    const tip = a.querySelector('[data-head]')!.getAttribute('transform')!.match(/translate\((\S+) (\S+)\)/)!
    return [...a.querySelector('path')!.getAttribute('d')!.match(/-?[\d.]+ -?[\d.]+/g)!, `${Number(tip[1]).toFixed(2)} ${Number(tip[2]).toFixed(2)}`]
  }))
  for (const [i, place] of FIVE.entries()) {
    await expect(page.getByRole('heading', { name: `Seat ${i + 1} of 5` })).toBeVisible()
    await pick(page, place)
    raw.push((await read())[0]!)
    await press(page, 'Lock my arrow')
  }
  await press(page, /^Skip$/)
  await expect(page.locator('[data-spot="open"]')).toBeVisible()
  const drawn = await read()
  drawn.forEach((points, i) => expect([points[0], points.at(-1)], `seat ${i + 1}`).toEqual([raw[i]![0], raw[i]!.at(-1)]))
  expect(drawn.filter((points, i) => points.length > raw[i]!.length).length, 'some arrows are curves').toBeGreaterThan(1)
})

test('the answer and the next step fit one screen', async ({ page }, info) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  // Five plans need the most rows.
  await toReveal(page, { places: ['Back yard', 'Far shed', 'Home wall', 'stay', 'Middle gap'] })
  const parts = [page.locator('.reveal svg.map'), page.locator('.reveal h1'), ...(info.project.name === 'laptop' ? [page.locator('.plans'), button(page, 'Change the words')] : [])]
  await expect(page.locator('.plans tbody tr')).toHaveCount(5)
  await expect(page.getByText('2 more plans')).toHaveCount(0)
  if (info.project.name !== 'small-phone') for (const part of parts) await expect(part).toBeInViewport({ ratio: 1 })
})

test('the keyboard alone can start, answer and lock', async ({ page }) => {
  await page.goto('/')
  await expect(button(page, START)).toBeVisible()
  const reach = async (name: string) => {
    for (let i = 0; i < 20; i++) {
      await page.keyboard.press(TAB)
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
  await expect(page.locator('div:has(> .page)'), 'focus moves to the new step').toBeFocused()
  await reach('No drawing')
  await page.keyboard.type('Back')
  await reach('Lock my arrow')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { name: 'Seat 2 of 5' })).toBeVisible()
})

const endless = (page: Page) => page.evaluate(() => document.getAnimations().filter((a) => a.effect?.getTiming().iterations === Infinity).map((a) => a.playState))

test('one button stops every small loop, and nothing moves by itself while somebody draws', async ({ page }) => {
  await page.goto('/')
  await expect(button(page, START)).toBeVisible()
  const loops = await endless(page)
  expect(loops.length, 'eyes and wires move').toBeGreaterThan(5)
  expect(new Set(loops)).toEqual(new Set(['running']))
  await press(page, 'Pause the small moves')
  await expect(button(page, 'Play the small moves')).toBeVisible()
  expect(new Set(await endless(page))).toEqual(new Set(['paused']))
  await press(page, 'Play the small moves')
  await press(page, START)
  await expect(page.getByRole('heading', { name: 'Seat 1 of 5' })).toBeVisible()
  await expect(button(page, 'Pause the small moves')).toHaveCount(0)
  await pick(page, 'Back yard')
  expect(await endless(page)).toEqual([])
})

test.describe('with less motion', () => {
  test.use({ contextOptions: { reducedMotion: 'reduce' } })
  test('every page starts as the finished picture', async ({ page }) => {
    for (const path of ['/', '/how', '/peek', '/cheat', '/privacy', '/coach', '/screen', '/nowhere']) {
      await page.goto(path)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      expect(await page.evaluate(() => document.getAnimations().length), path).toBe(0)
      expect((await turns(page)).filter(Boolean)).toEqual([])
      await expect(button(page, 'Pause the small moves')).toHaveCount(0)
    }
  })
  test('the reveal opens finished', async ({ page }) => {
    await toReveal(page)
    await expect(page.locator('[data-spot="open"]')).toHaveCount(1)
    await expect(button(page, 'Change the words')).toBeVisible()
    expect(await page.locator('.crowd [data-part="rise"]').evaluateAll((all) => all.map((e) => getComputedStyle(e).transform))).toEqual(Array(5).fill('none'))
  })
})

test('the links sit in the bar on a laptop, and in a menu that gives focus back on a phone', async ({ page }) => {
  await page.goto('/')
  if (page.viewportSize()!.width >= 1024) {
    await expect(page.getByRole('navigation', { name: 'Main' }).getByRole('link')).toHaveText(['The story', 'Habit map', 'Together', 'Coach room', 'How it works'])
    await expect(button(page, 'Menu')).toBeHidden()
    return
  }
  await button(page, 'Menu').tap()
  const sheet = page.getByRole('dialog', { name: 'Menu' })
  await expect(sheet.getByRole('link')).toHaveText([/The story/, /Habit map/, /Together/, /Coach room/, /How it works/])
  await sheet.getByRole('button', { name: 'Close' }).tap()
  await expect(sheet).toBeHidden()
  await expect(button(page, 'Menu')).toBeFocused()
})

/** No drawing over a word, a map or a control, and nothing off the side, at every size. */
async function clear(page: Page, where: string, sizes: readonly (readonly [number, number])[], { art = 4, words = 5 } = {}) {
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height })
    await page.evaluate(() => document.fonts.ready)
    const wrong = await page.evaluate(() => {
      const boxed = (css: string) => [...document.querySelectorAll(css)].filter((e) => !e.closest('clipPath') && e.checkVisibility()).map((e) => ({ e, r: e.getBoundingClientRect() })).filter(({ r }) => r.width > 0 && r.height > 0)
      const named = (e: Element) => `${e.closest('[data-part]')?.getAttribute('data-part') ?? e.tagName} "${e.textContent?.trim().slice(0, 20)}"`
      // A turned shape is smaller than the box round it, so ask the shape itself about points inside the word.
      const covers = (e: Element, r: DOMRect, w: DOMRect) => {
        // A picture in its own file cannot be asked, so its whole box must keep off the word.
        if (e instanceof HTMLImageElement) return Math.min(r.right, w.right) - Math.max(r.left, w.left) > 1 && Math.min(r.bottom, w.bottom) - Math.max(r.top, w.top) > 1
        const shape = e as SVGGeometryElement
        const back = shape.getScreenCTM()!.inverse()
        const edge = e.closest('.edge-body, .lean')?.getBoundingClientRect().bottom ?? Infinity
        for (let x = Math.max(r.left, w.left + 1); x < Math.min(r.right, w.right - 1); x += 2) for (let y = Math.max(r.top, w.top + 1); y < Math.min(r.bottom, w.bottom - 1, edge); y += 2) {
          const at = new DOMPoint(x, y).matrixTransform(back)
          const { fill, stroke } = getComputedStyle(shape)
          if ((fill !== 'none' && shape.isPointInFill(at)) || (stroke !== 'none' && shape.isPointInStroke(at))) return true
        }
        return false
      }
      const words = boxed('.big-word, .bar a, .bar button, svg.map, .strip, main :is(p, h1:not(.big-title), h2, legend, label, button, a, select, input, textarea, summary, th, td, li)')
      const art = boxed(':is(.coach, .look-over, .lean, .lean-hands, .player, .five, .lost, .how, .ready) :is(path, rect, circle, ellipse, img)')
      const over = words.flatMap((w) => art.filter((a) => covers(a.e, a.r, w.r)).map((a) => `${named(a.e)} is over ${named(w.e)}`))
      const off = words.filter((w) => w.r.left < -1 || w.r.right > innerWidth + 1).map((w) => `${named(w.e)} runs off the side`)
      // The coach is one person: her big picture or her face over the edge, never both.
      const coaches = [...document.querySelectorAll('.page:not(.tile) :is(.coach, .look-over)')].filter((e) => e.getClientRects().length).length
      return { words: words.length, art: art.length, coaches, over, off }
    })
    expect(wrong.words, `the check must find words: ${where}`).toBeGreaterThan(words)
    expect(wrong.art, `the check must find drawings: ${where}`).toBeGreaterThan(art)
    expect(wrong.coaches, `${where} at ${width} by ${height}: one coach at most`).toBeLessThanOrEqual(1)
    expect([...new Set([...wrong.over, ...wrong.off])], `${where} at ${width} by ${height}`).toEqual([])
  }
}
const WIDE = [[1024, 768], [1280, 720], [1366, 768], [1440, 900], [1600, 900], [1920, 1080], [2560, 1440]] as const
const NARROW = [[320, 640], [360, 640], [390, 844], [430, 932], [768, 1024]] as const
const sizesOf = (name: string) => name === 'laptop' ? WIDE : NARROW

test('no drawing covers a word or a control, on every step alone', async ({ page }, info) => {
  test.slow()
  const sizes = sizesOf(info.project.name)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await expect(button(page, START)).toBeVisible()
  await clear(page, 'first page', sizes)
  await press(page, 'Use my words')
  await clear(page, 'your own words', sizes)
  await page.evaluate(() => sessionStorage.clear())
  await toReveal(page)
  await clear(page, 'reveal', sizes)
  await press(page, 'Change the words')
  await clear(page, 'change the words', sizes)
  await press(page, 'Try it on a similar round')
  await answerAllFive(page, FIVE)
  await clear(page, 'second reveal', sizes)
  await press(page, 'Put both side by side')
  await clear(page, 'side by side', sizes)
  await press(page, 'Finish with these words')
  await clear(page, 'last line', sizes)
  await finish(page)
  await clear(page, 'card', sizes)
})

test('no drawing covers a word or a control, in a room and on the other pages', async ({ page, context }, info) => {
  test.slow()
  const sizes = sizesOf(info.project.name)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  for (const path of ['/how', '/peek', '/cheat', '/privacy', '/nowhere', '/play', '/screen']) { await page.goto(path); await expect(page.locator('h1')).toBeVisible(); await expect(page.locator('.coach:not(:has(svg))')).toHaveCount(0); await clear(page, path, sizes, { art: path === '/nowhere' || path === '/peek' || path === '/cheat' ? 0 : 2, words: 4 }) } // one file there, not many shapes
  await page.goto('/nowhere'); await expect(page.locator('.quiet-art')).toBeInViewport({ ratio: 0.9 })
  await page.locator('.quiet-art').evaluate((e) => (e as HTMLImageElement).decode())
  const empty = await openTabs(context, { seats: 0 })
  await expect(empty.big!.locator('.quiet-art')).toBeInViewport({ ratio: 0.9 })
  await empty.big!.locator('.quiet-art').evaluate((e) => (e as HTMLImageElement).decode())
  await clear(empty.big!, 'nobody is here yet', sizes, { art: 0, words: 1 })
  await empty.coach.close(); await empty.big!.close()
  const { coach, players, big } = await openTabs(context, { seats: 1 })
  const seat = players[0]!
  for (const p of [coach, seat, big!]) await p.emulateMedia({ reducedMotion: 'reduce' })
  await clear(coach, 'coach lobby', sizes, { art: info.project.name === 'laptop' ? 4 : -1 }); await clear(seat, 'seat lobby', sizes, { words: 3 }); await clear(big!, 'screen lobby', sizes, { words: 3 })
  await press(coach, 'Write the sentence')
  await clear(coach, 'coach writes', sizes); await clear(big!, 'screen waits', sizes, { words: 3 })
  await press(coach, 'Use an example'); await press(coach, /Lock the words/)
  await expect(coach.getByRole('heading', { name: /^0 of \d locked/ })).toBeVisible()
  await clear(coach, 'coach waits', sizes); await clear(big!, 'screen while they draw', sizes, { words: 4 })
  await pick(seat, 'Back yard'); await press(seat, 'Lock my arrow')
  await expect(seat.getByRole('heading', { name: /Which word/ })).toBeVisible()
  await clear(seat, 'why', sizes)
})

test('a picture that does not come leaves no hole behind', async ({ page }) => {
  await page.route('**/*unplugged*.svg', (r) => r.abort())
  const stopped = page.waitForEvent('requestfailed', (r) => r.url().includes('unplugged'))
  await page.goto('/play?room=missing')
  await stopped
  await expect(page.getByRole('link', { name: 'Open a room' })).toBeVisible()
  await expect(page.locator('.quiet-art')).toBeHidden()
  await expect(page.locator('.player')).toBeHidden()
  // The picture was stopped on purpose, and each browser says that in its own words or not at all. Any other message still fails the test.
  expect(faults.splice(0).filter((f) => !/unplugged|^Failed to load resource: net::ERR_FAILED$/.test(f))).toEqual([])
})

test('text is large and strong enough, and buttons are easy to hit', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const read = async (where: string) => {
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    const read = await page.evaluate(() => {
      const paint = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!
      const rgba = (c: string) => { paint.clearRect(0, 0, 1, 1); paint.fillStyle = c; paint.fillRect(0, 0, 1, 1); return [...paint.getImageData(0, 0, 1, 1).data] as [number, number, number, number] }
      const light = (c: number[]) => { const [r, g, b] = c.map((v) => { const s = v / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4 }); return 0.2126 * r! + 0.7152 * g! + 0.0722 * b! }
      const bad: string[] = []
      let checked = 0
      const walk = document.createTreeWalker(document.querySelector('.page')!, NodeFilter.SHOW_TEXT)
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
      const small = [...document.querySelectorAll('.page button, .bar a')].filter((b) => { const r = b.getBoundingClientRect(); return r.height > 0 && r.height < 47.5 }).map((b) => `${b.textContent} is too small to hit`)
      return { bad: [...bad, ...small], checked }
    })
    expect(read.checked, 'the check must read text').toBeGreaterThan(4)
    expect(read.bad, where).toEqual([])
  }
  for (const path of ['/', '/how', '/peek', '/cheat', '/privacy', '/nowhere', '/play', '/screen', '/coach']) { await page.goto(path); await read(path) }
  await toReveal(page)
  await read('reveal')
  await press(page, 'Finish with these words')
  await read('last line')
  await finish(page)
  await read('card')
})

test('on a slow line, the row about recorded answers comes without pushing the note down', async ({ page }) => {
  let go = () => {}
  const held = new Promise<void>(resolve => { go = resolve })
  await page.route('**/Recording*.js', async route => { await held; await route.continue() })
  await page.goto('/')
  await press(page, 'Use my words')
  const note = page.locator('.start-say .note')
  const before = await note.evaluate(e => e.getBoundingClientRect().top + scrollY)
  const row = page.getByText(/Draw one arrow or skip\.|Nobody has answered this yet\./)
  await expect(row).toHaveCount(0)
  go()
  await expect(row).toBeVisible()
  expect(await note.evaluate(e => e.getBoundingClientRect().top + scrollY)).toBeCloseTo(before, 0)
})
