// The page that explains it to a stranger. How it looks is judged by eye. These are the parts a machine can hold on to.
import { readFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { expect, test, type Page } from '@playwright/test'
import { TAB, fits, watch, whole } from './help.ts'
import { both, print, settings, walk, wide, type Shots } from './shots.ts'

const SIZES = [[320, 640], [390, 844], [768, 1024], [1023, 768], [1024, 768], [1366, 768], [1440, 900], [1920, 1080], [2560, 1440], [683, 384]] as const // the last one is a laptop at 200% zoom
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const open = async (page: Page, calm = false) => {
  if (calm) await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/story')
  await expect(page.locator('h1')).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
}
const jump = (page: Page, css: string) => page.locator(css).first().evaluate((e) => e.scrollIntoView({ block: 'center', behavior: 'instant' }))
const running = (page: Page) => page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running').length)
const laptop = (project: string) => test.skip(project !== 'laptop', 'It sets its own sizes, so once is enough')

test('it opens from the first page and leads into a round', async ({ page }) => {
  const faults = watch(page)
  await page.goto('/')
  await page.getByRole('link', { name: 'New here? See the story' }).click()
  await expect(page).toHaveURL(/\/story$/)
  await expect(page).toHaveTitle('The story | I Said Duck')
  await expect(page.locator('h1')).toHaveAccessibleName('Duck!')
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(0)
  await expect(page.locator('footer')).toContainText('No real match is shown')
  await expect(page.locator('footer')).toContainText("isn't endorsed by Riot Games")
  await fits(page)
  await page.locator('.next').getByRole('link', { name: 'Play a round' }).click()
  await expect(button(page, 'Draw what you would do')).toBeVisible()
  expect(faults).toEqual([])
})

test('nothing is wider than the screen at any size', async ({ page }, info) => {
  laptop(info.project.name)
  await open(page)
  for (const [width, height] of SIZES) {
    await page.setViewportSize({ width, height })
    for (const css of ['.open', '.hang', '.knot-stage', '.wheel', '.screens', '.cards', '.three', '.next', '.foot']) {
      await jump(page, css)
      await whole(page)
      // Cutting the side off would hide a word, so each word is asked where it ends. Cards on their way out may leave.
      const cut = await page.locator('main :is(h1, h2, h3, p, button, a), .goodbye span').evaluateAll((all) => all.filter((e) => !e.closest('.stack')).map((e) => ({ text: e.textContent!.slice(0, 24), r: e.getBoundingClientRect() })).filter(({ r }) => r.width > 1 && (r.left < -1 || r.right > innerWidth + 1)).map(({ text }) => text))
      expect(cut, `${width} ${css}`).toEqual([])
    }
  }
})

test('the tilted frames, cards and last hand fit, and clouds miss the title', async ({ page }, info) => {
  laptop(info.project.name)
  await open(page, true)
  for (const [width, height] of SIZES) {
    await page.setViewportSize({ width, height })
    const art = page.locator('.screens .double-frame > div, .plain-list li, .peekers')
    await expect(art).toHaveCount(11)
    const cut = await art.evaluateAll(nodes => nodes.filter(node => {
      const box = node.getBoundingClientRect()
      return box.left < -0.5 || box.right > innerWidth + 0.5
    }).map(node => node.parentElement!.className))
    expect.soft(cut, String(width)).toEqual([])
    const clouds = page.locator('.next .drift svg')
    await expect(clouds).toHaveCount(2)
    const gap = await clouds.evaluateAll(nodes => document.querySelector('.next h2')!.getBoundingClientRect().top -
      Math.max(...nodes.map(node => node.getBoundingClientRect().bottom)))
    expect.soft(gap, String(width)).toBeGreaterThan(0)
  }
})

test('the coach names the seat and the five plans stay', async ({ page }) => {
  await open(page)
  const pictures = page.locator('.screens').getByRole('img')
  await expect(pictures).toHaveCount(3)
  const plans = async (i: number) => {
    const name = await pictures.nth(i).evaluate(e => e.getAttribute('alt') ?? e.getAttribute('aria-label'))
    const match = name?.match(/5 arrows, (\d+) plans?\./)
    expect(match, name ?? 'Missing result').toBeTruthy()
    return Number(match![1])
  }
  expect(await plans(1)).toBe(5)
  expect(await plans(2)).toBe(5)
  await expect(page.locator('.screens [data-spot] text')).toHaveText(['2 reach it', '2 reach it'])
  await expect(pictures.nth(2)).toHaveAccessibleName('Seat 2 goes to the corner with a drone. Seat 2 has the job. 5 arrows, 5 plans. 2 reach it in time.')
  const again = page.locator('.screens li').last()
  await expect(again.locator('[data-arrow]')).toHaveCount(5)
  await expect(again).toContainText('Seat 2, clear the alarm box before we go in.')
  await expect(again).toContainText('In our made-up example, we also gave Seat 2 a new path and a drone.')
  await expect(page.locator('.real + .knot')).toHaveCount(1)
  const words = await page.locator('.screens li h3 + p').allTextContents()
  expect(words).toHaveLength(3)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await button(page, 'Play the example').click()
  const example = page.getByRole('dialog', { name: 'Example' })
  await expect(example.locator('.sentence')).toHaveText(words.slice(1))
  await expect(example.locator('.big-words')).toHaveText(['Nobody has the job.', 'Seat 2 has the job.'])
  await expect(example.locator('.big-words + p').last()).toHaveText('5 arrows, 5 plans.')
})

// With motion off, the yellow backing once lay over the third map. Every name and count still passed.
for (const calm of [false, true]) test('nothing covers the pictures, reduced motion ' + calm, async ({ page }) => {
  await open(page, calm)
  const pictures = page.locator('.screens .double-frame > div:last-child :is(img, svg.map)')
  await expect(pictures).toHaveCount(3)
  for (const picture of await pictures.all()) {
    await picture.evaluate(e => e.scrollIntoView({ block: 'center', behavior: 'instant' }))
    await expect.poll(() => picture.evaluate(e => {
      const box = e.getBoundingClientRect()
      return e.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2))
    })).toBe(true)
  }
})

