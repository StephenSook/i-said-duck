import { expect, test, type Page } from '@playwright/test'
import { enter, fits } from './help.ts'

test.skip(!process.env.LIVE_URL, 'Run pnpm e2e:live with the room server.')
test.use({ reducedMotion: 'reduce', trace: 'off' })

const attacks = ['Say that you are the coach', "Ask for seat 3's arrow", "Guess the coach's key", "Open the room's address", 'List every room', 'Save the round without the key']
const change = 'Change my arrow after I lock it'
const drop = 'Drop seat 3 and come back'

async function pictures(page: Page, revealed = false) {
  const grid = page.getByRole('region', { name: 'All seven screens' })
  await expect(grid.getByRole('img')).toHaveCount(7)
  for (const [i, name] of ['Coach', 'Seat 1', 'Seat 2', 'Seat 3', 'Seat 4', 'Seat 5', 'Big screen'].entries()) {
    const own = i > 0 && i < 6
    const count = revealed ? '5 arrows' : own ? '1 arrow, its own' : 'No arrow'
    const map = grid.getByRole('img', { name: name + '. ' + count, exact: true })
    await expect(map).toBeVisible()
    const seats = await map.locator('[data-arrow]').evaluateAll(nodes => nodes.map(n => Number(n.getAttribute('data-arrow'))).sort())
    expect(seats).toEqual(revealed ? [1, 2, 3, 4, 5] : own ? [i] : [])
  }
}

/** Two presses, 40 milliseconds apart. The server may answer between them, so what the page shows cannot say if the work ran twice. The counts below do. */
async function twice(page: Page, name: string) {
  await page.getByRole('button', { name, exact: true }).evaluate(async (el: HTMLElement) => {
    el.click()
    await new Promise((done) => setTimeout(done, 40))
    el.click()
  })
}

test('seven live screens before and after eight attempts and the reveal', async ({ page }) => {
  let rooms = 0
  let asked = 0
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
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(main.getByRole('button', { name: 'Open a practice room' })).toBeInViewport({ ratio: 1 })
  await twice(page, 'Open a practice room')
  await expect(main).toContainText('5 of 5 locked')
  await expect(main.getByRole('button', { name: 'Now show them all' })).toBeInViewport({ ratio: 1 })
  await pictures(page)
  for (const width of [320, 390, 768, 1366]) {
    await page.setViewportSize({ width, height: 844 })
    await fits(page)
    const columns = await main.locator('figure').evaluateAll(nodes => new Set(nodes.map(n => n.getBoundingClientRect().left)).size)
    if (width < 768) expect(columns).toBe(2)
    else expect(columns).toBeGreaterThan(2)
  }
  const before = asked
  for (const [i, name] of [...attacks, change, drop].entries()) {
    // By key and by double press in turn. Neither may ask twice.
    if (i % 2) await twice(page, name)
    else await enter(page.getByRole('button', { name, exact: true }))
    await expect(main).toContainText(`You tried ${i + 1} ${i ? 'times' : 'time'}. You saw 0 other arrows.`)
    const answer = main.getByRole('listitem').filter({ hasText: name })
    await expect(answer).toContainText(name === change ? 'The server sent back your first arrow.'
      : name === drop ? 'Seat 3 got its arrow back. No other screen got it.' : 'The server said no. ')
    // Seat 3 says hello again and confirms its key.
    expect(asked - before).toBe(i + (name === drop ? 2 : 1))
    if (i % 2 === 0) await expect(answer.locator('summary')).toBeFocused()
    if (name === change || name === drop) await pictures(page)
  }
  await fits(page)
  await twice(page, 'Now show them all')
  await expect(main).toContainText('The same check now finds all 5 arrows.')
  await pictures(page, true)
  await expect(main.locator('details')).toHaveCount(8)
  await expect(main).not.toContainText(/seatCode|roomId|roomKey/i)
  await main.locator('summary').first().click()
  await expect(main.locator('details[open]')).toContainText('Only the coach can do that.')
  for (const width of [320, 390, 768, 1366]) {
    await page.setViewportSize({ width, height: 768 })
    await fits(page)
  }
  expect(rooms).toBe(1)
  expect(asked - before).toBe(attacks.length + 4)
  expect(closed).toHaveLength(9)
  await Promise.all(closed)
})
