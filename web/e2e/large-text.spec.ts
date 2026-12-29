// Places that broke when the text was twice as big, and one table that broke at normal size. Everything read here is made up.
import { expect, test, type Page } from '@playwright/test'
import { shipped } from '../src/habits/testing.ts'
import { bothTeams } from '../src/habits/fake.ts'
import { answerAllFive, draw, fits, lock, pick, press, whole } from './help.ts'

test.use({ reducedMotion: 'reduce' })

const double = (page: Page) => page.addStyleTag({ content: 'html { font-size: 200% }' })

/** Words that start on one line and end on another. A line may end after a hyphen. */
const split = (page: Page, inside: string) => page.locator(inside).evaluateAll(async (roots) => {
  // A new size reaches the letters one frame later, and Safari's engine is slower to say so.
  for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame)
  const found = new Set<string>()
  for (const root of roots) {
    const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
    for (let node = walk.nextNode(); node; node = walk.nextNode()) {
      const e = node.parentElement!
      if (e.closest('.sr-only, svg, select') || !e.getClientRects().length) continue
      for (const word of node.textContent!.matchAll(/[^\s-]+/g)) {
        const range = document.createRange()
        range.setStart(node, word.index)
        range.setEnd(node, word.index + word[0].length)
        if (new Set([...range.getClientRects()].map((box) => Math.round(box.top))).size > 1) found.add(word[0])
      }
    }
  }
  return [...found]
})

test('the example code in the join form is whole at 320 wide with big text', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 })
  await page.goto('/play')
  const field = page.getByLabel('Type the code')
  await expect(field).toHaveAttribute('placeholder', 'ab2cd-x7qk')
  await double(page)
  const room = await field.evaluate(async (e: HTMLInputElement) => {
    await document.fonts.ready
    const s = getComputedStyle(e)
    const ruler = document.createElement('canvas').getContext('2d')!
    ruler.font = s.fontWeight + ' ' + s.fontSize + ' ' + s.fontFamily
    // Not clientWidth: on a text box Chromium has already taken the padding off it.
    const around = [s.borderLeftWidth, s.paddingLeft, s.paddingRight, s.borderRightWidth].reduce((all, side) => all + parseFloat(side), 0)
    return e.getBoundingClientRect().width - around - ruler.measureText(e.placeholder).width
  })
  expect(room, 'pixels left beside the example').toBeGreaterThanOrEqual(0)
  await whole(page)
})

/** Words drawn on two lines with no hyphen or space, also a word made of several pieces of text, such as a sentence and its quote mark. */
const broken = (page: Page) => page.evaluate(async () => {
  await document.fonts.ready
  const found = new Set<string>()
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT)
  // A table's column names are clipped away on a narrow page. Nobody sees them.
  const clipped = (e: Element | null): boolean => !!e && (getComputedStyle(e).clipPath === 'inset(50%)' || clipped(e.parentElement))
  for (let e: Element | null = document.body; e; e = walk.nextNode() as Element | null) {
    if (e.closest('.sr-only, svg, select, script, style') || !e.getClientRects().length || clipped(e)) continue
    const runs: Text[][] = [[]]
    for (const node of e.childNodes) {
      if (node.nodeType === Node.TEXT_NODE) runs.at(-1)!.push(node as Text)
      else if (node.nodeType === Node.ELEMENT_NODE) runs.push([])
    }
    for (const run of runs) {
      const text = run.map((node) => node.data).join('')
      const at = (index: number): [Text, number] => {
        for (const node of run) {
          if (index <= node.length) return [node, index]
          index -= node.length
        }
        throw Error('past the end')
      }
      for (const word of text.matchAll(/[^\s-]+/g)) {
        const range = document.createRange()
        range.setStart(...at(word.index))
        range.setEnd(...at(word.index + word[0].length))
        const boxes = [...range.getClientRects()].filter((box) => box.width >= 1)
        // Half a line, because the pieces of one line on a tilted card do not start at the same height.
        if (boxes.some((box) => box.top - boxes[0]!.top > boxes[0]!.height / 2)) found.add(word[0])
      }
    }
  }
  return [...found]
})

