import { expect, type BrowserContext, type BrowserContextOptions, type Locator, type Page, type WebSocketRoute } from '@playwright/test'
import { answerAllFive, finish, fits, lock, press, sayIt, whole } from './help.ts'

// Old live builds counted five holds as arrows.
export const oldHolds = /^(5 arrows, \d plans?\.|Nobody moved\.)$/

export async function solo(page: Page, activate: (control: Locator) => Promise<void>, playRound?: () => Promise<void>) {
  await page.goto('/')
  await expect(page.getByRole('button', { name: 'Draw what you would do' })).toBeInViewport()
  await soloFromStart(page, activate, playRound)
}

export async function soloFromStart(page: Page, activate: (control: Locator) => Promise<void>, playRound?: () => Promise<void>) {
  const choose = (name: string) => activate(page.getByRole('button', { name, exact: true }))
  const round = playRound ?? (async () => {
    await answerAllFive(page, Array(5).fill('stay'), activate)
    await expect(page.getByRole('heading', { name: 'Nobody moved.', exact: true })).toBeVisible()
  })
  await choose('Draw what you would do')
  await round()
  await choose('Change the words')
  await choose('Try it on a similar round')
  await round()
  await choose('Put both side by side')
  await expect(page.getByRole('heading', { name: 'First words' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'New words' })).toBeVisible()
  await activate(page.getByRole('button', { name: /^(Write the last line|Finish with these words)$/ }))
  await finish(page, activate)
  await expect(page.getByRole('listitem').filter({ hasText: /^(Later.*|After)\d+ of \d+ rounds/ })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Print it' })).toBeVisible()
}

export const words = 'Somebody clear the alarm box before we go in.'

export async function liveRound(coach: Page, fresh: (options: BrowserContextOptions) => Promise<BrowserContext>, testDrop = false) {
  const screenContext = await fresh({ viewport: { width: 1366, height: 768 } })
  const phones = await Promise.all(Array.from({ length: 5 }, () => fresh({
    viewport: { width: 390, height: 844 }, hasTouch: true, reducedMotion: 'reduce',
  })))
  const contexts = [screenContext, ...phones]

  try {
    const doors = coach.locator('.doors a')
    await expect(doors).toHaveCount(6)
    expect(new URL(coach.url()).searchParams.get('room')).toMatch(/^[\w-]{22}$/)
    await expect(coach.locator('.door-code')).toHaveCount(0)
    const links = await doors.evaluateAll(all => all.map(a => (a as HTMLAnchorElement).href))
    for (const link of links) expect(new URL(link).origin).toBe(new URL(coach.url()).origin)
    if (testDrop) {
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
    }
    let dropped: WebSocketRoute | undefined
    if (testDrop) await phones[1]!.routeWebSocket('**/api/rooms/*/socket', socket => {
      dropped = socket
      socket.connectToServer()
    })
    let revealed = false
    const leaks: string[] = []
    const drawingViews = new Set<number>()
    const inspect = (seat: number, { payload }: { payload: string | Buffer }) => {
      if (revealed || typeof payload !== 'string' || payload === 'pong') return
      let message
      try { message = JSON.parse(payload) } catch { leaks.push('Unreadable frame'); return }
      if (message?.type !== 'view') return
      const view = message.view
      if (!view) { leaks.push('Missing view'); return }
      if (view.phase === 'drawing') {
        drawingViews.add(seat)
        if ((view.mine && view.mine.seat !== seat) || Object.keys(view).some(key => !['phase', 'round', 'mine', 'myReason'].includes(key))) {
          leaks.push(`Seat ${seat} got another answer.`)
        }
      } else if (view.phase === 'guessing') {
        // Everybody skips here, so this page never holds an arrow, and it is always about the next seat.
        if (view.aboutSeat !== seat % 5 + 1 || view.myGuess !== null || Object.keys(view).some(key => !['phase', 'round', 'aboutSeat', 'myGuess'].includes(key))) {
          leaks.push(`Seat ${seat} got more than the guess page.`)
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
    await sayIt(coach, words)

    await lock(players[0]!).waitFor()
    await press(players[0]!, 'Stay here')
    await players[0]!.reload()
    await expect(players[0]!.getByRole('button', { name: 'Stay here' })).toHaveAttribute('aria-pressed', 'true')

    if (testDrop) {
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
    }
    for (const [i, page] of players.entries()) {
      if (!testDrop || i !== 1) {
        if (i !== 0) await press(page, 'Stay here')
        await lock(page).click()
      }
      await page.getByRole('button', { name: 'clear', exact: true }).click()
      await press(page, 'I took it this way')
      // The guess about a teammate is optional. In a live room it comes before the waiting page.
      await press(page, 'Skip')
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
    await press(coach, 'Finish with these words')
    await finish(coach, testDrop ? control => control.press('Space') : undefined)
    await expect(coach.locator('.print')).toBeVisible()
    const shared = big.locator('.last-look .big-words')
    await expect(shared).toHaveText(/We rarely saw it set from this spot: .*Skip this check unless you see it\.$/)
    const line = await shared.innerText()
    await expect(coach.locator('.print').getByText(line, { exact: true })).toBeVisible()
    for (const [i, page] of players.entries()) {
      await expect(page.getByText(`Seat ${i + 1}, your line`)).toBeVisible()
      await expect(page.getByRole('heading', { name: 'Stay where you start.' })).toBeVisible()
      await expect(page.getByText('For everyone: ' + line, { exact: true })).toBeVisible()
    }
    if (testDrop) {
      for (const width of [320, 390, 768, 1366]) {
        for (const page of [coach, players[0]!, big]) {
          await page.setViewportSize({ width, height: 844 })
          await fits(page)
        }
      }
    }
  } finally {
    await Promise.all(contexts.map(context => context.close()))
  }
}

export async function savedSession(coach: Page, visitorContext: BrowserContext, reopen = false) {
  await press(coach, 'Save for someone new')
  const panel = () => coach.getByRole('region', { name: 'Save for someone new' })
  await expect(panel().getByRole('img', { name: 'Code for the saved session' })).toBeVisible()
  const link = (await panel().getByRole('link').getAttribute('href'))!
  expect(new URL(link).origin).toBe(new URL(coach.url()).origin)
  expect(new URL(link).pathname).toBe('/saved')
  expect(new URL(link).search).toBe('')
  expect(new URL(link).hash).toMatch(/^#[\w-]{22}$/)

  const visitor = await visitorContext.newPage()
  const api = (url: string) => new URL(url).pathname.startsWith('/api/sessions/')
  const read = () => visitor.waitForResponse(r => api(r.url()) && r.request().method() === 'GET')
  let locks = 0
  visitor.on('request', r => { if (api(r.url()) && r.method() === 'POST') locks++ })
  const [early] = await Promise.all([read(), visitor.goto(link)])
  const before = await early.json()
  expect(Object.keys(before).sort()).toEqual(['id', 'round'])
  expect(Object.keys(before.round).sort()).toEqual(['id', 'notes', 'roundEndsAt', 'scene', 'sealHash', 'sealedAt', 'wording'])
  const firstGroup = visitor.getByRole('region', { name: 'Saved answers', exact: true })
  const seat = visitor.getByRole('button', { name: /^Seat 3$/ })
  await expect(seat).toBeVisible()
  await expect(firstGroup).toHaveCount(0)
  await expect(visitor.locator('[data-arrow]')).toHaveCount(0)
  await seat.click()
  await expect(visitor.getByText('"' + words + '"')).toBeVisible()
  await expect(visitor.getByLabel('No drawing? Choose a place').getByRole('option')).toHaveCount(11)
  await expect(visitor.getByRole('button', { name: 'Delete this session' })).toHaveCount(0)
  await expect(visitor.locator('[data-arrow]')).toHaveCount(0)
  await whole(visitor)
  await press(visitor, 'Stay here')
  if (reopen) await lock(visitor).evaluate((button: HTMLButtonElement) => { button.click(); button.click() })
  else await lock(visitor).click()
  await expect(firstGroup.locator('[data-arrow]')).toHaveCount(5)
  await expect(visitor.getByRole('heading', { name: 'The last line' })).toBeVisible()
  for (const width of [320, 390, 768, 1366]) {
    await visitor.setViewportSize({ width, height: 844 })
    await whole(visitor)
  }
  await visitor.reload()
  await expect(firstGroup.locator('[data-arrow]')).toHaveCount(5)
  expect(locks).toBe(1)

  if (reopen) {
    // The coach's page is closed and the room may be gone. The link itself leads back to the delete button.
    const coachContext = coach.context()
    await coach.close()
    coach = await coachContext.newPage()
    await coach.goto(link)
    const remove = coach.getByRole('button', { name: 'Delete this session' })
    await expect(remove).toBeVisible()
    // Another link in the same tab must not keep this session's delete button.
    await coach.evaluate(() => { location.hash = 'A'.repeat(22) })
    await expect(coach.getByRole('heading', { name: 'This session is missing or was deleted.' })).toBeVisible()
    await expect(remove).toHaveCount(0)
    await coach.evaluate(hash => { location.hash = hash }, new URL(link).hash)
    // The coach answers too, so the saved answers are on this page when the session goes.
    await coach.getByRole('button', { name: /^Seat 3$/ }).click()
    await press(coach, 'Stay here')
    await lock(coach).click()
    await expect(coach.getByRole('region', { name: 'Saved answers', exact: true }).locator('[data-arrow]')).toHaveCount(5)
  }
  await press(coach, 'Delete this session')
  await press(coach, 'Yes, delete it')
  await expect(panel().getByText('This session is gone. The link no longer works.')).toBeVisible()
  if (reopen) await expect(coach.locator('[data-arrow]')).toHaveCount(0)
  const [gone] = await Promise.all([read(), visitor.reload()])
  expect(gone.status()).toBe(404)
  await expect(visitor.getByRole('heading', { name: 'This session is missing or was deleted.' })).toBeVisible()
  await expect(visitor.locator('[data-arrow]')).toHaveCount(0)
}
