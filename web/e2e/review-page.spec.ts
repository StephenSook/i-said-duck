import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'

const source = readFileSync('data-build/review.html', 'utf8')
const count = { hits: 1, rounds: 2, from: '2031-03-01', to: '2031-03-02' }
const habit = { id: 'cups', team: 'Cups', map: 'yard', ability: 'turret', spot: [{ x: 1, y: 1 }], early: count, later: count }
const rounds = ['First', 'Second'].map((name, i) => ({
  id: name, name, print: name, number: i + 1, date: count.from, opponent: 'Mugs', freeze: 10, entryAt: 20,
  marked: null, attackers: [], enemies: [{ x: 4, y: 5, agent: 'fixer', nearest: 6, used: [] }],
}))
const pair = { rounds, print: 'pair', metresApart: 1, worstSeat: 2, sameRole: 5 }
const data = { madeUp: true, setup: [], floors: { yard: '' }, groups: [{ habit, title: 'Sample', pairs: [pair] }] }

test.beforeEach(async ({ page }) => {
  await page.route('https://review.test/', route => route.fulfill({
    contentType: 'text/html', body: source.replace('/*DATA*/null', JSON.stringify(data)),
  }))
  await page.goto('https://review.test/')
})

for (const width of [320, 390, 768, 1366]) {
  test(`keyboard users can recover unsaved marks after copy fails at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 768 })
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.evaluate(() => {
      Storage.prototype.setItem = () => { throw new Error('Full') }
      Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => { throw new Error('Blocked') } } })
      document.execCommand = () => false
    })
    const first = page.locator('#First-1')
    await first.press('Space')
    await expect(first).toBeChecked()
    await page.locator('#Second-none').press('Enter')
    await page.locator('#use').press('Enter')
    await expect(page.locator('.end')).toContainText('Changes not saved')
    await page.locator('#show').press('Enter')
    await expect(page.locator('#commands')).toContainText('mark_known.py First 1')
    await page.locator('#copy').press('Enter')
    await expect(page.locator('#out')).toContainText('Copy failed')
    await expect(page.locator('#copy')).not.toHaveText('Copied')
    await expect(page.locator('#save')).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    expect(await page.locator('button').evaluateAll(bs => bs.every(b => b.getBoundingClientRect().height >= 48))).toBe(true)
    await page.keyboard.press('Escape')
    await expect(page.locator('.end')).toContainText('Changes not saved')
  })
}

test('failed reads warn before changes and do not overwrite older marks', async ({ page }) => {
  await page.evaluate(() => localStorage.setItem('known-enemies', 'broken JSON'))
  await page.reload()
  await expect(page.locator('.end')).toContainText('Could not read')
  await page.locator('#First-1').press('Space')
  await expect(page.locator('#First-1')).toBeFocused()
  expect(await page.evaluate(() => localStorage.getItem('known-enemies'))).toBe('broken JSON')
})

test('saved marks survive reload and copy waits for confirmation', async ({ page }) => {
  await page.locator('#First-1').press('Space')
  await page.locator('#Second-none').press('Enter')
  await page.locator('#use').press('Enter')
  await page.reload()
  await expect(page.locator('#First-1')).toBeChecked()
  await page.locator('#show').press('Enter')
  await page.evaluate(() => {
    const writeText = () => new Promise(resolve => window.addEventListener('confirm-copy', resolve, { once: true }))
    Object.defineProperty(navigator, 'clipboard', { value: { writeText } })
  })
  await page.locator('#copy').press('Enter')
  await expect(page.locator('#out')).not.toContainText('Copied')
  await page.evaluate(() => window.dispatchEvent(new Event('confirm-copy')))
  await expect(page.locator('#out')).toContainText('Copied')
})
