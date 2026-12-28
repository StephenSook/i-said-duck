// Places that broke when the text was twice as big, and one table that broke at normal size. Everything read here is made up.
import { expect, test, type Page } from '@playwright/test'
import { shipped } from '../src/habits/testing.ts'
import { draw, lock, pick, press, whole } from './help.ts'

test.use({ reducedMotion: 'reduce' })

const double = (page: Page) => page.addStyleTag({ content: 'html { font-size: 200% }' })

/** Words that start on one line and end on another. A line may end after a hyphen. */
const split = (page: Page, inside: string) => page.locator(inside).evaluateAll((roots) => {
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
  await map.evaluate((e) => e.scrollIntoView({ block: 'center' }))
  await expect(map, 'all of the map is in the window').toBeInViewport({ ratio: 1 })
  const box = (await map.boundingBox())!
  const shape = await map.evaluate((e) => (e as unknown as SVGSVGElement).viewBox.baseVal.width / (e as unknown as SVGSVGElement).viewBox.baseVal.height)
  expect(box.width / box.height, 'the same shape as the map').toBeCloseTo(shape, 1)
  await expect(lock(page)).toBeDisabled()
  await draw(page, 0, -8)
  await expect(lock(page), 'a drag from the dot still draws').toBeEnabled()
  await whole(page)
})
