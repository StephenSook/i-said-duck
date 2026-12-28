import { expect, test, type Page } from '@playwright/test'
import { madeUp } from '../src/content.ts'
import { files } from '../src/habits/testing.ts'
import { MAX_OPENING_ROUNDS } from '../src/local/peek-opening.ts'
import { seasonOf } from '../src/source/season.ts'
import { dates, share } from '../src/ui/words.ts'

const habit = madeUp.habits[0]!
const { early } = habit
const ring = `Alarm box, ${early.hits} of ${early.rounds}`

// Test data only. The practice scenes are not linked to the dated boxes in the shipped sample.
async function withPictures(page: Page) {
  const { pond, ...rest } = files()
  const rounds = habit.boxes.slice(0, MAX_OPENING_ROUNDS).map(({ date, match, roundNumber, hit }, i) => ({
    date, match, roundNumber, device: hit ? { x: 40, y: 19 } : { x: 37, y: 8 },
    players: madeUp.scenes[i % 2]!.scene.players.filter(p => p.ours).map(({ x, y }) => ({ x, y })),
  }))
  const season = seasonOf({
    ...rest, world: pond.world, scenes: madeUp.scenes, places: { madeUp: true, places: madeUp.places },
    habits: { madeUp: true, habits: pond.habits, opening: { habitId: habit.id, rounds } },
  })
  await page.addInitScript(data => { window.duckSeason = { address: '/solo/pictures/', season: data } }, season)
  return rounds
}

async function expectOneCount(page: Page) {
  const tree = await page.locator('main').ariaSnapshot()
  expect(tree).toContain(`${share(early)}, ${dates(early)}`)
  expect(tree).not.toContain('patches')
  expect(tree.split(share(early))).toHaveLength(2)
}

test('each picture shows the given positions in order, even when the device moved', async ({ page }) => {
  const rounds = await withPictures(page)
  await page.clock.install({ time: 0 })
  await page.clock.pauseAt(10000)
  await page.goto('/')
  const opening = page.locator('[data-opening]')
  await expect(opening.locator('.map-tag')).toHaveText(`First ${rounds.length} made-up rounds`)
  const before = await opening.ariaSnapshot()
  expect(before).toBe('- img "The spot is near the corner."')
  for (const { device, players } of rounds) {
    await expectOneCount(page)
    expect(await opening.ariaSnapshot()).toEqual(before)
    await expect(opening.locator('[data-device]')).toHaveAttribute('transform', `translate(${device.x} ${device.y})`)
    const dots = await opening.locator('[data-dot]').evaluateAll(nodes => nodes.map(node => {
      const center = node.querySelector('circle')
      const rect = node.querySelector('rect')!
      return center ? [center.cx.baseVal.value, center.cy.baseVal.value] :
        [rect.x.baseVal.value + rect.width.baseVal.value / 2, rect.y.baseVal.value + rect.height.baseVal.value / 2].map(Math.round)
    }))
    expect(dots).toEqual(players.map(p => [p.x, p.y]))
    await expect(opening.locator('[data-spot]')).toHaveCount(0)
    await page.clock.runFor(400)
  }
  await expect(opening.locator('[data-spot] text')).toHaveText(ring)
  expect(await opening.ariaSnapshot()).toEqual(before)
  await expectOneCount(page)
  expect(before).not.toContain('First')
})

test('the map and button stay put and a return visit starts still', async ({ page }) => {
  await withPictures(page)
  await page.goto('/')
  const opening = page.locator('[data-opening]')
  const map = opening.getByRole('img')
  const button = page.getByRole('button', { name: 'Draw what you would do' })
  await expect(opening).toHaveAttribute('data-opening', 'moving')
  await page.evaluate(() => document.fonts.ready)
  const layout = () => Promise.all([map.boundingBox(), opening.locator('svg.map').boundingBox(), button.boundingBox()])
  const before = await layout()
  await expect(opening).toHaveAttribute('data-opening', 'still', { timeout: 3900 })
  expect(await layout()).toEqual(before)
  await expect(opening.locator('[data-spot] text')).toHaveText(ring)
  await page.reload()
  await expect(map).toBeVisible()
  expect(await opening.getAttribute('data-opening')).toBe('still')
  await expectOneCount(page)
})

for (const event of ['key', 'scroll', 'press']) test(`one ${event} skips the pictures`, async ({ page }) => {
  await withPictures(page)
  if (event === 'scroll') await page.setViewportSize({ width: 320, height: 480 })
  await page.goto('/')
  const opening = page.locator('[data-opening]')
  await expect(opening).toHaveAttribute('data-opening', 'moving')
  if (event === 'press') {
    await page.getByRole('button', { name: 'Draw what you would do' }).click()
    return expect(page.getByRole('heading', { name: 'Seat 1 of 5' })).toBeVisible()
  }
  if (event === 'key') await page.keyboard.press('Tab')
  else await page.evaluate(() => window.scrollBy(0, 100))
  await expect(opening).toHaveAttribute('data-opening', 'still', { timeout: 500 })
  await expect(opening.locator('[data-spot] text')).toHaveText(ring)
  await expectOneCount(page)
})

test('reduced motion starts on the full dated result at every width', async ({ page }) => {
  const last = (await withPictures(page)).at(-1)!.device
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  const opening = page.locator('[data-opening]')
  await expect(opening).toBeVisible()
  expect(await opening.getAttribute('data-opening')).toBe('still')
  await expect(opening.locator('[data-device]')).toHaveAttribute('transform', `translate(${last.x} ${last.y})`)
  for (const width of [320, 390, 768, 1366]) {
    await page.setViewportSize({ width, height: 844 })
    await expect(opening.locator('[data-spot] text')).toHaveText(ring)
    await expect(page.locator('.note')).toContainText(`${share(early)}, ${dates(early)}`)
    await expectOneCount(page)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
  }
})
