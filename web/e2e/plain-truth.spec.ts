import { expect, test, type Page } from '@playwright/test'
import type { ClientMsg, View } from '@duck/contracts'
import { sample } from '../src/content.ts'
import { newRoom, roundOf, writingView } from '../src/local/setup.ts'
import type { PackedRoom } from '../src/local/snapshot.ts'
import { enter, finish, fits, lock } from './help.ts'

test.use({ reducedMotion: 'reduce', trace: 'off' })

const ticket = { madeUp: true, roomId: 'r'.repeat(22), coachToken: 'c'.repeat(22),
  screenCode: 's'.repeat(22), seatCodes: [1, 2, 3, 4, 5].map(n => String(n).repeat(22)) }
const press = (page: Page, name: string | RegExp) => enter(page.getByRole('button', { name }))
async function sizes(page: Page) {
  for (const width of [320, 390, 768, 1366]) {
    await page.setViewportSize({ width, height: 844 })
    await fits(page)
  }
}
function fullTab() {
  const save = Storage.prototype.setItem
  Storage.prototype.setItem = function (key, value) {
    if (this === sessionStorage) throw new DOMException('Full', 'QuotaExceededError')
    save.call(this, key, value)
  }
}

test('a player with no storage needs a new code after closing the page', async ({ page, context }) => {
  await context.addInitScript(() => {
    Storage.prototype.setItem = () => { throw new DOMException('Full', 'QuotaExceededError') }
  })
  await context.route('**/solo/now', route => route.fulfill({ json: { address: null } }))
  const token = 'p'.repeat(22)
  let spent = false
  await context.routeWebSocket('**/api/rooms/*/socket', socket => {
    socket.onMessage(data => {
      if (data === 'ping') return socket.send('pong')
      const msg = JSON.parse(String(data))
      if (msg.token === token) { spent = true; return }
      if (spent) return socket.send(JSON.stringify({ type: 'refused', field: 'seatCode', why: 'This seat is taken.', fix: 'Ask the coach for another code.' }))
      socket.send(JSON.stringify({ type: 'welcome', role: 1, token }))
      socket.send(JSON.stringify({ type: 'view', view: { phase: 'waiting-for-coach' } }))
    })
  })
  const link = '/play#' + ticket.roomId + '.' + ticket.seatCodes[0]
  await page.goto(link)
  await expect(page.getByText(/coach for a new code/i)).toBeVisible()
  await expect(page.getByText(/keep the link/i)).toHaveCount(0)
  await sizes(page)
  expect(spent).toBe(true)
  const back = await context.newPage()
  await page.close()
  await back.goto(link)
  await expect(back.getByText(/This seat is taken/)).toBeVisible()
  await sizes(back)
})

test('a full tab needs the original link after a reload', async ({ page }) => {
  await page.addInitScript(fullTab)
  await page.route('**/solo/now', route => route.fulfill({ json: { address: null } }))
  const token = 'p'.repeat(22)
  let joined = false
  await page.routeWebSocket('**/api/rooms/*/socket', socket => {
    let greeted = false
    socket.onMessage(data => {
      if (data === 'ping') return socket.send('pong')
      if (greeted) return
      const msg = JSON.parse(String(data))
      if (joined ? msg.token !== token : msg.seatCode !== ticket.seatCodes[0]) return
      greeted = joined = true
      socket.send(JSON.stringify({ type: 'welcome', role: 1, token }))
      socket.send(JSON.stringify({ type: 'view', view: { phase: 'waiting-for-coach' } }))
    })
  })
  const link = '/play#' + ticket.roomId + '.' + ticket.seatCodes[0]
  await page.goto(link)
  const waiting = page.getByText("Waiting for the coach's words.")
  await expect(waiting).toBeVisible()
  await page.waitForURL(url => !url.hash && url.searchParams.has('room'))
  await expect(page.getByText(/Keep this page open.*keep the link/i)).toBeVisible()
  await sizes(page)
  await page.reload()
  await expect(page.getByLabel(/Type the code/)).toBeVisible()
  await page.goto(link)
  await expect(waiting).toBeVisible()
})