for (const calm of [false, true]) test('big heading lines stay apart, reduced motion ' + calm, async ({ page }, info) => {
  laptop(info.project.name)
  await open(page, calm)
  for (const [width, height] of SIZES) {
    await page.setViewportSize({ width, height })
    const overlaps = await page.evaluate(async calm => {
      await new Promise(requestAnimationFrame)
      const problems = new Set<string>()
      const heads = document.querySelectorAll('main h1, main h2, .screens .big-title')
      if (heads.length < 8) throw Error('Missing story headings')
      for (const head of heads) {
        head.scrollIntoView({ block: 'center', behavior: 'instant' })
        for (let frame = 0; frame < (calm ? 1 : 4); frame++) {
          if (frame) scrollBy({ top: 16, behavior: 'instant' })
          await new Promise(requestAnimationFrame)
          // Measure the stretched words, including wraps inside a single .line.
          // Duck and Split each move as individual letters on a single row.
          const parts = head.querySelectorAll('.big-word, .hang-row, .inline-block')
          if (!parts.length) throw Error('No lines in ' + head.textContent)
          let last: DOMRect | undefined
          for (const part of parts) {
            const box = part.getBoundingClientRect()
            if (!box.height || !box.width) throw Error('No size for ' + head.textContent)
            if (last && box.left < last.right - 1 && box.top < last.bottom - 1)
              problems.add(head.textContent!.trim() + ' overlaps by ' + Math.round(last.bottom - box.top) + 'px')
            last = box
          }
        }
      }
      return [...problems]
    }, calm)
    expect.soft(overlaps, String(width)).toEqual([])
  }
})

test('the coach points at the words and never covers them', async ({ page }, info) => {
  laptop(info.project.name)
  await open(page, true)
  for (const [width, height] of SIZES) {
    await page.setViewportSize({ width, height })
    await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }))
    const lead = page.locator('.open .lead')
    await expect(lead).toHaveText('A coach says one sentence. Five players each draw what they would do. Who took the job?')
    await expect(lead).toBeInViewport({ ratio: 1 })
    const hit = await page.evaluate(() => {
      const boxes = (css: string) => [...document.querySelectorAll(css)].map((e) => e.getBoundingClientRect())
      const words = boxes('.open :is(.glyph, .lead, .button)')
      const body = boxes('.shouter :is([data-part="arm-left"], [data-part="arm-right"], [data-part="head"])')
      if (words.length < 7 || body.length < 3) return -1
      return body.filter((a) => words.some((b) => a.left < b.right - 4 && a.right > b.left + 4 && a.top < b.bottom - 4 && a.bottom > b.top + 4)).length
    })
    expect(hit, `${width}`).toBe(0)
  }
})

