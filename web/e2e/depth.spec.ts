import { expect, test } from '@playwright/test'
import { soloFiles } from '../src/habits/testing.ts'
import { seasonOf } from '../src/source/season.ts'
import { enter, fits } from './help.ts'

test('a guess or opening the later match reveals the circle counts, never before', async ({ page }) => {
  const files = soloFiles(false)
  const id = 'teapots-courtyard-defence-turret'
  const h = files.season.habits.find(h => h.id === id)!
  Object.assign(files.tried.depth!.checks![id]!, { small: 'dead', smallLater: { ...h.later, hits: 1 } })
  delete files.tried.depth!.dropped
  await page.addInitScript(season => { window.duckSeason = { address: '/solo/paper/', season } }, seasonOf(files))
  await page.emulateMedia({ reducedMotion: 'reduce' })
  for (const width of [320, 390, 768, 1366]) {
    await page.setViewportSize({ width, height: 768 })
    await page.goto('/habits?habit=' + id)
    const summary = page.getByText('How sure is this', { exact: true })
    await enter(summary)
    const line = page.getByText(/still there at 3 metres .*mostly gone at 2 metres/)
    await expect(line).toHaveCount(0)
    if (width === 320 || width === 768) {
      await enter(page.getByText('Guess', { exact: true }))
      await enter(page.getByRole('button', { name: 'Gone', exact: true }))
    } else await enter(page.getByRole('region', { name: 'The habit', exact: true }).getByRole('button', { name: 'Open the later match', exact: true }))
    await expect(line).toBeVisible()
    await fits(page)
    await page.goto('/how')
    await expect(page.getByText('This season does not list the rows we left out.')).toBeVisible()
    await fits(page)
  }
})

test('habit evidence works with the keyboard and reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  for (const width of [320, 390, 768, 1366]) {
    await page.setViewportSize({ width, height: 768 })
    await page.goto('/habits?habit=teapots-courtyard-defence-turret')
    await page.locator('.hb-fold').first().waitFor()
    await expect(page.getByText(/^Watching these 48 rounds takes /)).toBeVisible()
    await page.locator('.hb-fold').evaluateAll(all => all.forEach(d => { (d as HTMLDetailsElement).open = true }))
    const common = page.getByRole('region', { name: 'They do this a lot. So does everyone.' })
    await expect(common.getByRole('listitem')).toHaveCount(5)
    await expect(common.getByRole('listitem').first()).toContainText('Lanterns')
    await expect(page.getByText('Without it', { exact: true }).first()).toBeVisible()
    const chance = page.getByText('Could be chance', { exact: true })
    await enter(chance)
    await expect(page.getByText(/We counted each match once/)).toBeVisible()
    await expect(page.locator('main')).not.toContainText('Invalid Date')
    expect(await page.evaluate(() => document.querySelector('main')!.scrollWidth)).toBeLessThanOrEqual(width)
    await page.goto('/how')
    await enter(page.getByText('Rows we left out', { exact: true }))
    await expect(page.getByText(/rounds with a broken side order/)).toBeVisible()
    await enter(page.getByText('How many habits showed up by chance?', { exact: true }))
    await expect(page.getByText(/We picked the busiest spot again/)).toBeVisible()
    expect(await page.evaluate(() => document.querySelector('main')!.scrollWidth)).toBeLessThanOrEqual(width)
  }
})

test('weapon windows change the map and its places by keyboard', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/habits?team=Anchors&map=courtyard&side=defence&ability=Odin')
  const choices = page.getByRole('group', { name: 'Holder positions' })
  const map = page.locator('.hb-side .hb-map svg')
  const places = page.getByRole('row').filter({ hasText: 'Stood near' })
  await expect(choices.getByRole('button', { pressed: true })).toHaveText('0 to 20 s')
  await enter(page.getByText('Did the main Odin holder change?'))
  await expect(page.getByText(/a different player/)).toBeVisible()
  for (const width of [320, 390, 768, 1366]) {
    await page.setViewportSize({ width, height: 768 })
    const early = await places.allTextContents()
    for (const [name, time] of [
      ['20 to 40 s', '20 to 40 seconds'], ['Both', 'first 40 seconds'], ['0 to 20 s', '0 to 20 seconds'],
    ] as const) {
      const button = choices.getByRole('button', { name })
      await enter(button)
      await expect(button).toHaveAttribute('aria-pressed', 'true')
      expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(48)
      await expect(map).toHaveAttribute('aria-label', new RegExp(time))
      await expect(page.locator('.hb-side .hb-legend')).toContainText(time)
      await expect(map.locator('[data-count]').first()).toHaveAttribute('data-count', name === '20 to 40 s' ? '3' : '6')
      if (name === '20 to 40 s') expect(await places.allTextContents()).not.toEqual(early)
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    }
    expect(await places.allTextContents()).toEqual(early)
  }
})

test('open the harder questions by keyboard', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  for (const width of [320, 390, 768, 1366]) {
    await page.setViewportSize({ width, height: 768 })
    const open = async (text: string) => {
      const summary = page.getByText(text, { exact: true })
      await enter(summary)
      expect((await summary.boundingBox())!.height).toBeGreaterThanOrEqual(48)
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    }
    await page.goto('/how')
    await open('Did our first pick come true?')
    await expect(page.getByText(/Our pick got/)).toBeVisible()
    const calls = page.getByRole('list', { name: 'First picks' })
    const rows = calls.getByRole('listitem')
    await expect(rows).toHaveCount(8)
    await expect(rows.first()).toContainText('did not')
    const more = page.getByRole('button', { name: /^Show all \d+$/ })
    const total = Number((await more.innerText()).split(' ').at(-1))
    expect((await more.boundingBox())!.height).toBeGreaterThanOrEqual(48)
    await enter(more)
    await expect(rows).toHaveCount(total)
    await expect(rows.nth(8)).toBeFocused()
    await expect(rows.last()).toContainText('came true')
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    await page.keyboard.press('Escape')
    await expect(more).toBeFocused()
    await enter(more)
    const link = calls.getByRole('link').first()
    const href = await link.getAttribute('href')
    expect(href).toMatch(/^\/habits\?habit=.+&later=1$/)
    await enter(link)
    await expect(page).toHaveURL(href!)
    await expect(page.locator('.hb-fold').first()).toBeVisible()
    await page.goto('/habits?habit=teapots-courtyard-defence-turret&later=1')
    await expect(page.getByText(/^Watching all 60 rounds takes /)).toBeVisible()
    await open('How sure is this')
    await open('Could be chance')
    await expect(page.getByText(/Within 4 metres/)).toBeVisible()
    await open('What if both teams had full gear?')
    await expect(page.getByText(/Later with full gear/)).toBeVisible()
    await page.goto('/habits?team=Teapots&map=courtyard&side=defence&ability=Operator')
    await open('Did the main Operator holder change?')
    await expect(page.getByText(/a different player/)).toBeVisible()
  }
})
