import { expect, test, type Page, type WebSocketRoute } from '@playwright/test'
import { lock, press, sayIt, whole } from './help.ts'

const liveURL = process.env.LIVE_URL
test.skip(!liveURL, 'Run pnpm e2e:live. It starts the room server on this computer.')

test('seven devices play one live round and keep their own seats through a drop and reload', async ({ browser }, testInfo) => {
  test.skip(testInfo.project.name !== 'laptop', 'This test sets all seven device sizes itself.')
  test.setTimeout(90_000)
  const coachContext = await browser.newContext({ viewport: { width: 320, height: 844 }, reducedMotion: 'reduce' })
  const screenContext = await browser.newContext({ viewport: { width: 1366, height: 768 } })
  const phones = await Promise.all(Array.from({ length: 5 }, () => browser.newContext({
    viewport: { width: 390, height: 844 }, hasTouch: true, reducedMotion: 'reduce',
  })))
  const contexts = [coachContext, screenContext, ...phones]

  try {
    const coach = await coachContext.newPage()
    await coach.goto(new URL('/coach', liveURL).href)
    const doors = coach.locator('.doors a')
    await expect(doors).toHaveCount(6)
    expect(new URL(coach.url()).searchParams.get('room')).toMatch(/^[\w-]{22}$/)
    await expect(coach.locator('.door-code')).toHaveCount(0)
    const links = await doors.evaluateAll(all => all.map(a => (a as HTMLAnchorElement).href))
    const qr = coach.getByRole('img', { name: 'Code for Seat 1' })
    for (const width of [320, 390, 768, 1366]) {
      await coach.setViewportSize({ width, height: 844 })
      await whole(coach)
      expect((await qr.boundingBox())!.width).toBeGreaterThanOrEqual(200)
    }
    await coach.emulateMedia({ media: 'print' })
    expect((await qr.boundingBox())!.width).toBeGreaterThanOrEqual(188)
    await coach.emulateMedia({ media: 'screen' })
    await coach.reload()
    await expect(doors).toHaveCount(6)
    expect(await doors.evaluateAll(all => all.map(a => (a as HTMLAnchorElement).href))).toEqual(links)

    let dropped: WebSocketRoute | undefined
    await phones[1]!.routeWebSocket('**/api/rooms/*/socket', socket => {
      dropped = socket
      socket.connectToServer()
    })
    let revealed = false
    const leaks: string[] = []
    const drawingViews = new Set<number>()
    const inspect = (seat: number, { payload }: { payload: string | Buffer }) => {
      if (revealed || typeof payload !== 'string' || payload === 'pong') return
      const message = JSON.parse(payload)
      if (message.type !== 'view') return
      const view = message.view
      if (view.phase === 'drawing') {
        drawingViews.add(seat)
        if ((view.mine && view.mine.seat !== seat) || Object.keys(view).some(key => !['phase', 'round', 'mine', 'myReason'].includes(key))) {
          leaks.push(`Seat ${seat} got another answer.`)
        }
      } else if (!['lobby', 'waiting-for-coach'].includes(view.phase)) leaks.push(`Seat ${seat} got an early view.`)
    }
    const players = await Promise.all(phones.map(async (context, i) => {
      const page = await context.newPage()
      page.on('websocket', socket => socket.on('framereceived', frame => inspect(i + 1, frame)))
      await page.goto(links[i]!)
      await expect(page.getByRole('heading', { name: `You are seat ${i + 1}` })).toBeVisible()
      await expect(page).toHaveURL(/\/play\?room=[\w-]{22}$/)
      return page
    }))
    const big = await screenContext.newPage()
    await big.goto(links[5]!)
    await expect(big.getByText('5 of 5 are here.')).toBeVisible()
    await sayIt(coach, 'Somebody clear the alarm box before we go in.')

    await lock(players[0]!).waitFor()
    await press(players[0]!, 'Stay here')
    await players[0]!.reload()
    await expect(players[0]!.getByRole('button', { name: 'Stay here' })).toHaveAttribute('aria-pressed', 'true')

    await lock(players[1]!).waitFor()
    await press(players[1]!, 'Stay here')
    await phones[1]!.setOffline(true)
    // Browser offline mode may leave a socket that was already open alive.
    await dropped!.close()
    await expect(players[1]!.getByText('Trying to join again.')).toBeVisible()
    await lock(players[1]!).click()
    await expect(players[1]!.getByText(/has not been sent yet/)).toBeVisible()
    await phones[1]!.setOffline(false)
    await expect(players[1]!.getByRole('heading', { name: /Which word/ })).toBeVisible({ timeout: 20_000 })

    for (const [i, page] of players.entries()) {
      if (i !== 1) {
        if (i !== 0) await press(page, 'Stay here')
        await lock(page).click()
      }
      await page.getByRole('button', { name: 'clear', exact: true }).click()
      await press(page, 'I took it this way')
      await expect(page.getByRole('heading', { name: 'Locked in', exact: true })).toBeVisible()
      await expect(page.locator('[data-arrow]')).toHaveCount(1)
      await expect(page.locator('[data-arrow]')).toHaveAttribute('data-arrow', String(i + 1))
    }
    await expect(big.locator('[data-arrow]')).toHaveCount(0)
    await expect(coach.getByText('5 of 5 said why.', { exact: true })).toBeVisible()
    expect(drawingViews.size).toBe(5)
    expect(leaks).toEqual([])
    revealed = true
    await press(coach, 'Show all five')
    await expect(big.locator('[data-arrow]')).toHaveCount(5)
    for (const page of players) {
      await press(page, 'Show it on this phone')
      await expect(page.locator('[data-arrow]')).toHaveCount(5)
    }
  } finally {
    await Promise.all(contexts.map(context => context.close()))
  }
})

test('a live room takes every word that the phone offers', async ({ browser }, testInfo) => {
  test.skip(testInfo.project.name !== 'laptop', 'One size is enough for the words.')
  const contexts = await Promise.all([1, 2].map(() => browser.newContext({ reducedMotion: 'reduce' })))
  try {
    const [coach, player] = await Promise.all(contexts.map(c => c.newPage())) as [Page, Page]
    await coach.goto(new URL('/coach', liveURL).href)
    await player.goto((await coach.locator('.doors a').first().getAttribute('href'))!)
    await expect(player.getByRole('heading', { name: 'You are seat 1' })).toBeVisible()
    await sayIt(coach, 'Go-around, ここで待つ!')
    await press(player, 'Stay here')
    await lock(player).click()
    await expect(player.getByRole('heading', { name: /Which word/ })).toBeVisible()
    await expect(player.locator('button.word')).toHaveText(['Go', 'around', 'ここで待つ'])
    await player.getByRole('button', { name: 'around', exact: true }).click()
    await press(player, 'I took it this way')
    await expect(player.getByRole('heading', { name: 'Locked in', exact: true })).toBeVisible()
    await expect(player.getByRole('alert')).toHaveCount(0)
  } finally {
    await Promise.all(contexts.map(c => c.close()))
  }
})