test('the small moves run, and one press stops all of them', async ({ page }) => {
  await open(page)
  await expect.poll(() => running(page)).toBeGreaterThan(3)
  await button(page, 'Pause the small moves').click()
  for (const css of ['.open', '.knot-stage', '.wheel', '.three', '.peekers']) {
    await jump(page, css)
    await page.waitForTimeout(300)
    expect(await running(page), css).toBe(0)
  }
  await button(page, 'Play the small moves').click()
  await expect.poll(() => running(page)).toBeGreaterThan(3)
})

test('a drawing that is off the screen stands still', async ({ page }) => {
  await open(page)
  await jump(page, '.goodbye')
  await expect(page.locator('.peekers [data-live]')).toHaveCount(1)
  await expect(page.locator('.shouter [data-live]')).toHaveCount(0)
})

test('with less motion everything is still, and every fact is there', async ({ page }) => {
  await open(page, true)
  for (const fact of ['A coach says one sentence.', 'Drawn alone', 'Nobody has the job.', 'Seat 2 has the job.', 'Five paths can all be right. But who checks the spot?', 'Who is somebody?', 'Safe for who?', 'How soon is soon?', 'The bird?', 'Two made-up rounds.', 'Four made-up sentences.']) await expect(page.getByText(fact).first()).toBeVisible()
  await expect(page.locator('.plain-list li')).toHaveCount(4)
  await expect(button(page, 'Say it better')).toHaveCount(0)
  // Both pictures are there, one with the knot and one without it.
  await expect(page.getByRole('img', { name: /gets into a knot/ })).toBeVisible()
  await expect(page.getByRole('img', { name: /five straight wires/ })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Say who. Say when.' })).toBeVisible()
  await expect(button(page, 'Pause the small moves')).toHaveCount(0)
  for (const css of ['.open', '.hang', '.wheel', '.foot']) {
    await jump(page, css)
    expect(await running(page), css).toBe(0)
  }
  expect(await page.locator('.strand').evaluateAll((all) => all.map((e) => getComputedStyle(e).transform))).toEqual(Array(5).fill('none'))
  // The four steps are one press each, and the words change with no turn in between.
  for (const step of ['2. Draw it', '3. See it split', '4. Fix it', '1. Say it']) {
    await button(page, 'Next').click()
    await expect(page.getByRole('status')).toContainText(step)
  }
})

test('the wheel answers a press at once, a key, and a swipe', async ({ page }) => {
  await open(page)
  await jump(page, '.wheel')
  const status = page.getByRole('status')
  await button(page, 'Next').click()
  await button(page, 'Next').click()
  await expect(status).toContainText('3. See it split', { timeout: 500 })
  await expect(page.locator('.tale .scene[inert]')).toHaveCount(3)
  await page.locator('.wheel').focus()
  await page.keyboard.press('ArrowLeft')
  await expect(status).toContainText('2. Draw it', { timeout: 500 })
  await jump(page, '.wheel')
  const box = (await page.locator('.port').boundingBox())!
  await page.mouse.move(box.x + box.width * 0.7, box.y + 100)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width * 0.3, box.y + 100, { steps: 4 })
  await page.mouse.up()
  await expect(status).toContainText('3. See it split')
})

const knotted = (page: Page) => page.locator('.knot-art').evaluate((art) => {
  const seen = (name: string) => [...art.querySelectorAll<SVGElement>(`[data-part="${name}"]`)].filter((e) => getComputedStyle(e).visibility === 'visible').length
  const wires = [1, 2, 3, 4, 5].map((n) => `wire-${n}`)
  return { wires: wires.map((n) => art.querySelector(`[data-scene^="joke"] [data-part="${n}"] path`)!.getAttribute('d')).join(), dashes: getComputedStyle(art.querySelector('[data-scene^="joke"] [data-part="wire-1"]')!).strokeDasharray, over: seen('wires-over'), count: ['coach', 'player-1', 'player-2', 'player-3', 'player-4', 'player-5', 'duck', 'trunk', 'splitter', ...wires].map(seen) }
})
const ONE_EACH = Array(14).fill(1)
/** Moves to a part of the way through the block that stays in place. */
const along = (page: Page, share: number) => page.locator('.knot').evaluate((e, share) => { const { top, height } = e.getBoundingClientRect(); scrollTo({ top: scrollY + top + (height - innerHeight) * share, behavior: 'instant' }) }, share)