const PHONES = [320, 360, 390]

/** Every width with normal and with doubled text, on the page as it stands. */
async function everySize(page: Page, name: string) {
  const big = await double(page)
  for (const size of ['big', 'normal']) {
    if (size === 'normal') await big.evaluate((style) => (style as Element).remove())
    for (const width of PHONES) {
      await page.setViewportSize({ width, height: 740 })
      // Letters that are sized from the page settle a moment after the window changed.
      await expect.soft.poll(() => broken(page), { message: `${name}, split at ${width}, ${size} text`, timeout: 2000 }).toEqual([])
      await whole(page)
      const small = await page.locator('body *').evaluateAll((all) => all
        .filter((e) => !e.closest('svg, .sr-only') && e.getClientRects().length && [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim()))
        .filter((e) => parseFloat(getComputedStyle(e).fontSize) < 13.9)
        .map((e) => e.textContent!.slice(0, 24)))
      expect.soft(small, `${name}, too small at ${width}, ${size} text`).toEqual([])
    }
  }
}

const open = async (page: Page, url: string) => {
  await page.setViewportSize({ width: 390, height: 740 })
  await page.goto(url)
  await expect(page.locator('main')).toBeVisible()
}

for (const [name, url] of Object.entries({
  'the first page': '/', 'the habit map': '/habits', 'How it works': '/how', 'the story': '/story',
  'Together': '/together', '/us': '/us', '"Us" on the habit map': '/habits?view=us',
})) {
  test(`no word splits on ${name} on a phone`, async ({ page }) => {
    test.slow()
    await open(page, url)
    for (const summary of await page.locator('.how summary').all()) await summary.click()
    await everySize(page, url)
  })
}

test('Sure and Guessing fit with double text after locking', async ({ page }) => {
  await open(page, '/together')
  await press(page, 'Lock the words and send them')
  await press(page, 'Stay here')
  await lock(page).click()
  const group = page.getByRole('group', { name: 'Were you sure?' })
  await expect(group.getByRole('button', { name: 'Sure', exact: true })).toBeVisible()
  await group.getByRole('button', { name: 'Guessing' }).click()
  await expect(group.getByRole('button', { name: 'Guessing', pressed: true })).toBeVisible()
  await double(page)
  for (const width of [320, 390, 768, 1366]) {
    await page.setViewportSize({ width, height: 768 })
    expect(await split(page, '[role=group]:has(button[aria-pressed=true])')).toEqual([])
    await fits(page)
  }
})

test('Both keeps the numbered spots and filters readable with large text', async ({ page }) => {
  await page.route('**/assets/habits-*.json', r => r.fulfill({ json: bothTeams() }))
  await open(page, '/habits?view=both&team=Teapots')
  await expect(page.getByRole('list', { name: 'Close spots' })).toBeVisible()
  await press(page, 'More filters')
  await everySize(page, 'Both')
})

test('no word splits on the drawing and result pages on a phone', async ({ page }) => {
  test.slow()
  await open(page, '/')
  await press(page, 'Draw what you would do')
  await expect(page.getByRole('heading', { name: 'Seat 1 of 5' })).toBeVisible()
  await everySize(page, 'drawing')
  await page.setViewportSize({ width: 390, height: 740 })
  await answerAllFive(page, ['The corner', 'The corner', 'stay', 'Back yard', 'Low road'])
  await expect(page.locator('.reveal')).toBeVisible()
  await everySize(page, 'result')
})

test('no word splits in any habit, weapon or "Us" view on a phone', async ({ page }) => {
  test.setTimeout(600_000) // every made-up view, at three widths and two text sizes
  const views = shipped()
  const urls = [
    ...views.habits.flatMap((h) => [`/habits?habit=${h.id}&later=1&table=1`, '/habits?' + new URLSearchParams({ view: 'us', own: h.team, habit: h.id })]),
    ...views.weapons.map((w) => '/habits?' + new URLSearchParams({ team: w.team, map: w.map, side: w.side, ability: w.weapon })),
  ]
  for (const url of urls) {
    await open(page, url)
    await expect(page.locator('.hb-who').first()).toBeVisible()
    await everySize(page, url)
  }
})

