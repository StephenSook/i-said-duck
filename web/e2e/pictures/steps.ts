import { expect, type Locator, type Page, type WebSocketRoute } from '@playwright/test'
import { madeUp } from '../../src/content.ts'
import { tsImport } from 'tsx/esm/api'
import { draw, enter, finish, lock, openTabs, pick, press, sayWhy } from '../help.ts'
import { both } from '../shots.ts'
import { solo, words } from '../walk.ts'
import { seats } from './list.ts'

// The host imports JSON through a workspace package. Load it the same way as the build scripts.
const { createHost }: typeof import('../../src/local/host.ts') = await tsImport('../../src/local/host.ts', import.meta.url)

export type Take = (page: Page, name: string, sign: Locator, maps?: number) => Promise<void>
const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
const start = 'Draw what you would do'
const again = 'Try it on a similar round'
const compare = 'Put both side by side'
const write = 'Write the last line'
const sentence = (p: Page) => p.getByLabel('One sentence for tomorrow')
export const bigger = (p: Page) => p.addStyleTag({ content: 'html { font-size: 200% !important }' })

async function card(p: Page, take: Take, prefix = '') {
  await take(p, prefix ? prefix + 'card' : 'Card', p.locator('.print'))
  await p.emulateMedia({ media: 'print' })
  await take(p, prefix ? prefix + 'print' : 'Print', p.locator('.print'))
  await p.emulateMedia({ media: 'screen' })
}

export async function alone(p: Page, take: Take) {
  await take(p, 'Example', await both(p), 2)
  await press(p, 'Try it yourself')
  const menu = button(p, 'Menu')
  if (await menu.isVisible()) {
    await menu.click()
    await take(p, 'Navigation', p.locator('dialog.menu'))
    await press(p, 'Close')
  } else {
    const nav = p.getByRole('navigation', { name: 'Main' })
    await nav.getByRole('link').first().focus()
    await take(p, 'Navigation', nav, 1)
  }
  await press(p, 'Use my words')
  await take(p, 'Own words', p.locator('textarea'), 1)
  await p.locator('textarea').fill('')
  await press(p, start)
  await take(p, 'Empty sentence', p.getByRole('alert'), 1)
  await p.evaluate(() => sessionStorage.clear())
  await p.goto('/')
  await bigger(p)
  await take(p, 'Big text', button(p, start), 1)

  let round = 'First'
  await solo(p, async target => {
    if (await target.evaluate(e => e.matches('input'))) return target.click()
    const action = await target.textContent()
    if (action === start) await take(p, 'Pondside', target, 1)
    if (action === again) await take(p, 'New words', p.getByLabel('New sentence'))
    if (action === 'Finish with these words') await take(p, 'Compare', target, 2)
    if (action === 'Make the card') await take(p, 'Last line', target)
    await enter(target)
  }, async () => {
    for (const n of seats) {
      const heading = p.getByRole('heading', { name: 'Seat ' + n + ' of 5' })
      await take(p, round + ' seat ' + n, heading, 1)
      if (round === 'First' && n === 1) {
        await draw(p, 0, 0.6)
        await lock(p).click()
        await take(p, 'Refused arrow', p.getByRole('alert').filter({ hasText: /too short/ }), 1)
      }
      await pick(p, { index: n })
      if (round === 'First' && n === 1) {
        const edit = p.getByText('Edit the route')
        await edit.click()
        await take(p, 'Edit route', button(p, 'Add point'), 1)
        await edit.click()
      }
      await enter(lock(p))
    }
    await enter(button(p, 'Skip'))
    await take(p, round + ' reveal', button(p, round === 'First' ? 'Change the words' : compare), 1)
    if (round === 'First') {
      const details = p.locator('.reveal-said summary')
      for (const summary of await details.all()) await enter(summary)
      await take(p, 'Plan details', p.locator('.reveal-said details[open]'), 1)
      for (const summary of await details.all()) await enter(summary)
      await press(p, 'Where the player stood')
      await take(p, 'Player positions', p.locator('[data-stood-note]'), 1)
      await press(p, 'Play it back')
      await take(p, 'Replay', button(p, 'Show all arrows'), 1)
      await press(p, 'Show all arrows')
      await press(p, 'I read it differently')
      await take(p, 'Coach reading', button(p, 'Use my reading'), 1)
      await press(p, 'Cancel')
      round = 'Next'
    }
  })
  await card(p, take)
  await enter(p.getByText('Sentences tried here', { exact: true }))
  await take(p, 'Sentences', p.getByLabel('Keep these on this computer'))
  await p.goto('/?habit=kettles-rooftops-defence-alarmbot')
  await take(p, 'Rooftops', p.locator('.note').filter({ hasText: 'Kettles' }), 1)
  await press(p, start)
  await pick(p, 'Roof hatch')
  await take(p, 'Roof drawing', p.locator('[data-arrow]'), 1)
  await lock(p).click()
  await press(p, 'Show it with 1 of 5')
  await take(p, 'One answer', p.locator('.reveal'), 1)
  await p.goto('/?habit=teapots-courtyard-defence-turret')
  await p.getByLabel('Pass between five players').check()
  await take(p, 'Courtyard', button(p, start), 1)
  await press(p, start)
  for (const n of seats) {
    await p.getByRole('heading', { name: 'Seat ' + n + ' of 5' }).waitFor()
    await press(p, 'Stay here')
    await lock(p).click()
  }
  await take(p, 'Ready', button(p, 'Show all five'))
  await press(p, 'Show all five')
  await take(p, 'Nobody moved', button(p, 'Table view'), 1)
  await press(p, 'Table view')
  await take(p, 'Courtyard table', p.locator('main canvas:visible, .reveal-more svg.map:visible'), 1)
}