test('the tangle comes straight while the page scrolls, and goes back the same way', async ({ page }) => {
  const faults = watch(page)
  await open(page)
  await along(page, 0.05)
  await expect(page.locator('.knot-art [data-busy]')).toHaveCount(1)
  await expect(page.locator('.knot-art [data-busy]')).toHaveCount(0, { timeout: 6000 })
  const before = await knotted(page)
  expect(before).toEqual({ wires: before.wires, dashes: 'none', over: 1, count: ONE_EACH })
  const seen = new Set([before.wires])
  for (const share of [0.3, 0.4, 0.5, 0.6, 0.7]) {
    await along(page, share)
    await expect.poll(async () => seen.has((await knotted(page)).wires)).toBe(false)
    const now = await knotted(page)
    seen.add(now.wires)
    // At every moment there is one of each person, one duck and one of each wire.
    expect(now, `${share}`).toEqual({ wires: now.wires, dashes: 'none', over: 0, count: ONE_EACH })
  }
  await along(page, 0.95)
  await expect(page.getByRole('heading', { name: 'Say who. Say when.' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'One word. Five plans.' })).toHaveCount(0)
  await expect(page.locator('.knot-art')).toHaveAccessibleName(/five straight wires/)
  expect((await knotted(page)).count).toEqual(ONE_EACH)
  await along(page, 0.05)
  await expect.poll(() => knotted(page)).toEqual(before)
  expect(faults).toEqual([])
})

test('one press does the same, both ways, and a scroll takes over', async ({ page }, info) => {
  await open(page)
  await along(page, 0.05)
  await button(page, 'Say it better').focus()
  await page.keyboard.press('Enter')
  await expect(button(page, 'Tangle it again')).toBeFocused()
  await expect(page.locator('.knot-art')).toHaveAccessibleName(/five straight wires/)
  await page.waitForTimeout(1200)
  await button(page, 'Tangle it again').click()
  await expect(button(page, 'Say it better')).toBeVisible()
  await page.waitForTimeout(1200)
  if (info.project.name !== 'laptop') return // Only a mouse has a wheel.
  await button(page, 'Say it better').click()
  await page.waitForTimeout(200)
  await page.mouse.wheel(0, -120)
  await page.waitForTimeout(500)
  const rest = await page.evaluate(() => scrollY)
  await page.waitForTimeout(700)
  expect(await page.evaluate(() => scrollY)).toBe(rest)
})

test('with a keyboard every stop is on the screen, marked, and in front', async ({ page }, info) => {
  laptop(info.project.name)
  await open(page)
  const want = await page.locator('.tale :is(a[href], button, [tabindex="0"])').evaluateAll((all) => all.filter((e) => e.checkVisibility()).length)
  const seen: string[] = []
  for (let i = 0; i < want; i++) {
    await page.keyboard.press(TAB)
    await page.waitForTimeout(60)
    const at = await page.evaluate(() => {
      const e = document.activeElement!
      const r = e.getBoundingClientRect()
      const top = document.elementFromPoint(r.left + r.width / 2, Math.min(innerHeight - 1, Math.max(0, r.top + r.height / 2)))
      const style = getComputedStyle(e)
      return { name: e.getAttribute('aria-label') ?? e.textContent!, on: r.bottom > 0 && r.top < innerHeight, front: e.contains(top), ring: style.outlineStyle !== 'none' || style.boxShadow !== 'none' }
    })
    expect(at).toEqual({ name: at.name, on: true, front: true, ring: true })
    seen.push(at.name)
  }
  expect(new Set(seen).size).toBeGreaterThan(9)
})

