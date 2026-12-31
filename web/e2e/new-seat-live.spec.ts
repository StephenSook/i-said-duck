import { expect, test, type Page } from '@playwright/test'
import { enter, openTabs } from './help.ts'

test.use({ trace: 'off', screenshot: 'off', video: 'off', reducedMotion: 'reduce' })
test.skip(!process.env.LIVE_URL, 'Run with LIVE=1 for the local room server.')

test('replacing seat 2 sends the first phone out and only the new invite works', async ({ browser, context, page }) => {
  const { coach } = await openTabs(context, { seats: 0, big: false })
  const seat = coach.locator('.doors li').nth(1)
  const invite = () => seat.locator('a').evaluate(a => (a as HTMLAnchorElement).hash)
  const old = await invite()
  // Keep the first phone's saved key out of the attempt with the old code.
  const first = await browser.newPage({ baseURL: process.env.LIVE_URL })
  const join = async (phone: Page, hash: string) => {
    await phone.goto('/play')
    await expect(phone.getByRole('textbox')).toBeVisible()
    await phone.evaluate(value => { location.hash = value }, hash)
  }
  const joined = (phone: Page) => phone.getByRole('heading', { name: 'You are seat 2' })
  try {
    await join(first, old)
    await expect(joined(first)).toBeVisible()
    await expect(seat.getByText('Joined')).toBeVisible()
    await enter(seat.getByRole('button', { name: 'New code' }))
    await enter(coach.getByRole('button', { name: 'Make a new code' }))
    await expect(first.getByText('Could not connect.')).toBeVisible()
    await expect(joined(first)).toHaveCount(0)
    await join(page, old)
    await expect(page.getByRole('alert')).toContainText('This code does not open this room.')
    const next = await invite()
    expect(next !== old).toBe(true)
    const address = coach.url()
    await coach.close()
    const back = await context.newPage()
    await back.goto(address)
    expect(await back.locator('.doors li').nth(1).locator('a').evaluate((a, hash) => (a as HTMLAnchorElement).hash === hash, next)).toBe(true)
    await join(page, next)
    await expect(joined(page)).toBeVisible()
    await expect(back.getByLabel('Seat 2 joined')).toBeVisible()
  } finally { await first.close() }
})
