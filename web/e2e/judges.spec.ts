import { expect, test, type Response } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { enter } from './help.ts'

const read = (path: string) => readFileSync(new URL('../../' + path, import.meta.url), 'utf8')
const rows = read('docs/JETBRAINS-LOG.md').split('\n').filter(line => /^\| \d{4}-/.test(line))
const tools = rows.filter(line => /\| (Air\b|Junie\b)/.test(line))
const missing = read('JUDGES.md').split('<!-- not-there-yet:start -->')[1]!.split('<!-- not-there-yet:end -->')[0]!
  .split('\n').filter(line => line.startsWith('- ')).map(line => line.slice(2).replaceAll('**', ''))

test('the footer opens the five judging points by keyboard and only then loads the guide', async ({ page }) => {
  const scripts: Promise<string>[] = []
  const capture = (response: Response) => {
    if (response.request().resourceType() === 'script') scripts.push(response.text())
  }
  page.on('response', capture)
  await page.goto('/')
  const link = page.getByRole('contentinfo').getByRole('link', { name: 'For judges' })
  await expect(link).toHaveAttribute('href', '/judges')
  const loaded = async () => (await Promise.all(scripts)).join('\n')
  expect(await loaded()).not.toContain('Built with JetBrains tools')
  await link.press('Enter')
  await expect(page.locator('main h1')).toHaveText(/for judges/i)
  page.off('response', capture)
  expect(await loaded()).toContain('Built with JetBrains tools')
  await expect(page.locator('main p').first()).toContainText('a VALORANT coach and their five players')
  const points = page.locator('main ol > li')
  await expect(points.getByRole('heading')).toHaveText([
    'Use of JetBrains tools', 'Product experience', 'Real problem and audience', 'Creativity and originality', 'Video demonstration',
  ])
  await expect(points.last()).toContainText('No film yet')
  const destinations = [
    ['/judges#built', 'For judges | I Said Duck'], ['/#tour', 'I Said Duck'], ['/coach', 'Coach | I Said Duck'],
    ['/table?example', 'Table view | I Said Duck'], ['/story', 'The story | I Said Duck'],
  ] as const
  for (const [index, [path, title]] of destinations.entries()) {
    const action = points.nth(index).getByRole('link')
    await expect(action).toHaveAttribute('href', path)
    await enter(action)
    await expect(page).toHaveURL(path)
    await expect(page).toHaveTitle(title)
    if (index === 0) await expect(page.locator('#built')).toBeInViewport()
    await page.goBack()
    await expect(points).toHaveCount(5)
  }
})

for (const [path, title] of [
  ['/habits', 'Habit map'], ['/?example=reveal', 'Made-up example'],
  ['/peek', 'Try to peek'], ['/together', 'Together'],
] as const) {
  test(`a new judge can open ${path} by keyboard`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/judges')
    const link = page.locator(`main a[href="${path}"]`)
    await expect(link).toBeVisible()
    await enter(link)
    await expect(page).toHaveTitle(title + ' | I Said Duck')
    if (path === '/habits') await expect(page.locator('[data-seen="habit"]')).toBeVisible()
    if (path === '/?example=reveal') await expect(page.getByRole('link', { name: 'Try it yourself' })).toBeVisible()
    if (path === '/peek') await expect(page.getByRole('button', { name: 'Open a practice room' })).toBeVisible()
    if (path === '/together') await expect(page.getByRole('button', { name: /Lock the words/ })).toBeVisible()
  })
}

test('the marked reader note opens its result on How it works', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/judges')
  const link = page.getByRole('link', { name: 'See the test' })
  await expect(link).toHaveAttribute('href', '/how#marked-reader')
  await enter(link)
  await expect(page).toHaveURL('/how#marked-reader')
  const result = page.locator('#marked-reader')
  await expect(result).toBeInViewport()
  await result.locator('summary').click()
  await expect(result).toHaveAttribute('open', '')
})