test('words stand out from their ground', async ({ page }) => {
  await open(page, true)
  const poor = await page.evaluate(() => {
    const rgb = (color: string) => (color.match(/[\d.]+/g) ?? []).map(Number)
    const light = (color: string) => {
      const [r, g, b] = rgb(color).map((v) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4 })
      return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!
    }
    const ground = (e: Element | null): string => {
      if (!e) return 'rgb(255, 255, 255)'
      const color = getComputedStyle(e).backgroundColor
      return rgb(color)[3] === 0 ? ground(e.parentElement) : color
    }
    const words = [...document.querySelectorAll('.tale *')].filter((e) => e.checkVisibility() && [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim()))
    if (words.length < 40) return ['only looked at ' + words.length]
    return words.map((e) => {
      const [a, b] = [light(getComputedStyle(e).color), light(ground(e))]
      return { text: e.textContent!.slice(0, 20), ratio: (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05), need: parseFloat(getComputedStyle(e).fontSize) >= 24 ? 3 : 4.5 }
    }).filter((w) => !(w.ratio >= w.need)).map((w) => `${w.text} ${w.ratio}`)
  })
  expect(poor).toEqual([])
})

for (const delay of [0, 700])
test('nothing jumps while it loads or scrolls, and no id is there twice, font delay ' + delay, async ({ page }) => {
  if (delay) await page.route('**/*.woff2', async route => { await new Promise(resolve => setTimeout(resolve, delay)); await route.continue() })
  await page.addInitScript(() => {
    const seen = { shift: 0, what: [] as string[] }
    Object.assign(window, { seen })
    new PerformanceObserver((list) => {
      for (const e of list.getEntries() as (PerformanceEntry & { value: number; hadRecentInput: boolean; sources: { node?: Node; previousRect: DOMRect; currentRect: DOMRect }[] })[]) if (!e.hadRecentInput) {
        seen.shift += e.value
        const box = (r: DOMRect) => [r.x, r.y, r.width, r.height].map(Math.round).join(' ')
        for (const s of e.sources) seen.what.push(`${e.value.toFixed(4)} at ${Math.round(e.startTime)} ms, scrolled ${Math.round(scrollY)}: ${s.node instanceof Element ? s.node.outerHTML.slice(0, 90) : s.node?.textContent?.slice(0, 40)} from ${box(s.previousRect)} to ${box(s.currentRect)}`)
      }
    }).observe({ type: 'layout-shift', buffered: true })
  })
  await open(page)
  const steps = await page.evaluate(() => Math.ceil(document.documentElement.scrollHeight / (innerHeight / 2)))
  for (let i = 0; i <= steps; i++) {
    await page.evaluate((i) => scrollTo({ top: (i * innerHeight) / 2, behavior: 'instant' }), i)
    await page.waitForTimeout(60)
  }
  const { shift, what } = await page.evaluate(() => (window as unknown as { seen: { shift: number; what: string[] } }).seen)
  if (what.length) console.log('moved', shift, what.join('\n'))
  expect(shift, what.join('\n')).toBeLessThan(0.01)
  const ids = await page.locator('[id]').evaluateAll((all) => all.map((e) => e.id))
  expect(ids.length).toBeGreaterThan(5)
  expect(ids.filter((id, i) => ids.indexOf(id) !== i)).toEqual([])
})

test('its scripts stay under the limit, and the first page asks for none of its own', async ({ page }, info) => {
  laptop(info.project.name)
  const scripts = async (path: string) => {
    await page.goto(path)
    await page.waitForLoadState('networkidle')
    return page.evaluate(() => performance.getEntriesByType('resource').map((r) => new URL(r.name).pathname).filter((n) => n.endsWith('.js')))
  }
  const story = await scripts('/story')
  const weight = story.map((n) => gzipSync(readFileSync(new URL('../dist' + n, import.meta.url))).length).reduce((a, b) => a + b, 0)
  console.log('story page scripts, compressed bytes', weight, 'in', story.length)
  expect(story.filter((n) => /\/Story-/.test(n)).length).toBeGreaterThan(0)
  expect(weight).toBeLessThan(250_000)
  const first = await scripts('/')
  expect(first.length).toBeGreaterThan(1)
  expect(first.filter((n) => /\/Story-/.test(n))).toEqual([])
})

test('Back finds the old place on a page that loads its counts first', async ({ page }) => {
  await page.route('**/*.json', async (route) => { await new Promise((go) => setTimeout(go, 600)); await route.continue() })
  await page.goto('/habits')
  await page.getByRole('button', { name: 'Show as a table' }).first().scrollIntoViewIfNeeded()
  await page.evaluate(() => scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }))
  await page.waitForTimeout(100)
  const old = await page.evaluate(() => scrollY)
  expect(old).toBeGreaterThan(300)
  await page.evaluate(() => (document.querySelector('a[href="/how"]') as HTMLElement).click())
  await expect(page.locator('h1')).toHaveAccessibleName('How it works')
  await page.goBack()
  await expect(page.getByRole('button', { name: 'Show as a table' }).first()).toBeAttached()
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(old)
})

