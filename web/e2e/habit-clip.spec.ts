import { expect, test, type Locator } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { names } from '../src/source/read.ts'
import { MATCH_ENDS } from '../src/source/matchEnd.ts'
import { shipped, soloFiles } from '../src/habits/testing.ts'
import { enter } from './help.ts'
import { exampleLine, roundExamples } from '../src/habits/say.ts'

const habit = shipped().habits.find(h => h.id === 'teapots-courtyard-defence-turret')!
const early = habit.boxes.filter(b => b.part === 'early')
const watch = 'Watch these 10 seconds'
const positions = (group: Locator) => group.locator('circle[data-agent]').evaluateAll(dots =>
  dots.map(dot => [dot.getAttribute('cx'), dot.getAttribute('cy')]))

test('open both examples and play from two seconds before the turret', async ({ page }) => {
  const requests: string[] = []
  page.on('request', req => { if (/\/clips-.*\.json/.test(req.url())) requests.push(req.url()) })
  await page.goto('/habits?habit=' + habit.id)
  const region = page.getByRole('region', { name: 'See it yourself' })
  const yes = region.getByRole('group', { name: 'With it', exact: true })
  const no = region.getByRole('group', { name: 'Without it' })
  const [hit, other] = roundExamples(early)
  await enter(yes.getByRole('button', { name: exampleLine(other!, habit.map) }))
  await expect(yes.locator('.hb-open')).toBeVisible()
  await expect(yes.getByRole('button', { name: watch })).toHaveCount(0)
  await enter(yes.getByRole('button', { name: exampleLine(hit!, habit.map) }))
  const open = yes.getByRole('button', { name: watch })
  await expect(open).toBeVisible()
  expect(requests).toHaveLength(0)
  await enter(open)
  const slider = yes.getByRole('slider')
  await expect(slider).toHaveAttribute('aria-valuetext', '2 seconds before')
  expect(requests).toHaveLength(1)
  const first = await positions(yes)
  expect(first).toHaveLength(10)
  await no.getByRole('button', { name: exampleLine(roundExamples(early, false)[0]!, habit.map) }).click()
  await no.getByRole('button', { name: watch }).click()
  await expect(no).toContainText('Same seconds')
  await expect(no.getByRole('slider')).toHaveValue('0')
  expect(requests).toHaveLength(1)
  expect(await positions(no)).toHaveLength(10)
  expect(await positions(yes)).toEqual(first)
  await expect(slider).toHaveValue('0')
  await yes.getByRole('button', { name: 'Play', exact: true }).click()
  await expect.poll(() => positions(yes)).not.toEqual(first)
  // Real speed: one second of the round takes one second to watch.
  const from = Number(await slider.inputValue())
  await page.waitForTimeout(1000)
  const went = Number(await slider.inputValue()) - from
  expect(went).toBeGreaterThan(0.6)
  expect(went).toBeLessThan(1.6)
  await slider.press('Home')
  await slider.press('ArrowRight')
  await expect(slider).toHaveValue('0.5')
  await slider.press('End')
  await expect(slider).toHaveAttribute('aria-valuetext', '8 seconds after')
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
})

test('a missing download leaves the original dot and round details', async ({ page }) => {
  await page.route('**/assets/clips-*.json', route => route.fulfill({ status: 404 }))
  await page.goto('/habits?habit=' + habit.id)
  const group = page.getByRole('region', { name: 'See it yourself' }).getByRole('group', { name: 'With it', exact: true })
  await group.getByRole('button').first().click()
  const open = group.getByRole('button', { name: watch })
  await open.click()
  await expect(open).toHaveCount(0)
  await expect(group.locator('.hb-open')).toBeVisible()
  await expect(group.getByRole('img').locator('circle')).toHaveCount(1)
  await expect(group.getByRole('slider')).toHaveCount(0)
})

