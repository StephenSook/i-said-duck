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
