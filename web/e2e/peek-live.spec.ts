import { expect, test, type Page } from '@playwright/test'
import { enter, fits } from './help.ts'

test.skip(!process.env.LIVE_URL, 'Run pnpm e2e:live with the room server.')
test.use({ reducedMotion: 'reduce', trace: 'off' })

const attacks = ['Say that you are the coach', "Ask for seat 3's arrow", "Guess the coach's key", "Open the room's address", 'List every room', 'Save the round without the key']

/** Two presses, 40 milliseconds apart. The server may answer between them, so what the page shows cannot say if the work ran twice. The counts below do. */
async function twice(page: Page, name: string) {
  await page.getByRole('button', { name, exact: true }).evaluate(async (el: HTMLElement) => {
    el.click()
    await new Promise((done) => setTimeout(done, 40))
    el.click()
  })
}

test('six real attempts bring back no arrow, then the coach shows all five', async ({ page }) => {
  let rooms = 0
  let asked = 0 // Every attempt sends one message or one request of its own.
  const closed: Promise<unknown>[] = []
  page.on('request', r => {
    if (r.method() === 'POST' && new URL(r.url()).pathname === '/api/rooms') rooms++
    else if (r.url().includes('/api/')) asked++
  })
  page.on('websocket', socket => {
    closed.push(socket.waitForEvent('close'))
    socket.on('framesent', () => { asked++ })
  })
  await page.goto('/how')
  await page.getByRole('link', { name: 'Try to peek' }).click()
  await expect(page).toHaveURL(/\/peek$/)
  const main = page.locator('main')
  expect(rooms).toBe(0)
  await twice(page, 'Open a practice room')
  await expect(main).toContainText('5 of 5 locked')
  await fits(page)
  const before = asked
  for (const [i, name] of attacks.entries()) {
    // By key and by double press in turn. Neither may ask twice.
    if (i % 2) await twice(page, name)
    else await enter(page.getByRole('button', { name, exact: true }))
    await expect(main).toContainText(`You tried ${i + 1} ${i ? 'times' : 'time'}. You saw 0 other arrows.`)
    const answer = main.getByRole('listitem').filter({ hasText: name })
    await expect(answer).toContainText('The server said no. ')
    expect(asked - before).toBe(i + 1)
    if (i % 2 === 0) await expect(answer.locator('summary')).toBeFocused()
    await expect(main.locator('[data-arrow]')).toHaveCount(0)
  }
  await fits(page)
  await twice(page, 'Now show them all')
  await expect(main).toContainText('The same check now finds all 5 arrows.')
  await expect(main.locator('[data-arrow]')).toHaveCount(5)
  await expect(main.locator('details')).toHaveCount(6)
  await expect(main).not.toContainText(/seatCode|roomId|roomKey/i)
  await main.locator('summary').first().click()
  await expect(main.locator('details[open]')).toContainText('Only the coach can do that.')
  for (const width of [320, 390, 768, 1366]) {
    await page.setViewportSize({ width, height: 768 })
    await fits(page)
  }
  expect(rooms).toBe(1)
  expect(asked - before).toBe(attacks.length + 1)
  expect(closed).toHaveLength(7)
  await Promise.all(closed)
})
