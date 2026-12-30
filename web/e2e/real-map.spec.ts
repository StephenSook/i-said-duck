import { expect, test } from '@playwright/test'
import habits from '../../content/made-up/habits.json' with { type: 'json' }
import scenes from '../../content/made-up/scenes.json' with { type: 'json' }
import { orchard, p, scene } from '../src/map/orchard.fixture.ts'
import { hitsWall } from '../src/map/route.ts'
import { enter, fits, lock } from './help.ts'

test.use({ reducedMotion: 'reduce' })

for (const width of [320, 390, 768, 1366]) test(`draw around a partition at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: width === 1366 ? 768 : 844 })
  const habit = { ...habits.habits[0]!, map: orchard.name, ability: 'TrapWire' }
  const round = { ...scenes[0]!, habitId: habit.id, scene }
  // Enter where the season loader hands its snapshot to the app.
  const content = { madeUp: true, world: orchard, habits: [habit], scenes: [round], places: { [scene.id]: [] }, recorded: [] }
  await page.addInitScript(data => {
    Object.assign(window, { duckSeason: { address: '/solo/orchard/', season: { content: data, examples: [data], data: { madeUp: true, habits: [] } } } })
  }, content)
  await page.goto('/')
  await expect(page.locator('.sentence')).toContainText('Somebody clear the trapwire before we go in.')
  const filters = page.getByRole('group', { name: 'Round filters' })
  if (width < 640) await enter(filters.getByRole('button', { name: 'Change the round' }))
  await expect(filters.getByRole('combobox')).toHaveCount(4)
  for (const pick of await filters.getByRole('combobox').all()) await expect(pick.locator('option')).toHaveCount(1)
  await expect(filters).toContainText('Orchard')
  await fits(page)
  // The page takes two quick presses for one. A person needs longer than this to get to the next button.
  await page.waitForTimeout(600)
  await page.getByRole('button', { name: 'Draw what you would do' }).press('Enter')
  const map = page.locator('svg.drawing')
  await expect(map).toHaveAccessibleName(/^Map of Orchard\./)
  await expect(map).toHaveCSS('background-color', 'rgb(216, 207, 174)')
  await fits(page)
  await map.scrollIntoViewIfNeeded()
  const pen = await map.evaluate((el, points) => {
    const matrix = (el as unknown as SVGSVGElement).getScreenCTM()!
    return points.map(q => {
      const { x, y } = new DOMPoint(q.x, q.y).matrixTransform(matrix)
      return { x, y }
    })
  }, [p(12, 20), p(12, 29), p(15, 29), p(16, 18)])
  await page.mouse.move(pen[0]!.x, pen[0]!.y)
  await page.mouse.down()
  for (const q of pen.slice(1)) await page.mouse.move(q.x, q.y)
  await page.mouse.up()
  await expect(lock(page)).toBeEnabled()
  const draft = await page.evaluate(() => {
    const key = Object.keys(sessionStorage).find(k => k.startsWith('duck-draft-alone-'))!
    return JSON.parse(sessionStorage.getItem(key)!) as { path: { x: number; y: number }[]; strokes: number[] }
  })
  expect(draft.path[0]).toEqual(p(12, 20))
  expect(draft.path.at(-1)!.y).toBeCloseTo(18, 0)
  expect(draft.path.at(-1)!.x).toBeCloseTo(16, 0)
  expect(draft.path.some((q, i) => i && hitsWall(draft.path[i - 1]!, q, orchard.walls))).toBe(false)
  expect(draft.strokes.length).toBe(draft.path.length)
  await lock(page).press('Enter')
  await enter(page.getByRole('button', { name: 'Show it with 1 of 5' }))
  const reveal = page.locator('svg.map').first()
  await expect(reveal.locator('[data-dot]')).toHaveCount(5)
  await expect(reveal.locator('[data-arrow]')).toHaveCount(1)
  await expect(reveal.locator('[data-dot="3"] line')).toHaveCount(1)
  await fits(page)
})