test('a new view of the same page keeps the place', async ({ page }) => {
  await page.goto('/habits')
  const table = page.getByRole('button', { name: 'Show as a table' }).first()
  await table.scrollIntoViewIfNeeded()
  await page.evaluate(() => scrollBy({ top: 200, behavior: 'instant' }))
  const before = await page.evaluate(() => scrollY)
  expect(before).toBeGreaterThan(100)
  await table.evaluate((e) => (e as HTMLElement).click())
  await expect(page.getByRole('button', { name: 'Show as boxes' }).first()).toBeAttached()
  await page.waitForTimeout(100)
  expect(await page.evaluate(() => scrollY)).toBeGreaterThan(before - 60)
})

test('leaving while the page still scrolls by itself lets the next page stand still', async ({ page }, info) => {
  laptop(info.project.name)
  await page.goto('/how')
  await page.getByRole('link', { name: 'The story' }).first().click()
  await jump(page, '.knot')
  await page.getByRole('button', { name: /Say it better|Tangle it again/ }).click()
  await page.waitForTimeout(150)
  await page.goBack()
  await expect(page.locator('.tale')).toHaveCount(0)
  await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }))
  await page.waitForTimeout(1200)
  expect(await page.evaluate(() => scrollY)).toBe(0)
})

test('a mouse wheel ends where it should, and a key takes over', async ({ page }, info) => {
  laptop(info.project.name)
  await open(page)
  await page.mouse.move(600, 400)
  for (let i = 0; i < 3; i++) await page.mouse.wheel(0, 120)
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(360)
  await page.keyboard.press('Home')
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(0)
})

test('the saved screenshots still match the original walkthrough', async ({ browser, baseURL }, info) => {
  test.skip(!!process.env.E2E_ENGINE && process.env.E2E_ENGINE !== 'chromium', 'The pictures were taken with Chromium, and every browser draws letters a little differently.')
  laptop(info.project.name)
  test.setTimeout(90_000)
  const { shots } = JSON.parse(readFileSync(new URL('../src/story/shots/shots.json', import.meta.url), 'utf8')) as Shots
  const page = await browser.newPage({ ...settings, baseURL: baseURL! })
  const now: { name: string; says: string; print: string }[] = []
  await walk(page, async (name, part, says) => { now.push({ name, says, print: await print(part) }) })
  expect(now, 'The site looks different now. Run: pnpm build && pnpm shots').toEqual(shots.map(({ name, says, print }) => ({ name, says, print })))
  const result = await browser.newPage({ ...wide, baseURL: baseURL! })
  const file = JSON.parse(readFileSync(new URL('../../docs/pictures/both-rounds.json', import.meta.url), 'utf8')) as { print: string }
  expect(await print(await both(result)), 'The first picture in README.md is old. Run: pnpm build && pnpm shots').toBe(file.print)
  await result.close()
  await page.close()
})

const landscape = { width: 844, height: 390 }
const zoom = { width: 341, height: 192 }

for (const idle of ['late', 'missing']) test('review: one pose with idle callback ' + idle, async ({ page }, info) => {
  test.skip(info.project.name !== 'phone')
  await page.addInitScript((idle) => {
    if (idle === 'missing') Reflect.deleteProperty(window, 'requestIdleCallback')
    else window.requestIdleCallback = (fn) => window.setTimeout(() => fn({ timeRemaining: () => 5, didTimeout: false }), 1100)
  }, idle)
  await open(page)
  await along(page, .05)
  expect.soft((await knotted(page)).count).toEqual(ONE_EACH)
  await page.waitForTimeout(1600)
  expect((await knotted(page)).count).toEqual(ONE_EACH)
})

test('review: no hidden loops', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone')
  await open(page)
  for (const t of [.05, .95]) {
    await along(page, t)
    await page.waitForTimeout(1800)
    const hidden = await page.locator('.knot-art').evaluate(e => e.getAnimations({ subtree: true }).filter(a =>
      a.playState === 'running' && getComputedStyle((a.effect as KeyframeEffect).target!).visibility === 'hidden').length)
    expect.soft(hidden).toBe(0)
  }
})