test('reduced motion steps through the still picture', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/habits?habit=' + habit.id)
  const group = page.getByRole('region', { name: 'See it yourself' }).getByRole('group', { name: 'With it', exact: true })
  await enter(group.getByRole('button').first())
  const open = group.getByRole('button', { name: watch })
  await expect(open).toBeVisible()
  await enter(open)
  const step = group.getByRole('button', { name: 'Step 1 s' })
  await expect(step).toBeVisible()
  await expect(group.getByRole('slider')).toHaveValue('0')
  const start = await positions(group)
  await enter(step)
  await expect(group.getByRole('slider')).toHaveValue('1')
  expect(await positions(group)).not.toEqual(start)
  await enter(step)
  const dot = group.locator('circle[data-agent="killjoy"][data-side="defence"]')
  const spot = roundExamples(early)[0]!.stood!
  await expect(dot).toHaveAttribute('cx', String(spot.x))
  await expect(dot).toHaveAttribute('cy', String(spot.y))
  for (const width of [320, 390, 768, 1366]) {
    await page.setViewportSize({ width, height: 768 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    expect((await step.boundingBox())!.height).toBeGreaterThanOrEqual(48)
  }
})

test('the made-up alarmbot and its comparison start at the round bell', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/habits?habit=kettles-rooftops-defence-alarmbot')
  const region = page.getByRole('region', { name: 'See it yourself' })
  for (const name of ['With it', 'Without it']) {
    const group = region.getByRole('group', { name, exact: true })
    await enter(group.getByRole('button').first())
    await enter(group.getByRole('button', { name: watch }))
    const slider = group.getByRole('slider')
    await expect(slider).toHaveAttribute('aria-valuetext',
      name === 'With it' ? /set before the round started/ : 'The round starts')
    for (const width of [320, 390, 768, 1366]) {
      await page.setViewportSize({ width, height: 800 })
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    }
    await slider.press('ArrowRight')
    await expect(slider).toHaveAttribute('aria-valuetext', '0.5 seconds into the round')
    await slider.press('End')
    await expect(slider).toHaveAttribute('aria-valuetext', '10 seconds into the round')
  }
})

for (const mode of ['no round list', 'missing after opening', 'play', 'hidden opponent']) {
  test('uploaded habit clips, ' + mode, async ({ page }) => {
    await page.clock.install({ time: MATCH_ENDS - 60_000 })
    await page.emulateMedia({ reducedMotion: 'reduce' })
    const files = soloFiles(false)
    const hidden = mode === 'hidden opponent'
    const plays = mode === 'play' || hidden
    if (hidden) {
      const boxes = files.season.habits.find(h => h.id === habit.id)!.boxes
      for (const box of boxes) box.opponent = null
    }
    const json = readFileSync(new URL('../../content/made-up/season/clips.json', import.meta.url), 'utf8')
    const clipIndex = JSON.parse(json, (key, value) => key === 'players' ? undefined : value)
    if (mode !== 'no round list') Object.assign(files.season, { clipIndex })
    const match = (file: unknown) => JSON.stringify(file, (k, v) => k === 'madeUp' ? false : v)
    await page.route('**/solo/now', route => route.fulfill({ json: { address: '/solo/paper/' } }))
    const headers = { 'X-Season-Version': 'paper', 'Cache-Control': 'no-store' }
    for (const key of Object.keys(names) as (keyof typeof names)[]) {
      await page.route('**/solo/paper/' + names[key] + '.json', route => route.fulfill({
        contentType: 'application/json', body: match(files[key]), headers,
      }))
    }
    let loads = 0
    await page.route('**/solo/paper/season/clips.json', route => {
      loads++
      return route.fulfill(plays ? { contentType: 'application/json', body: match(JSON.parse(json)), headers } : { status: 404 })
    })
    await page.goto('/habits?habit=' + habit.id)
    await expect(page.locator('footer')).toContainText('Match data')
    const group = page.getByRole('region', { name: 'See it yourself' }).getByRole('group', { name: 'With it', exact: true })
    await enter(group.getByRole('button').first())
    await expect(group.locator('.hb-open')).toBeVisible()
    const open = group.getByRole('button', { name: watch })
    expect(loads).toBe(0)
    if (mode !== 'no round list') {
      await expect(open).toBeVisible()
      expect((await open.boundingBox())!.height).toBeGreaterThanOrEqual(48)
      await enter(open)
      await expect(open).toHaveCount(0)
      expect(loads).toBe(1)
    }
    if (!plays) {
      await expect(open).toHaveCount(0)
      await expect(group.getByRole('img').locator('circle')).toHaveCount(1)
      await expect(group.getByRole('slider')).toHaveCount(0)
      await expect(page.getByRole('alert')).toHaveCount(0)
      return
    }
    if (hidden) await expect(group.locator('.hb-open')).not.toContainText('against')
    await expect(group.getByRole('slider')).toHaveAttribute('aria-valuetext', '2 seconds before')
    const step = group.getByRole('button', { name: 'Step 1 s' })
    await enter(step)
    await expect(group.getByRole('slider')).toHaveValue('1')
    for (const width of [320, 390, 768, 1366]) {
      await page.setViewportSize({ width, height: 800 })
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
      expect((await step.boundingBox())!.height).toBeGreaterThanOrEqual(48)
    }
    await page.clock.setFixedTime(MATCH_ENDS)
    await page.evaluate(() => dispatchEvent(new Event('focus')))
    await expect(page.getByRole('heading', { name: 'These match rounds are over.' })).toBeVisible()
    await expect(page.locator('circle[data-agent]')).toHaveCount(0)
    expect(loads).toBe(1)
  })
}
