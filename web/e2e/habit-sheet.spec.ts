import { expect, test, type Page } from '@playwright/test'
import { enter, fits } from './help.ts'
import { habit } from '../src/habits/testing.ts'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const open = async (page: Page, query = '') => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/habits' + query)
  await expect(page.locator('.hb-who')).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
}

test('map and big count fit on the first phone screen', async ({ page }) => {
  await open(page)
  for (const [width, height] of [[1366, 768], [768, 1024], [320, 640], [390, 844]] as const) {
    await page.setViewportSize({ width, height })
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
    const map = page.locator('.hb-side .hb-map')
    const count = page.locator('.hb-big')
    const rect = (await map.boundingBox())!
    console.log({ width, height: await page.evaluate(() => document.documentElement.scrollHeight),
      top: Math.round(rect.y), bottom: Math.round(rect.y + rect.height), count: Math.round((await count.boundingBox())!.y) })
    await fits(page)
    if (width === 390) {
      await expect(map).toBeInViewport({ ratio: 1, timeout: 1000 })
      await expect(count).toBeInViewport({ ratio: 1 })
      await expect(page.locator('.hb-filters select:visible')).toHaveCount(0)
      await enter(button(page, 'More filters'))
      await expect(page.locator('.hb-filters select:visible')).toHaveCount(9)
      await page.keyboard.press('Escape')
      await expect(button(page, 'More filters')).toBeFocused()
    }
  }
})

test('the last match waits for the keyboard reveal and fits on the card', async ({ page }) => {
  for (const width of [320, 390, 768, 1366]) {
    await page.setViewportSize({ width, height: 768 })
    await open(page, '?habit=lanterns-courtyard-defence-trapwire')
    const card = page.getByRole('region', { name: 'The habit', exact: true })
    const line = card.getByText(/They did not play Cypher in the last match we have on Courtyard/)
    await expect(line).toHaveCount(0)
    const before = (await card.boundingBox())!.height
    await enter(card.getByRole('button', { name: 'Open the later match' }))
    await expect(line).toBeVisible()
    await fits(page)
    if (width === 1366) expect((await card.boundingBox())!.height - before).toBeLessThanOrEqual(25)
    await page.goBack()
    await expect(line).toHaveCount(0)
  }
})

test('keep a hit open beside the newest miss', async ({ page }) => {
  await open(page)
  const rounds = page.getByRole('region', { name: 'See it yourself' })
  await enter(rounds.getByRole('group', { name: 'With it' }).getByRole('button').first())
  const miss = rounds.getByRole('group', { name: 'Without it' }).getByRole('button')
  await expect(miss).toHaveText('Apr 10, 2030, The Moles, Pondside, Round 24')
  await enter(miss)
  await expect(rounds.locator('.hb-open')).toHaveCount(2)
  await fits(page)
})