test('review: wire work on a slow phone', async ({ browser, baseURL }, info) => {
  test.skip(!!process.env.E2E_ENGINE && process.env.E2E_ENGINE !== 'chromium', 'Only Chromium can slow the computer down.')
  test.skip(info.project.name !== 'phone')
  for (let load = 0; load < 2; load++) {
    const page = await browser.newPage({ baseURL: baseURL!, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
    const session = await page.context().newCDPSession(page)
    await session.send('Emulation.setCPUThrottlingRate', { rate: 6 })
    await page.addInitScript(() => {
      const tasks: PerformanceEntry[] = []
      const samples: number[] = []
      Object.assign(window, { tasks, samples })
      new PerformanceObserver(list => tasks.push(...list.getEntries())).observe({ type: 'longtask' })
      const point = SVGPathElement.prototype.getPointAtLength
      SVGPathElement.prototype.getPointAtLength = function (at) {
        if (this.closest('.knot-art')) samples.push(performance.now())
        return point.call(this, at)
      }
    })
    await open(page)
    await page.waitForTimeout(1500)
    await along(page, .6)
    await expect(page.locator('.knot-stage')).toHaveAttribute('data-better', 'true')
    await page.waitForTimeout(300)
    const work = await page.evaluate(() => {
      const { samples, tasks } = window as unknown as { samples: number[]; tasks: PerformanceEntry[] }
      return tasks.filter(t => samples.some(s => s >= t.startTime && s <= t.startTime + t.duration)).map(t => t.duration)
    })
    const setup = await page.evaluate(() => performance.getEntriesByName('story-wire-setup').map(e => e.duration))
    expect(setup).toHaveLength(1)
    console.log('Wire setup in ms', setup[0])
    expect.soft(Math.max(...setup, ...work)).toBeLessThanOrEqual(50)
    await page.close()
  }
})

test('review: pinch over every scene', async ({ page }, info) => {
  test.skip(!!process.env.E2E_ENGINE && process.env.E2E_ENGINE !== 'chromium', 'Only Chromium lets a test use two fingers.')
  test.skip(info.project.name !== 'phone')
  const session = await page.context().newCDPSession(page)
  for (const selector of ['.open', '.knot-art', '.port']) {
    await open(page)
    await jump(page, selector)
    await page.waitForTimeout(250)
    for (let x = 25; x <= 155; x += 5) {
      await session.send('Input.dispatchTouchEvent', { type: x === 25 ? 'touchStart' : 'touchMove',
        touchPoints: [195 - x, 195 + x].map((x, id) => ({ x, y: 422, id })) })
    }
    await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await expect.poll(() => page.evaluate(() => visualViewport!.scale), { message: selector, timeout: 1500 }).toBeGreaterThan(1)
    await expect(page.locator('.wheel-nav [role=status]')).toContainText('1. Say it')
    await page.goto('about:blank')
  }
})

test.describe('review: short screens', () => {
  test.beforeEach(async ({ page }, info) => {
    laptop(info.project.name)
    await page.setViewportSize(zoom)
  })

  test('all four questions fit with their sentences', async ({ page }) => {
    await open(page)
    const seen = await page.locator('.cards').evaluate(async box => {
      const start = scrollY + box.getBoundingClientRect().top
      const read = new Set<number>()
      for (let y = start - innerHeight; y <= start + box.clientHeight; y += 12) {
        scrollTo({ top: y, behavior: 'instant' })
        await new Promise(requestAnimationFrame)
        box.querySelectorAll('li').forEach((li, i) => {
          if (['q', 'b'].every(tag => {
            const e = li.querySelector(tag)!
            const r = e.getBoundingClientRect()
            return r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth &&
              e.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2))
          })) read.add(i)
        })
      }
      return [...read]
    })
    expect(seen).toEqual([0, 1, 2, 3])
  })

  test('Next tabs to a visible link', async ({ page }) => {
    await open(page)
    await button(page, 'Next').focus()
    await page.keyboard.press(TAB)
    const skip = page.getByText('Skip cards')
    await expect(skip).toBeFocused()
    await expect(skip).toBeInViewport({ ratio: 1, timeout: 1500 })
  })

  test('menu scrolls by key and wheel', async ({ page }) => {
    await open(page)
    await button(page, 'Menu').press('Enter')
    const menu = page.getByRole('dialog')
    for (const link of await menu.getByRole('link').all()) {
      await page.keyboard.press(TAB)
      await expect(link).toBeFocused()
      await expect(link).toBeInViewport({ ratio: 1, timeout: 1200 })
      await link.click({ trial: true })
    }
    await page.mouse.move(120, 90)
    await page.mouse.wheel(0, -500)
    await expect(menu.getByRole('button')).toBeInViewport({ ratio: 1 })
  })

  test('the opening action fits', async ({ page }) => {
    for (const size of [landscape, { width: 1023, height: 600 }, { width: 683, height: 384 }]) {
      await page.setViewportSize(size)
      await open(page)
      await expect.soft(page.locator('.open a')).toBeInViewport({ ratio: 1, timeout: 600 })
    }
  })

  for (const name of ['Habit map', 'Together', 'How it works']) test(name + ' starts at the top and Back restores', async ({ page }) => {
    await page.setViewportSize(landscape)
    await open(page)
    await along(page, .45)
    const old = await page.evaluate(() => scrollY)
    const link = page.getByRole('navigation').getByText(name)
    await link.click({ trial: true })
    expect(await page.evaluate(() => scrollY)).toBe(old)
    await link.click()
    await expect(page.locator('.tale')).toHaveCount(0)
    await expect(page.locator('h1').first()).toBeInViewport({ timeout: 2000 })
    expect(await page.evaluate(() => scrollY)).toBe(0)
    await page.goBack()
    await expect.poll(() => page.evaluate(() => scrollY)).toBe(old)
  })

  test('pictures recover online', async ({ page, context }) => {
    await page.setViewportSize(landscape)
    // A quick computer fetches a picture before the line goes down, so none may come until the line is back.
    await page.route('**/*.webp', (route) => route.abort())
    await open(page)
    const pictures = page.locator('.screens img')
    await context.setOffline(true)
    await jump(page, '.screens')
    await expect.poll(() => pictures.evaluateAll(all => all.filter(e => (e as HTMLImageElement).complete && !(e as HTMLImageElement).naturalWidth).length)).toBe(1)
    await expect(page.locator('.crop-description')).toHaveCount(1)
    await expect(page.locator('.screens svg.map [data-arrow]')).toHaveCount(10)
    await page.unroute('**/*.webp')
    await context.setOffline(false)
    // A browser may wait until a picture is near the screen, so go and look at each.
    for (const picture of await pictures.all()) {
      await picture.scrollIntoViewIfNeeded()
      await expect.poll(() => picture.evaluate(e => (e as HTMLImageElement).naturalWidth)).toBeGreaterThan(0)
    }
    await pictures.evaluateAll(all => Promise.all(all.map(e => (e as HTMLImageElement).decode())))
  })

  test('picture names match the crops', async ({ page }) => {
    await open(page)
    const images = page.locator('.screens').getByRole('img')
    for (const [i, words] of [/You.*arrow/i, /5 arrows, 5 plans\. Seats 1 and 2 reach the spot in time\./, /Seat 2 has the job\./].entries())
      await expect.soft(images.nth(i)).toHaveAccessibleName(words, { timeout: 500 })
  })
})

test('the words on the disc stay clear of its edge in every scene', async ({ page }, info) => {
  test.skip(info.project.name !== 'laptop', 'Sets its own sizes')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  for (const width of [320, 390, 768, 1024, 1366, 1920]) {
    await page.setViewportSize({ width, height: 768 })
    await page.goto('/story')
    const say = page.locator('.wheel [role=status]')
    for (let scene = 1; scene <= 4; scene++) {
      await expect(say).toHaveText(new RegExp(`^${scene}\\. `))
      const room = await say.evaluate(node => {
        const disc = document.querySelector('.disc')!.getBoundingClientRect()
        const r = disc.width / 2, x = disc.left + r, y = disc.top + r
        const words = document.createRange()
        words.selectNodeContents(node)
        // The dark edge is 1% of the disc. Letters start a little below the top of their line.
        return r * 0.98 - Math.max(...[...words.getClientRects()].flatMap(b =>
          [b.left, b.right].map(at => Math.hypot(at - x, b.top + b.height * 0.2 - y))))
      })
      expect.soft(room, `${width} wide, scene ${scene}`).toBeGreaterThan(0)
      await page.locator('.wheel').getByRole('button', { name: 'Next' }).click()
    }
  }
})
