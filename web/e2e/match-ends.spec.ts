import { expect, test } from '@playwright/test'
import { soloFiles } from '../src/habits/testing.ts'
import { names } from '../src/source/read.ts'

// Run against the built preview. Only the flags on the made-up files change.
test.use({ reducedMotion: 'reduce' })
const end = Date.UTC(2027, 1, 3, 23)
for (const width of [320, 390, 768, 1366]) {
  test('a sleeping offline page drops the season at ' + width, async ({ page, context }, info) => {
    test.skip(info.project.name !== 'laptop', 'Sets all four sizes here.')
    await page.setViewportSize({ width, height: 800 })
    await page.clock.install({ time: end - 60_000 })
    await page.route('**/solo/now', route => route.fulfill({ json: { address: '/solo/v1/' } }))
    const files = soloFiles(true)
    for (const key of Object.keys(names) as (keyof typeof names)[]) {
      const body = JSON.stringify(files[key]).replaceAll('"madeUp":true', '"madeUp":false')
      await page.route('**/solo/v1/' + names[key] + '.json', route => route.fulfill({
        body, contentType: 'application/json', headers: { 'X-Season-Version': 'v1' },
      }))
    }
    await page.goto('/')
    await expect(page.locator('footer')).toContainText('Match data')
    await page.evaluate(() => {
      sessionStorage.setItem('duck-draft-match-test-1', '1')
      sessionStorage.setItem('duck-draft-alone-test-1', '1')
    })
    await context.setOffline(true)
    await page.clock.setFixedTime(end)
    await page.evaluate(() => dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })))
    await expect(page.getByRole('heading', { name: 'These match rounds are over.' })).toBeVisible()
    await expect(page.locator('#root svg, #root canvas, #root footer')).toHaveCount(0)
    expect(await page.evaluate(() => [!!window.duckSeason, sessionStorage.getItem('duck-draft-match-test-1'),
      sessionStorage.getItem('duck-draft-alone-test-1'), document.documentElement.scrollWidth <= innerWidth])).toEqual([false, null, '1', true])
    const again = page.getByRole('link', { name: 'Try the made-up rounds' })
    expect((await again.boundingBox())!.height).toBeGreaterThanOrEqual(48)
    await context.setOffline(false)
    await page.clock.setFixedTime(Date.UTC(2027, 2, 1))
    await page.keyboard.press('Tab')
    await expect(again).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('button', { name: 'Draw what you would do' })).toBeVisible()
    await expect(page.locator('footer')).toContainText('made-up')
  })
}

// A made-up page in a browser that saw match rounds before. It holds saved cards of both kinds, on screen or only in storage.
for (const [name, path, address] of [['the coach page', '/coach', null], ['a practice link', '/?practice', '/solo/v1/']] as const) {
  test('saved match cards leave ' + name + ' at the end, and made-up ones stay', async ({ page, context }) => {
    await page.clock.install({ time: end - 60_000 })
    await page.route('**/solo/now', route => route.fulfill({ json: { address } }))
    await page.addInitScript(() => {
      if (localStorage.getItem('duck-coach-cards')) return
      const card = (id: string, madeUp: boolean) => ({ id, habit: id, madeUp, line: 'The line of ' + id, title: 'Team ' + id, count: 'Later matches. 1 of 3.', saved: '2026-12-29T12:00:00.000Z' })
      localStorage.setItem('duck-coach-cards', JSON.stringify([card('match', false), card('practice', true)]))
      localStorage.setItem('duck-match', '1')
    })
    await page.goto(path)
    await expect(page.locator('footer')).toContainText('made-up')
    if (path === '/coach') await expect(page.getByText('Team match')).toHaveCount(1)
    await context.setOffline(true)
    await page.clock.setFixedTime(end)
    await page.evaluate(() => dispatchEvent(new Event('focus')))
    await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('duck-coach-cards')!).map((c: { id: string }) => c.id))).toEqual(['practice'])
    if (path === '/coach') {
      await expect(page.getByText('Team match')).toHaveCount(0)
      await expect(page.getByText('Team practice')).toHaveCount(1)
    }
  })
}
