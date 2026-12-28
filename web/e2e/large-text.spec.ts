// Three places that broke when the text was twice as big. Everything read here is made up.
import { expect, test, type Page } from '@playwright/test'
import { shipped } from '../src/habits/testing.ts'
import { pick, press, whole } from './help.ts'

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