test('a failed step save stays visible once through the card', async ({ page }) => {
  await page.goto('/')
  await press(page, 'Draw what you would do')
  const warning = page.locator('main .fault').filter({ hasText: /Not saved/ })
  const check = async () => {
    await expect(warning).toHaveText(['Not saved. Keep this page open.'])
    await sizes(page)
  }
  const answer = async () => {
    await press(page, 'Stay here')
    await enter(lock(page))
    await press(page, 'Show it with 1 of 5')
  }
  await answer()
  await expect(warning).toHaveCount(0)
  await page.evaluate(fullTab)
  await press(page, 'Change the words')
  await page.getByLabel('New sentence').fill('Wait here.')
  await check()
  await press(page, 'Try it on a similar round')
  await expect(lock(page)).toBeVisible()
  await check()
  await answer()
  await press(page, 'Put both side by side')
  await check()
  await press(page, /Finish with these words|Write the last line/)
  await check()
  await finish(page)
  await expect(page.locator('.result-card')).toBeVisible()
  await check()
})

async function coach(page: Page, answer: (msg: ClientMsg) => View | null) {
  await page.route('**/solo/now', route => route.fulfill({ json: { address: null } }))
  await page.route('**/api/rooms', route => route.fulfill({ status: 201, json: ticket }))
  await page.routeWebSocket('**/api/rooms/*/socket', socket => {
    socket.onMessage(data => {
      if (data === 'ping') return socket.send('pong')
      const msg: ClientMsg = JSON.parse(String(data))
      if (msg.type === 'hello') socket.send(JSON.stringify({ type: 'welcome', role: 'coach', token: ticket.coachToken }))
      const view = answer(msg)
      socket.send(JSON.stringify(view ? { type: 'view', view }
        : { type: 'refused', field: 'time', why: 'Some players are still drawing.', fix: 'Wait for all five, or 30 seconds.' }))
    })
  })
  await page.goto('/coach')
}

test('a fresh coach sees the last two rounds with their original numbers', async ({ page, context }) => {
  await page.goto('/')
  await press(page, 'Draw what you would do')
  for (const words of ['', 'Wait at the gate.', 'Wait at the corner.']) {
    if (words) {
      await press(page, 'Change the words')
      await page.getByLabel('New sentence').fill(words)
      await press(page, 'Try it on a similar round')
    }
    await press(page, 'Stay here')
    await enter(lock(page))
    await press(page, 'Show it with 1 of 5')
    await expect(page.locator('.reveal')).toBeVisible()
    if (words === 'Wait at the gate.') await press(page, 'Put both side by side')
  }
  const room: PackedRoom = await page.evaluate(() => JSON.parse(sessionStorage['duck-step-' + history.state.usr.step]).room)
  const habit = sample.habits.find(h => h.id === room.habitId)!
  const [before, now] = room.shown.slice(1).map(s => ({ ...s, habit }))
  const fresh = await context.newPage()
  await coach(fresh, () => ({ phase: 'revealed', now: now!, before: before!, control: null }))
  await press(fresh, 'Change the words again')
  const rows = fresh.locator('.round-row span')
  await expect(rows).toHaveCount(2)
  await expect(rows.filter({ hasText: 'gate' })).toHaveText('Round 2. "Wait at the gate."')
  await expect(rows.filter({ hasText: 'corner' })).toHaveText('Round 3. "Wait at the corner."')
  await expect(fresh.getByText('Round 1 is missing.')).toBeVisible()
  await sizes(fresh)
})

test('a fast coach waits, keeps the wait on reload and retries an early reveal', async ({ page }) => {
  await page.clock.install()
  const room = newRoom(sample)
  const writing = writingView(room)
  let view: View = writing
  let attempts = 0
  await coach(page, msg => {
    if (msg.type === 'seal') {
      const sealedAt = Date.now() - 60_000
      room.now = { ...room.now, wording: msg.wording, sealedAt, sealHash: 'a'.repeat(64) }
      view = { phase: 'coach-waiting', round: roundOf(room), goals: msg.goals, habit: writing.habit,
        lockedCount: 0, reasonCount: 0, revealFrom: new Date(sealedAt + room.revealAfter).toISOString() }
    }
    if (msg.type === 'reveal' && ++attempts === 1) return null
    return view
  })
  await page.getByLabel('One sentence for tomorrow').fill('Wait here.')
  await press(page, /Lock the words/)
  const show = page.getByRole('button', { name: /Show it/ })
  await expect(show).toBeDisabled()
  await expect(page.getByText('Nobody answered.')).toHaveCount(0)
  await sizes(page)
  await page.clock.fastForward(10_000)
  await page.reload()
  await expect(show).toBeDisabled()
  await page.clock.fastForward(21_000)
  await expect(show).toBeEnabled()
  await enter(show)
  await expect(page.getByText("We'll try again in 2 seconds.")).toBeVisible()
  await expect(show).toBeDisabled()
  await page.clock.fastForward(3000)
  await expect.poll(() => attempts).toBe(2)
})