export async function together(p: Page, take: Take) {
  await p.goto('/together')
  await take(p, 'Pass the laptop', sentence(p), 1)
  await sentence(p).fill('Wait here.')
  await press(p, /Lock the words/)
  await take(p, 'Pass drawing', lock(p), 1)
  await pick(p, 'The corner')
  await lock(p).click()
  await take(p, 'Pass reason', p.getByText(/Which word/))
  await button(p, 'Wait').click()
  await take(p, 'Pass word', p.locator('button.word[aria-pressed=true]').filter({ hasText: 'Wait' }))
  await press(p, 'I chose this')
  await take(p, 'Pass guess', button(p, 'Skip'), 1)
  await press(p, 'Skip')
  await take(p, 'Pass locked', p.getByRole('heading', { name: 'Locked in', exact: true }))
  await p.reload()
  await take(p, 'Pass again', p.getByText('Pass to the next seat'))
  await press(p, 'Seat 2')
  await press(p, 'Give it to the coach')
  await take(p, 'Give to coach', button(p, 'Back to seat 2'))
  await press(p, 'Show it with 1 of 5')
  await take(p, 'Pass reveal', p.getByLabel('Big screen').locator('[data-arrow]'), 1)
  await press(p, 'Start over')
  await press(p, 'Show coach and player side by side')
  await take(p, 'Side by side', p.getByLabel('Big screen'), 1)
  await press(p, /Lock the words/)
  for (const round of ['Shared', 'Retry']) {
    // The selected phone stays selected between rounds.
    for (const seat of seats) {
      const choose = p.getByRole('button', { name: 'Seat ' + seat })
      await lock(p).waitFor()
      if (await choose.getAttribute('aria-pressed') !== 'true') await choose.click()
      await take(p, round + ' seat ' + seat, p.getByLabel('Phone, seat ' + seat), 2)
      await pick(p, { index: seat })
      await enter(lock(p))
      if (seat !== 5) await expect(choose).toHaveAttribute('data-done', 'true')
    }
    const first = round === 'Shared'
    await expect(p.getByLabel('Big screen').locator('[data-arrow]')).toHaveCount(5)
    await take(p, first ? 'Shared reveal' : 'Shared retry result', button(p, first ? 'Change the words' : compare), 1)
    if (first) {
      await press(p, 'Change the words')
      await take(p, 'Shared rewrite', p.getByLabel('New sentence'))
      await press(p, again)
    }
  }
  await press(p, compare)
  await take(p, 'Shared compare', button(p, 'Finish with these words'), 2)
  await press(p, 'Finish with these words')
  await take(p, 'Shared last line', button(p, 'Make the card'))
  await finish(p)
  await card(p, take, 'Shared ')
}