test('no word splits in the open filters and "How this was counted" on a phone', async ({ page }) => {
  test.slow()
  await open(page, '/habits')
  await press(page, 'More filters')
  await everySize(page, 'filters')
  await page.setViewportSize({ width: 390, height: 740 })
  await press(page, 'How this was counted')
  await everySize(page, 'sheet')
})

/** Puts a longer made-up word where a shorter one stands. */
const plant = (page: Page, inside: string, short: string, long: string) => page.locator(inside).filter({ hasText: short }).first().evaluate((root, [short, long]) => {
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  for (let node = walk.nextNode() as Text | null; node; node = walk.nextNode() as Text | null) {
    if (node.data.includes(short!)) return void (node.data = node.data.replace(short!, long!))
  }
  throw Error('No word to replace')
}, [short, long])

const NANOSWARM = '/habits?habit=anchors-courtyard-defence-nanoswarm&later=1&table=1'

// Each new word is longer than the one it replaces, and still fits its narrowest line with letters of 14 px.
for (const [name, url, places] of [
  ['habit sentence and filter', NANOSWARM, [['.hb-who', 'nanoswarm', 'nanoswarmlanterns'], ['.hb-value', 'Nanoswarm', 'Nanoswarms']]], // the filter's line is 96 px, and Linux draws letters a little wider than a Mac
  ['weapon table', '/habits?team=Mugs&map=rooftops&side=defence&ability=Operator', [['.hb-table td', 'Billboard', 'Billboardlantern']]], // 128 px
  ['story cards', '/story', [['.throw q', 'Somebody', 'Nanoswarmlanterns'], ['.throw b', 'somebody?', 'nanoswarmlanterns?']]],
] as const) {
  test(`a longer made-up word in the ${name} gets smaller letters, not a split`, async ({ page }) => {
    test.slow()
    await open(page, url)
    for (const [inside, short, long] of places) await plant(page, inside, short, long)
    await everySize(page, 'planted')
  })
}

test('a word longer than the line at the smallest letters splits and never slides the page sideways', async ({ page }) => {
  await open(page, NANOSWARM)
  await page.setViewportSize({ width: 320, height: 740 })
  await double(page)
  await plant(page, '.hb-who', 'nanoswarm', 'nanoswarm'.repeat(8))
  await expect(page.locator('.hb-who')).toHaveCSS('font-size', '14px')
  await expect(page.locator('.hb-who')).toContainText('nanoswarm'.repeat(8))
  await whole(page)
})

const weapon = shipped().weapons[0]!
const habitMap = {
  'a habit': '/habits?habit=kettles-rooftops-defence-alarmbot&later=1&table=1',
  'a weapon': '/habits?' + new URLSearchParams({ team: weapon.team, map: weapon.map, side: weapon.side, ability: weapon.weapon }),
}
const WIDTHS = [320, 360, 390, 768, 1024, 1366, 1536, 1600]

for (const [name, url] of Object.entries(habitMap)) {
  test(`words stay whole in the tables of ${name} on the habit map with big text`, async ({ page }) => {
    await page.goto(url)
    await expect(page.locator('.hb-table')).toBeVisible()
    await double(page)
    await press(page, 'More filters')
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 768 })
      expect.soft(await split(page, '.hb-filters, .hb-table, .hb-note'), 'split at ' + width).toEqual([])
      await whole(page)
    }
  })
}

test('words stay whole on How it works with big text', async ({ page }) => {
  await page.goto('/how')
  await expect(page.locator('.how summary').first()).toBeVisible()
  for (const summary of await page.locator('.how summary').all()) await summary.click()
  await double(page)
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 768 })
    expect.soft(await split(page, 'main'), 'split at ' + width).toEqual([])
    await whole(page)
  }
})

