import { expect, test } from '@playwright/test'
import { fits } from './help.ts'
import { twice } from './robot/audit.ts'

test.skip(!process.env.LIVE_URL, 'Run pnpm e2e:live with the room server.')
test.use({ reducedMotion: 'reduce', trace: 'off' })

test('Try to peek checks one seat, then draws the real reveal', async ({ page }) => {
  let rooms = 0
  const closed: Promise<unknown>[] = []
  page.on('request', r => { if (r.method() === 'POST' && r.url().endsWith('/api/rooms')) rooms++ })
  page.on('websocket', socket => closed.push(socket.waitForEvent('close')))
  await page.goto('/how')
  await page.getByRole('link', { name: 'Try to peek' }).click()
  await expect(page).toHaveURL(/\/peek$/)
  const main = page.locator('main')
  await expect(main).toContainText('A script plays these seats')
  expect(rooms).toBe(0)
  const steps = ['Open a practice room', 'Take seat 5', 'Lock my arrow', 'Send my reason', 'Now show them all']
  for (const [i, name] of steps.entries()) {
    await expect(page.getByRole('button', { name })).toBeEnabled()
    await fits(page)
    await expect(main.locator('[data-arrow]')).toHaveCount(0)
    expect(await twice(page, name)).toBe('')
    if (!i) await expect(main).toContainText('4 of 5 locked')
    else if (i < 4) await expect(main).toContainText(`You tried ${i} ${i === 1 ? 'time' : 'times'}. You saw 0 other arrows.`)
  }
  await expect(main).toContainText('The same check now finds all 5 arrows.')
  await expect(main.locator('[data-arrow]')).toHaveCount(5)
  await expect(main.locator('details[open]')).toHaveCount(0)
  await expect(main.locator('details')).toHaveCount(4)
  await expect(main).not.toContainText(/seatCode|token|roomId|roomKey/i)
  await main.locator('summary').last().click()
  await expect(main.locator('details[open]')).toContainText('revealed')
  for (const width of [320, 390, 768, 1366]) {
    await page.setViewportSize({ width, height: 768 })
    await fits(page)
  }
  expect(rooms).toBe(1)
  expect(closed).toHaveLength(6)
  await Promise.all(closed)
})