export async function room(page: Page, take: Take) {
  const context = page.context()
  // Use the live pages, with the app's own practice host answering their sockets.
  const ticket = {
    madeUp: true, roomId: 'r'.repeat(22), coachToken: 'c'.repeat(22),
    screenCode: 's'.repeat(22), seatCodes: seats.map(n => String(n).repeat(22)),
  }
  const sockets = new Map<string, WebSocketRoute>()
  const now = await page.evaluate(() => Date.now())
  const host = createHost({
    ticket, content: madeUp, clock: () => now,
    tell: (id, msg) => sockets.get(id)?.send(JSON.stringify(msg)),
  })
  await context.route('**/api/rooms', r => r.fulfill({ status: 201, json: ticket }), { times: 1 })
  await context.routeWebSocket('**/api/rooms/*/socket', socket => {
    const id = crypto.randomUUID()
    sockets.set(id, socket)
    socket.onMessage(raw => raw === 'ping' ? socket.send('pong') : host.hear(id, JSON.parse(String(raw))))
    socket.onClose(() => { host.leave(id); sockets.delete(id) })
  })
  const { coach, players, big, faults } = await openTabs(context)
  await expect(coach.locator('.doors[data-live=true] .door-taken')).toHaveCount(5)
  const player = players[0]!
  await take(coach, 'Coach lobby', coach.locator('.door-taken'))
  await take(player, 'Player lobby', player.getByRole('heading', { name: 'You are seat 1' }))
  await take(big!, 'Screen lobby', big!.getByText('5 of 5 are here.'))
  await press(coach, 'Write the sentence')
  await take(coach, 'Coach writes', sentence(coach), 1)
  await take(big!, 'Screen waits', big!.getByText("Waiting for the coach's words."))
  const codes = coach.getByText('Seat codes', { exact: true })
  await enter(codes)
  await take(coach, 'Seat codes', coach.locator('details[open] .doors'), 1)
  await enter(codes)
  await sentence(coach).fill('???')
  await press(coach, /Lock the words/)
  await take(coach, 'Rejected words', coach.getByRole('alert'), 1)
  await sentence(coach).fill(words)
  await press(coach, /Lock the words/)
  await take(coach, 'Coach waits', coach.getByRole('heading', { name: '0 of 5 locked' }))
  await take(big!, 'Screen drawing', big!.locator('.big-draw'), 1)
  await take(player, 'Player draws', lock(player), 1)
  for (const round of [1, 2]) {
    for (const [i, p] of players.entries()) {
      await pick(p, i < 2 ? 'The corner' : 'Low road')
      if (i === 1) await p.getByLabel(/Use an ability/).selectOption('Drone')
      if (round === 1 && i === 0) {
        await context.setOffline(true)
        try { await take(p, 'Offline arrow', p.getByText(/You are offline/), 1) }
        finally { await context.setOffline(false) }
        await lock(p).click()
        await take(p, 'Reason', p.getByText(/Which word/))
        await button(p, 'clear').click()
        await press(p, 'I took it this way')
        await take(p, 'Guess', button(p, 'Skip'), 1)
        await press(p, 'Skip')
        await take(p, 'Locked', p.getByRole('heading', { name: 'Locked in', exact: true }), 1)
      } else {
        await lock(p).click()
        await sayWhy(p, 'clear')
      }
    }
    if (round === 1) await take(coach, 'All locked', button(coach, 'Show all five'))
    await press(coach, 'Show all five')
    if (round === 2) break
    await take(coach, 'Coach reveal', button(coach, 'Change the words'), 1)
    await take(big!, 'Screen reveal', big!.locator('.reveal'), 1)
    await take(player, 'Look up', button(player, 'Show it on this phone'))
    await press(player, 'Show it on this phone')
    await take(player, 'Player reveal', player.locator('.reveal'), 1)
    await press(coach, 'Change the words')
    await take(coach, 'Coach rewrite', coach.getByLabel('New sentence'))
    await take(player, 'Player waits', player.getByText("Waiting for the coach's words."))
    await coach.getByLabel('New sentence').fill('Seat 2, clear the alarm box.')
    await press(coach, again)
  }
  await take(coach, 'Coach retry', button(coach, compare), 1)
  await press(coach, compare)
  await take(coach, 'Coach compare', button(coach, write), 2)
  await press(coach, write)
  await take(coach, 'Coach last line', button(coach, 'Make the card'))
  await finish(coach)
  await take(player, 'Player line', player.getByText('Seat 1, your line'))
  await take(big!, 'Screen line', big!.locator('.last-look'))
  await card(coach, take, 'Coach ')
  expect(faults).toEqual([])
}