test('"Set when" stays with its slider at 1366 wide with big text', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 })
  await page.goto('/')
  await double(page)
  await press(page, 'Draw what you would do')
  await pick(page, 'The corner')
  const label = page.getByRole('status').filter({ hasText: 'Set when' })
  await expect(label).toBeVisible()
  const slider = page.getByRole('slider')
  const words = (await label.boundingBox())!
  const track = (await slider.boundingBox())!
  expect(track.y - (words.y + words.height), 'the slider comes next, below the words').toBeGreaterThanOrEqual(0)
  expect(track.y - (words.y + words.height), 'the slider comes next, below the words').toBeLessThan(150)
  expect(Math.min(words.x + words.width, track.x + track.width) - Math.max(words.x, track.x), 'in the same column').toBeGreaterThan(0)
  await whole(page)
})

const { habits, weapons } = shipped()
const habitViews = habits.map((h) => `/habits?habit=${h.id}&later=1`)
const weaponViews = weapons.map((w) => '/habits?' + new URLSearchParams({ team: w.team, map: w.map, side: w.side, ability: w.weapon }))

for (const [name, urls] of Object.entries({ habit: habitViews, weapon: weaponViews })) {
  test(`words stay whole in the big sentence about a ${name} at 1024 wide with big text`, async ({ page }) => {
    await page.setViewportSize({ width: 1024, height: 768 })
    for (const url of urls) {
      await page.goto(url)
      await expect(page.locator('.hb-who')).toBeVisible()
      await double(page)
      expect.soft(await split(page, '.hb-who'), url).toEqual([])
      await whole(page)
    }
  })
}

test('words stay whole on the "Us" view of the habit map at 1024 wide with big text', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 })
  for (const h of habits) {
    const url = '/habits?' + new URLSearchParams({ view: 'us', own: h.team, habit: h.id })
    await page.goto(url)
    await expect(page.locator('.hb-own .hb-who')).toBeVisible()
    await double(page)
    expect.soft(await split(page, 'main'), url).toEqual([])
    await whole(page)
  }
})

test('words stay whole in "How this was counted" from 640 wide up with big text', async ({ page }) => {
  await page.goto('/habits')
  await double(page)
  await press(page, 'How this was counted')
  for (const width of [640, 768, 1024, 1366, 1600, 1920]) {
    await page.setViewportSize({ width, height: 768 })
    expect.soft(await split(page, '.hb-sheet'), 'split at ' + width).toEqual([])
    await whole(page)
  }
  await press(page, 'Close')
  await expect(page.getByRole('dialog')).toBeHidden()
})

test('a habit\'s table keeps names whole from 736 to 1280 wide at normal size', async ({ page }) => {
  test.slow() // every word of eight long tables, at nine widths
  for (const url of habitViews) {
    await page.goto(url + '&table=1')
    const table = page.locator('.hb-table')
    await expect(table).toBeVisible()
    for (const width of [736, 768, 900, 992, 1023, 1024, 1100, 1200, 1280]) {
      await page.setViewportSize({ width, height: 768 })
      expect.soft(await split(page, '.hb-table'), url + ' split at ' + width).toEqual([])
      expect.soft(await table.evaluate((e) => e.scrollWidth - e.clientWidth), url + ' slides sideways at ' + width).toBeLessThanOrEqual(0)
      await whole(page)
    }
  }
})

test('the whole drawing map fits in a 1366 by 768 window with big text', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 })
  await page.goto('/')
  await double(page)
  await press(page, 'Draw what you would do')
  const map = page.locator('svg.map.drawing')
  await expect(map).toBeVisible()
  // Safari's engine scrolls to a drawing by its inside, so scroll to the box around it.
  await map.evaluate((e) => e.parentElement!.scrollIntoView({ block: 'center' }))
  await expect(map, 'all of the map is in the window').toBeInViewport({ ratio: 1 })
  const box = (await map.boundingBox())!
  const shape = await map.evaluate((e) => (e as unknown as SVGSVGElement).viewBox.baseVal.width / (e as unknown as SVGSVGElement).viewBox.baseVal.height)
  expect(box.width / box.height, 'the same shape as the map').toBeCloseTo(shape, 1)
  await expect(lock(page)).toBeDisabled()
  await draw(page, 0, -8)
  await expect(lock(page), 'a drag from the dot still draws').toBeEnabled()
  await whole(page)
})
