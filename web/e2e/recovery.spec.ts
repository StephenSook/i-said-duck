import { expect, test, type Page, type WebSocketRoute } from '@playwright/test'
import { madeUp } from '../src/content.ts'
import type { PackedRoom } from '../src/local/pack.ts'
import { fits, lock, pick, press } from './help.ts'

test.use({ reducedMotion: 'reduce' })

test('Try again keeps the Together round opened from a link', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('link', { name: 'I Said Duck, first page' })).toBeVisible()
  const menu = page.getByRole('button', { name: 'Menu' })
  if (await menu.isVisible()) await menu.click()
  await page.getByRole('link', { name: 'Together', exact: true }).click()
  await page.getByLabel('One sentence for tomorrow').fill('Watch the corner.')
  await press(page, /Lock the words/)
  await pick(page, 'The corner')
  await lock(page).click()
  await press(page, 'Show it with 1 of 5')
  const arrow = page.getByLabel('Big screen').locator('[data-arrow="1"] path').first()
  const path = await arrow.getAttribute('d')
  expect(path).toBeTruthy()
  await page.evaluate(() => {
    const observe = ResizeObserver.prototype.observe
    ResizeObserver.prototype.observe = function (el, options) {
      if (!el.matches('.beside')) return observe.call(this, el, options)
      ResizeObserver.prototype.observe = observe
      throw Error('Test failure opening the last line')
    }
  })
  await press(page, 'Finish with these words')
  await press(page, 'Try again')
  await expect(arrow).toHaveAttribute('d', path!)
  await page.reload()
  await expect(arrow).toHaveAttribute('d', path!)
  await expect(page.getByLabel('Big screen')).toContainText('Watch the corner.')
})

const ticket = {
  madeUp: true, roomId: 'r'.repeat(22), coachToken: 'c'.repeat(22),
  screenCode: 's'.repeat(22), seatCodes: [1, 2, 3, 4, 5].map(n => String(n).repeat(22)),
}

test('Delete starts on Keep it and ignores a burst of keys', async ({ page }) => {
  await page.addInitScript(room => {
    localStorage.setItem('duck-saved-' + room, JSON.stringify({ madeUp: true, id: 'i'.repeat(22), deleteKey: 'd'.repeat(22) }))
  }, ticket.roomId)
  await page.goto('/coach?room=' + ticket.roomId)
  const remove = page.getByRole('button', { name: 'Delete this session' })
  await remove.press('Enter')
  const keep = page.getByRole('button', { name: 'Keep it' })
  await expect(keep).toBeFocused()
  await page.keyboard.press('Enter')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Space')
  await expect(keep).toBeFocused()
  await page.keyboard.press('Shift')
  await page.keyboard.press('Enter')
  await expect(remove).toBeFocused()
})

// Use the app's own made-up results. The saved rounds omit the habit that ships with the page.
async function reveal(page: Page) {
  await page.goto('/together')
  await page.getByLabel('One sentence for tomorrow').fill('Wait here.')
  await press(page, /Lock the words/)
  await press(page, 'Stay here')
  await lock(page).click()
  await press(page, 'Show it with 1 of 5')
  await press(page, 'Change the words')
  await page.getByLabel('New sentence').fill('Watch the corner.')
  await press(page, 'Try it on a similar round')
  await press(page, 'Stay here')
  await lock(page).click()
  await press(page, 'Show it with 1 of 5')
  await expect(page.getByRole('button', { name: 'Put both side by side' })).toBeVisible()
  const room: PackedRoom = await page.evaluate(() => JSON.parse(sessionStorage['duck-together']).room)
  const habit = madeUp.habits.find(h => h.id === room.habitId)!
  const [before, now] = room.shown.map(round => ({ ...round, habit }))
  return { phase: 'revealed', now, before, control: null }
}

async function join(page: Page, role: 'coach' | 'screen' | 1, view: Awaited<ReturnType<typeof reveal>>) {
  let socket!: WebSocketRoute
  await page.routeWebSocket('**/api/rooms/*/socket', ws => {
    socket = ws
    ws.onMessage(message => {
      if (message === 'ping') return ws.send('pong')
      if (JSON.parse(String(message)).type !== 'hello') return
      ws.send(JSON.stringify({ type: 'welcome', role, token: 't'.repeat(22) }))
      ws.send(JSON.stringify({ type: 'view', view }))
    })
  })
  if (role === 'coach') {
    await page.route('**/api/rooms', route => route.fulfill({ status: 201, json: ticket }))
    await page.goto('/coach')
  } else {
    const screen = role === 'screen'
    await page.goto((screen ? '/screen#' : '/play#') + ticket.roomId + '.' + (screen ? ticket.screenCode : ticket.seatCodes[0]))
    if (!screen) await press(page, 'Show it on this phone')
  }
  const retained = async () => {
    await expect(page.locator('main')).toContainText('Watch the corner.')
    await expect(page.locator('[data-arrow="1"][data-hold]')).toBeVisible()
  }
  await retained()
  return async () => {
    await socket.close({ code: 4004 })
    await expect(page.getByText('This room has closed.', { exact: true })).toHaveCount(1)
    await retained()
  }
}

test('a closed room keeps the result on all three screens and offers only working actions', async ({ context, page }) => {
  const view = await reveal(page)
  const close = await join(page, 'coach', view)
  await expect(page.getByRole('button', { name: 'Finish with these words' })).toBeEnabled()
  for (const role of [1, 'screen'] as const) {
    const tab = await context.newPage()
    const end = await join(tab, role, view)
    await end()
    const opened = context.waitForEvent('page')
    await tab.getByRole('link', { name: 'Try another code in a new tab' }).click()
    const form = await opened
    await expect(form).toHaveURL(role === 1 ? /\/play$/ : /\/screen$/)
    await expect(form.getByLabel(/Type the code/)).toBeEditable()
    await expect(tab.locator('[data-arrow="1"][data-hold]')).toBeVisible()
    await form.close()
    await tab.close()
  }
  await close()
  const work = page.getByRole('button', { name: /Write the last line|Finish with these words|Change the words/ })
  await expect.soft(work).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Open a new room' })).toBeEnabled()
  await press(page, 'Put both side by side')
  await expect(page.getByRole('heading', { name: 'First words' })).toBeVisible()
  await expect(work).toHaveCount(0)
  for (const width of [320, 390, 768, 1366]) {
    await page.setViewportSize({ width, height: 844 })
    await fits(page)
  }
})

test('closing during the last line returns the coach to the result', async ({ page }) => {
  const view = await reveal(page)
  const close = await join(page, 'coach', view)
  await press(page, 'Finish with these words')
  const card = page.getByRole('button', { name: 'Make the card' })
  await expect(card).toBeVisible()
  await close()
  await expect(card).toHaveCount(0)
})
