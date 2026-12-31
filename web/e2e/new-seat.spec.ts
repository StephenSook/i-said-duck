import { expect, test, type WebSocketRoute } from '@playwright/test'
import type { View } from '@duck/contracts'
import { sample } from '../src/content.ts'
import { newRoom, SEATS, writingView } from '../src/local/setup.ts'
import { enter, TAB } from './help.ts'

test.use({ trace: 'off', screenshot: 'off', video: 'off', reducedMotion: 'reduce' })

const ticket = { madeUp: true, roomId: 'r'.repeat(22), coachToken: 'c'.repeat(22),
  screenCode: 's'.repeat(22), seatCodes: SEATS.map(n => String(n).repeat(22)) }
const replacement = 'n'.repeat(22)

test('the coach can keep or reopen a seat and return to a draft', async ({ page }) => {
  const writing = writingView(newRoom(sample))
  const habits = [writing.habit, { ...writing.habit, id: 'another' }]
  const seats = SEATS.map((seat, i) => ({ seat, joined: seat === 2, code: seat === 2 ? null : ticket.seatCodes[i]! }))
  let line!: WebSocketRoute
  let away = false
  let requests = 0
  const show = (view: View) => line.send(JSON.stringify({ type: 'view', view }))
  const update = () => show({ phase: 'lobby', habits, seats })
  const answer = (code: string) => line.send(JSON.stringify({ type: 'new-code', seat: 2, code }))
  await page.route('**/solo/now', route => route.fulfill({ json: { address: null } }))
  await page.route('**/api/rooms', route => route.fulfill({ status: 201, json: ticket }))
  await page.routeWebSocket('**/api/rooms/*/socket', socket => {
    if (away) return socket.close()
    line = socket
    socket.onMessage(data => {
      if (data === 'ping') return socket.send('pong')
      const msg = JSON.parse(String(data))
      if (msg.type === 'hello') {
        socket.send(JSON.stringify({ type: 'welcome', role: 'coach', token: ticket.coachToken }))
        update()
      } else if (msg.type === 'new-code' && msg.seat === 2 && Object.keys(msg).length === 2) requests++
      else if (msg.type === 'pick') show({ ...writing, habits, seats: [1, 4] })
    })
  })
  await page.goto('/coach')
  const seat = page.locator('.doors li').nth(1)
  const change = seat.getByRole('button', { name: 'New code' })
  await enter(change)
  const keep = page.getByRole('button', { name: 'Keep it' })
  await expect(keep).toBeFocused()
  await enter(keep)
  await expect(change).toBeFocused()
  expect(requests).toBe(0)
  await page.waitForTimeout(450) // a second press within 400 ms counts as the same one
  await enter(change)
  await expect(page.getByRole('dialog', { name: 'Make a new code for seat 2? The old phone leaves the seat.' })).toBeVisible()
  const make = page.getByRole('button', { name: 'Make a new code' })
  for (const width of [320, 390, 768, 1366]) {
    await page.setViewportSize({ width, height: 844 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    for (const button of [seat.locator('button'), keep, make]) expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(48)
  }
  await page.keyboard.press(TAB)
  await expect(make).toBeFocused()
  await page.keyboard.press('Enter')
  await page.keyboard.press('Enter')
  const pending = seat.getByRole('button', { name: 'Waiting for code' })
  await expect(pending).toBeDisabled()
  await expect.poll(() => requests).toBe(1)
  update()
  await expect(pending).toBeDisabled()
  seats[1] = { seat: 2, joined: false, code: null }
  await line.close()
  await expect(change).toBeEnabled()
  await expect(seat.locator('a, svg, .door-code')).toHaveCount(0)
  await enter(change)
  await enter(make)
  await expect.poll(() => requests).toBe(2)
  answer(replacement)
  const current = (code = replacement) => seat.evaluate((el, invite) =>
    el.querySelector('a')?.hash === '#' + invite && el.querySelector('.door-code')?.textContent === invite &&
    !location.href.includes(invite.split('.')[1]!) && !!el.querySelector('svg path'), ticket.roomId + '.' + code)
  await expect.poll(current).toBe(true)
  update()
  await page.reload()
  await expect.poll(current).toBe(true)
  for (const width of [320, 390, 768, 1366]) {
    await page.setViewportSize({ width, height: 844 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
  }
  const write = page.getByRole('button', { name: 'Write the sentence' })
  await enter(write)
  const draft = page.getByLabel('One sentence for tomorrow')
  await draft.fill('Watch the corner.')
  await enter(page.getByRole('button', { name: 'Change habit' }))
  await enter(write)
  await expect(draft).toHaveValue('Watch the corner.')
  await enter(page.getByText('Seat codes', { exact: true }))
  await expect.poll(current).toBe(true)
  const qr = () => seat.locator('svg path').getAttribute('d')
  const before = await qr()
  show({ ...writing, seats: [1, 2, 4] })
  await expect(page.getByText('Change habit')).toHaveCount(0)
  await expect(seat.getByText('Joined')).toBeVisible()
  await expect(seat.locator('a, svg, .door-code')).toHaveCount(0)
  await enter(change)
  await enter(make)
  await expect.poll(() => requests).toBe(3)
  const next = 'z'.repeat(22)
  answer(next)
  show({ ...writing, seats: [1, 4] })
  await expect.poll(() => current(next)).toBe(true)
  expect(!!before && await qr() !== before).toBe(true)
  await page.waitForTimeout(450)
  await enter(change)
  await expect(page.getByRole('dialog')).toBeVisible()
  away = true
  await line.close()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.locator('.doors')).toBeFocused()
  await expect(page.getByText('Trying to join again.')).toBeVisible()
  await expect(change).toBeDisabled()
  expect(requests).toBe(3)
})

test('a fresh invite takes the same seat after the phone is refused', async ({ page }) => {
  const old = 'o'.repeat(22)
  const next = 'p'.repeat(22)
  let replaced = false
  await page.route('**/solo/now', route => route.fulfill({ json: { address: null } }))
  await page.routeWebSocket('**/api/rooms/*/socket', socket => {
    let greeted = false
    socket.onMessage(data => {
      if (data === 'ping') return socket.send('pong')
      if (greeted) return
      greeted = true
      const msg = JSON.parse(String(data))
      if (msg.token === old) return socket.send(JSON.stringify({ type: 'refused', field: 'token',
        why: 'That key does not open this room.', fix: 'Ask for a new code.' }))
      if (msg.seatCode === replacement && !msg.token) replaced = true
      socket.send(JSON.stringify({ type: 'welcome', role: 2, token: replaced ? next : old }))
      socket.send(JSON.stringify({ type: 'view', view: { phase: 'waiting-for-coach' } }))
    })
  })
  await page.goto('/play')
  const invite = (code: string) => page.evaluate(hash => { location.hash = hash }, ticket.roomId + '.' + code)
  await invite(ticket.seatCodes[1]!)
  const waiting = page.getByText("Waiting for the coach's words.")
  await expect(waiting).toBeVisible()
  await page.waitForURL(url => !url.hash && url.searchParams.has('room'))
  await page.reload()
  await expect(page.getByText(/That key does not open/)).toBeVisible()
  await invite(replacement)
  await expect(waiting).toBeVisible()
  expect(replaced).toBe(true)
})
