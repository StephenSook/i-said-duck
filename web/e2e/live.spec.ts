import { expect, test, type BrowserContext, type Page, type WebSocketRoute } from '@playwright/test'
import { finish, lock, press, sayIt, whole } from './help.ts'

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
    const linked = 'a'.repeat(139) + '-b'
    await sayIt(coach, linked)
    await expect(coach.getByRole('alert')).toContainText('140')
    await coach.getByLabel('One sentence for tomorrow').fill(linked + ' Go!')
    await press(coach, /Lock the words/)
    await expect(coach.getByRole('alert')).toContainText('140')
    await coach.getByLabel('One sentence for tomorrow').fill('Go-around, GO-AROUND! ここで待つ!')
    await press(coach, /Lock the words/)
    await press(player, 'Stay here')
    await lock(player).click()
    await expect(player.getByRole('heading', { name: /Which word/ })).toBeVisible()
    const [first, ...pieces] = await player.locator('button.word').allTextContents()
    expect(first).toBe('Go-around,')
    expect(pieces.length).toBeGreaterThan(0)
    for (const piece of pieces) expect('ここで待つ').toContain(piece)
    for (const width of [320, 390, 768, 1366]) {
      await player.setViewportSize({ width, height: 844 })
      await whole(player)
    }
    await player.getByRole('button', { name: 'Go-around,', exact: true }).press('Enter')
    await press(player, 'I took it this way')
    await expect(player.getByRole('heading', { name: 'Locked in', exact: true })).toBeVisible()
    await expect(player.getByRole('alert')).toHaveCount(0)
  } finally {
    await Promise.all(contexts.map(c => c.close()))
  }
})

const words = 'Somebody clear the alarm box before we go in.'
/** A live room played to its last page. */
async function finishedRoom(context: BrowserContext) {
  const coach = await context.newPage()
  await coach.goto(new URL('/coach', liveURL).href)
  await expect(coach.locator('.doors a')).toHaveCount(6)
  const links = await coach.locator('.doors a').evaluateAll(all => all.slice(0, 5).map(a => (a as HTMLAnchorElement).href))
  const players = await Promise.all(links.map(async link => {
    const page = await context.newPage()
    await page.goto(link)
    await expect(page.getByRole('heading', { name: /You are seat/ })).toBeVisible()
    return page
  }))
  await sayIt(coach, words)
  await Promise.all(players.map(async page => {
    await press(page, 'Stay here')
    await lock(page).click()
  }))
  await press(coach, 'Show all five')
  await press(coach, 'Write the last line')
  await finish(coach)
  return coach
}

test('a saved session waits for a new arrow, opens again and can be deleted', async ({ browser }, testInfo) => {
  test.skip(testInfo.project.name !== 'laptop', 'This test sets the visitor sizes itself.')
  test.setTimeout(90_000)
  const coachContext = await browser.newContext({ reducedMotion: 'reduce' })
  const visitorContext = await browser.newContext({ viewport: { width: 320, height: 844 }, reducedMotion: 'reduce' })
  try {
    let coach = await finishedRoom(coachContext)
    await press(coach, 'Save for someone new')
    const panel = () => coach.getByRole('region', { name: 'Save for someone new' })
    await expect(panel().getByRole('img', { name: 'Code for the saved session' })).toBeVisible()
    const link = (await panel().getByRole('link').getAttribute('href'))!
    expect(new URL(link).pathname).toBe('/saved')
    expect(new URL(link).search).toBe('')
    expect(new URL(link).hash).toMatch(/^#[\w-]{22}$/)

    const visitor = await visitorContext.newPage()
    const api = (url: string) => new URL(url).pathname.startsWith('/api/sessions/')
    const early = visitor.waitForResponse(r => api(r.url()) && r.request().method() === 'GET')
    let locks = 0
    visitor.on('request', r => { if (api(r.url()) && r.method() === 'POST') locks++ })
    await visitor.goto(link)
    const before = await (await early).json()
    expect(Object.keys(before).sort()).toEqual(['id', 'round'])
    expect(Object.keys(before.round).sort()).toEqual(['id', 'notes', 'roundEndsAt', 'scene', 'sealHash', 'sealedAt', 'wording'])
    const firstGroup = visitor.getByRole('region', { name: 'First group', exact: true })
    await expect(firstGroup).toHaveCount(0)
    await press(visitor, /^Seat 3$/)
    await expect(visitor.getByText('"' + words + '"')).toBeVisible()
    await expect(visitor.getByLabel('No drawing? Choose a place').getByRole('option')).toHaveCount(11)
    await expect(visitor.getByRole('button', { name: 'Delete this session' })).toHaveCount(0)
    await expect(visitor.locator('[data-arrow]')).toHaveCount(0)
    await whole(visitor)
    await press(visitor, 'Stay here')
    await lock(visitor).evaluate((button: HTMLButtonElement) => { button.click(); button.click() })
    await expect(firstGroup.locator('[data-arrow]')).toHaveCount(5)
    await expect(visitor.getByRole('heading', { name: 'The last line' })).toBeVisible()
    for (const width of [320, 390, 768, 1366]) {
      await visitor.setViewportSize({ width, height: 844 })
      await whole(visitor)
    }
    await visitor.reload()
    await expect(firstGroup.locator('[data-arrow]')).toHaveCount(5)
    expect(locks).toBe(1)

    // The coach's page is closed and the room may be gone. The link itself leads back to the delete button.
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
    await press(coach, 'Delete this session')
    await press(coach, 'Yes, delete it')
    await expect(panel().getByText('This session is gone. The link no longer works.')).toBeVisible()
    await visitor.reload()
    await expect(visitor.getByRole('heading', { name: 'This session is missing or was deleted.' })).toBeVisible()
    await expect(visitor.locator('[data-arrow]')).toHaveCount(0)
  } finally {
    await Promise.all([coachContext.close(), visitorContext.close()])
  }
})

test('the last page can still delete its session after the room closes, with storage off', async ({ browser }, testInfo) => {
  test.skip(testInfo.project.name !== 'laptop', 'One size is enough for this.')
  test.setTimeout(90_000)
  const context = await browser.newContext({ reducedMotion: 'reduce' })
  await context.addInitScript(() => {
    const set = Storage.prototype.setItem
    Storage.prototype.setItem = function (key, value) {
      if (key.startsWith('duck-saved-')) throw new DOMException('full', 'QuotaExceededError')
      set.call(this, key, value)
    }
  })
  try {
    const coach = await finishedRoom(context)
    await press(coach, 'Save for someone new')
    await expect(coach.getByText('Storage is off. Keep this page open to delete the session.')).toBeVisible()
    // The server closes the room before its reply. The reply is lost once, so the coach needs the key again.
    await context.route('**/api/sessions/**', async route => { await route.fetch(); await route.abort() }, { times: 1 })
    await press(coach, 'Delete this session')
    await press(coach, 'Yes, delete it')
    await expect(coach.getByText('This room has closed.')).toBeVisible()
    await expect(coach.getByText('The link may still work. Try deleting it again.')).toBeVisible()
    await press(coach, 'Delete this session')
    await press(coach, 'Yes, delete it')
    await expect(coach.getByText('This session is gone. The link no longer works.')).toBeVisible()
  } finally {
    await context.close()
  }
})