test('copy one habit for chat and open, copy and close the opponent sheet', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (text: string) => { document.body.dataset.chat = text } } })
  })
  await open(page)
  const copy = button(page, 'Copy habit')
  const proof = async (query: string) => {
    const text = (await page.locator('body').getAttribute('data-chat'))!
    const url = new URL('/habits?' + query, page.url()).href
    expect(text.match(/https?:\/\/\S+/g)).toEqual([url])
    expect(text.endsWith('\n' + url)).toBe(true)
  }
  await expect(copy).toBeVisible({ timeout: 1000 })
  // This habit can still be guessed, so the copy keeps the later matches back until they are open.
  await enter(copy)
  await expect(page.locator('body')).toHaveAttribute('data-chat', /30 of 50 rounds/)
  await expect(page.locator('body')).not.toHaveAttribute('data-chat', /Later:|12 of 20|May 10|Still there/)
  await proof('habit=geese-pondside-alarm')
  await enter(page.locator('.hb-words').getByRole('button', { name: /^Open the later/ }))
  await expect(page.locator('[data-later]')).toBeVisible()
  await enter(copy)
  await expect(page.locator('body')).toHaveAttribute('data-chat', /12 of 20 rounds/)
  await proof('habit=geese-pondside-alarm&later=1')
  const chat = (await page.locator('body').getAttribute('data-chat'))!
  for (const line of ['Made-up season', 'The Geese set the alarm box from near the corner.', '30 of 50 rounds', '12 of 20 rounds',
    'Jan 10 to Apr 10, 2030', 'May 10 to Jun 10, 2030', 'Made-up Cup', 'Patch 0.2', 'Other teams: 20 of 400 rounds', 'Jan 10 to May 4, 2030'])
    expect(chat).toContain(line)
  expect(chat.match(/Round \d+/g)).toHaveLength(3)
  const show = button(page, 'Opponent sheet')
  await enter(show)
  const sheet = page.getByRole('region', { name: 'Opponent sheet' })
  await expect(sheet).toContainText('The Geese')
  await expect(sheet).toContainText('Pondside')
  await expect(sheet).toContainText('Fixer')
  await expect(sheet.getByRole('img')).toHaveCount(1)
  await expect(sheet).not.toContainText(/turret|Swans/i)
  await fits(page)
  await enter(button(page, 'Copy'))
  await expect(page.locator('body')).toHaveAttribute('data-chat', /Who checks it:/)
  await proof('team=The+Geese&map=Pondside&sheet=1')
  await enter(button(page, 'Back to map'))
  await expect(show).toBeFocused()
  await open(page, '?habit=lanterns-courtyard-defence-trapwire')
  await enter(show)
  await expect(sheet).toContainText('Stop planning for these')
  await expect(sheet.locator('s')).toContainText('29 of 48')
  await expect(sheet).toContainText('0 of 12')
  await page.keyboard.press('Escape')
  await expect(show).toBeFocused()
})

test('Us copies the selected habit and leaves a line for a change', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', { value: undefined }))
  await open(page, '?view=us&own=The+Swans')
  await expect(page.getByText('What will we change?', { exact: true })).toHaveCount(1)
  await enter(button(page, 'Copy'))
  const text = await page.getByLabel('Select and copy this text').inputValue()
  expect(text).toContain('Made-up season')
  expect(text).toContain('24 of 50 rounds')
  expect(text).toContain('Jan 10 to Apr 10, 2030')
  expect(text).toContain('1 of 20 rounds, May 10 to Jun 10, 2030')
  expect(text).toMatch(/What will we change\?\n_+$/)
  await fits(page)
})

test('print three habits and a stopped one with the notices on one A4 or Letter page', async ({ page, browserName }) => {
  const habits = ['turret', 'alarmbot', 'trapwire', 'spycam'].map((ability, i) =>
    habit([[9, 15], [10, 15]], [[i === 3 ? 0 : 8, 12]], { ability, id: 'sample-' + i, state: i === 3 ? 'dead' : 'alive' }))
  await page.route('**/assets/habits-*.json', r => r.fulfill({ json: { madeUp: true, habits, lastMatch: undefined } }))
  await open(page, '?habit=sample-0')
  await expect(button(page, 'Opponent sheet')).toBeVisible({ timeout: 1000 })
  await enter(button(page, 'Opponent sheet'))
  await page.evaluate(() => { window.print = () => { document.body.dataset.printed = 'yes' } })
  await enter(button(page, 'Print'))
  await expect(page.locator('body')).toHaveAttribute('data-printed', 'yes')
  await page.emulateMedia({ media: 'print' })
  await expect(page.getByText('Who checks it:', { exact: true })).toHaveCount(3)
  await expect(page.locator('.hb-plan').getByText('Made-up season', { exact: true })).toBeVisible()
  await expect(page.locator('footer')).toBeVisible()
  await expect(page.locator('footer')).toContainText('Riot Games')
  await expect(page.locator('footer')).toContainText('No real match')
  await expect(page.locator('main button:visible')).toHaveCount(0)
  if (browserName === 'chromium') for (const format of ['A4', 'Letter']) {
    const pdf = await page.pdf({ format })
    expect(pdf.toString('latin1').match(/\/Type\s*\/Page\b/g), format).toHaveLength(1)
  }
})