test('five records stay open and the others open by keyboard from phone to desktop', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.route('**/solo/now', route => route.fulfill({ json: { address: null, judge: true } }))
  await page.goto('/judges')
  await expect(page.locator('main')).toContainText("the room's rounds and the floor plans for every map in the season")
  const built = page.getByRole('region', { name: 'Built with JetBrains tools' })
  await expect(page.locator('main ol > li').first()).toContainText(`Air or Junie ran ${tools.length} of ${rows.length} tasks`)
  await expect(page.getByText(/Air or Junie/)).toHaveCount(1)
  const hashes = ['15ccccda2c0b', '4d877b4bffbc', '04347901bac1', '0c00feec90df', '6f12beee']
  const featured = hashes.map(hash => tools.find(row => row.split('|')[6]!.trim().startsWith(hash))!)
  expect(featured.every(Boolean)).toBe(true)
  const ordered = [...featured, ...tools.filter(row => !featured.includes(row))]
  const links = built.locator('a')
  await expect(links).toHaveCount(tools.length)
  await expect(built.locator('ul.card').first().getByRole('link')).toHaveCount(5)
  const details = built.locator('details')
  await expect(details).toHaveCount(1)
  await expect(details).not.toHaveAttribute('open')
  const summary = details.locator('summary')
  expect(await summary.evaluate(node => node.getBoundingClientRect().height)).toBeGreaterThanOrEqual(48)
  await summary.focus()
  await expect(summary).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(details).toHaveAttribute('open', '')
  await expect(built.getByRole('link')).toHaveCount(tools.length)
  expect(await links.evaluateAll(nodes => nodes.map(node => node.getAttribute('aria-label')))).toEqual(
    ordered.map(row => `Read the record for ${row.split('|')[2]!.trim()}`),
  )
  for (const [i, row] of ordered.entries()) {
    const url = await links.nth(i).getAttribute('href')
    expect(url).toMatch(/^https:\/\/github\.com\/StephenSook\/i-said-duck\/blob\/(?:main|[0-9a-f]{7,40})\/docs\/agent-tasks\/[\w-]+\.md$/)
    expect(read(url!.replace(/^.*?\/blob\/[^/]+\//, ''))).toContain(row.split('|')[6]!.trim().split(' ')[0])
  }
  const open = page.getByRole('region', { name: 'Not done yet' }).getByRole('listitem')
  await expect(open).toHaveText(missing)
  for (const width of [320, 390, 768, 1366, 1920]) {
    await page.setViewportSize({ width, height: 768 })
    expect(await page.locator('main a, main li, main h1, main h2, main p, main summary').evaluateAll(nodes =>
      nodes.filter(node => {
        const box = node.getBoundingClientRect()
        return !box.height || box.left < 0 || box.right > innerWidth || (node.matches('a') && box.height < 48)
      }).map(node => node.textContent))).toEqual([])
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  }
})

test('the code of a private link leaves the address before anything else loads', async ({ page }) => {
  const code = 'x'.repeat(22)
  // No script, no season and no answer ever comes. Only the first lines of the page run.
  const hold = () => new Promise<void>(() => {})
  await page.route(/\/assets\/|\/solo\//, hold)
  for (const link of [code, code + '.', code + '%20and%20more', code.slice(0, 12)]) {
    await page.goto('/judges#' + link, { waitUntil: 'commit' })
    await expect(page).toHaveURL('/judges')
    await page.goto('about:blank')
  }
  // The names of parts of this page are no codes.
  for (const part of ['built', 'missing']) {
    await page.goto('/judges#' + part, { waitUntil: 'commit' })
    await expect.poll(() => page.evaluate(() => document.readyState)).not.toBe('loading')
    await expect(page).toHaveURL('/judges#' + part)
    await page.goto('about:blank')
  }
})

test('a private link opens once, and one that is not whole says so', async ({ page }) => {
  const sent: (string | null)[] = []
  await page.route('**/solo/judge', route => { sent.push(route.request().postData()); return route.fulfill({ status: 403 }) })
  await page.goto('/judges#' + 'x'.repeat(22))
  await expect(page.getByText('That private link does not work any more.')).toBeVisible()
  // The same page, without a new load.
  await page.evaluate(() => { location.hash = '#' + 'y'.repeat(22) })
  await expect.poll(() => sent).toEqual(['x'.repeat(22), 'y'.repeat(22)])
  await expect(page).toHaveURL('/judges')
  await page.goto('about:blank')
  await page.goto('/judges#' + 'x'.repeat(21))
  await expect(page.getByText('That private link is not whole.')).toBeVisible()
  await expect(page).toHaveURL('/judges')
  expect(sent).toHaveLength(2)
})

test('the newer of two private links counts, also when the first is still loading', async ({ page }) => {
  const sent: (string | null)[] = []
  await page.route('**/solo/judge', route => { sent.push(route.request().postData()); return route.fulfill({ status: 403 }) })
  let resume!: () => void
  const held = new Promise<void>(resolve => { resume = resolve })
  await page.route('**/assets/*.js', async route => { await held; await route.continue() })
  await page.goto('/judges#' + 'x'.repeat(22), { waitUntil: 'commit' })
  await expect(page).toHaveURL('/judges')
  await page.evaluate(() => { location.hash = '#' + 'y'.repeat(22) })
  resume()
  await expect(page.getByText('That private link does not work any more.')).toBeVisible()
  await expect(page).toHaveURL('/judges')
  expect(sent).toEqual(['y'.repeat(22)])
})
