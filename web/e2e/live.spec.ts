import { expect, test, type BrowserContext, type Page, type WebSocketRoute } from '@playwright/test'
import { soloFiles } from '../src/habits/testing.ts'
import { names } from '../src/source/read.ts'
import { enter, finish, fits, lock, openTabs, pick, press, sayIt, whole } from './help.ts'
import { liveRound, savedSession, words } from './walk.ts'

const liveURL = process.env.LIVE_URL
// Live invites and room keys must stay out of trace files.
test.use({ trace: 'off' })
test.skip(!liveURL, 'Run pnpm e2e:live. It starts the room server on this computer.')

// Copy the tab's seat key, then drop only the copy's connection.
async function secondTab(page: Page) {
  const popup = page.waitForEvent('popup')
  await page.evaluate(() => { window.open('about:blank') })
  const tab = await popup
  let wire!: WebSocketRoute
  let away = false
  await tab.routeWebSocket('**/api/rooms/*/socket', socket => {
    if (away) return socket.close()
    wire = socket
    socket.connectToServer()
  })
  await tab.goto(page.url())
  return {
    tab,
    async drop() {
      away = true
      await wire.close()
      await expect(tab.getByText('Trying to join again.')).toBeVisible()
    },
    back() { away = false },
  }
}

async function revealedRoom(context: BrowserContext) {
  const { coach, players, big, faults } = await openTabs(context)
  await expect(coach).toHaveURL(/\/coach\?room=[\w-]{22}$/)
  await expect(coach.locator('fieldset .source-tag')).toHaveText('Counted in made-up rounds')
  await press(coach, 'Write the sentence')
  await expect(coach.locator('main .source-tag')).toHaveText(['Counted in made-up rounds', 'Counted in made-up rounds'])
  await coach.getByLabel('One sentence for tomorrow').fill(words)
  await press(coach, /Lock the words/)
  await Promise.all(players.map(async phone => {
    await press(phone, 'Stay here')
    await lock(phone).click()
  }))
  await press(coach, 'Show all five')
  await expect(coach.locator('h1')).toHaveText('Nobody moved.')
  return { coach, players, big: big!, faults }
}

test.describe('live ways back', () => {
  test.use({ reducedMotion: 'reduce' })

  test('both pages retry before joining and keep their place on reload after two failures', async ({ context, page }) => {
    const coach = await context.newPage()
    const calls: string[] = []
    await context.route('**/solo/now', route => { calls.push('check'); return route.abort() })
    coach.on('request', request => { if (request.method() === 'POST' && request.url().endsWith('/api/rooms')) calls.push('open') })
    page.on('websocket', () => calls.push('join'))
    await coach.goto('/coach')
    await expect(coach.locator('.doors a')).toHaveCount(6)
    await page.goto((await coach.locator('.doors a').first().getAttribute('href'))!)
    await expect(page).toHaveURL(/\/play\?room=[\w-]{22}$/)
    expect(calls).toEqual(['check', 'check', 'open', 'check', 'check', 'join'])
    await context.unroute('**/solo/now')
    await coach.reload()
    await expect(coach.getByLabel('Seat 1 joined')).toBeVisible()
    await page.reload()
    await expect(page.getByRole('heading', { name: 'You are seat 1' })).toBeVisible()
  })

  test('coach and player close their tabs and return to a full room', async ({ context }) => {
    const { coach } = await openTabs(context, { seats: 0, big: false })
    const address = coach.url()
    const doors = await coach.locator('.doors a').evaluateAll(all => all.map(a => (a as HTMLAnchorElement).href))
    const open = async (url: string) => {
      const tab = await context.newPage()
      await tab.goto(url)
      return tab
    }
    const tabs = await Promise.all(doors.map(open))
    await expect(tabs[5]!.getByText('5 of 5 are here.')).toBeVisible()
    await sayIt(coach, words)
    await expect(lock(tabs[1]!)).toBeVisible()
    await expect(coach.getByText('0 of 5 locked')).toBeVisible()
    await Promise.all([coach.close(), tabs[1]!.close(), tabs[5]!.close()])
    const phone = await open(doors[1]!)
    await expect.soft(phone.getByRole('heading', { name: 'Seat 2' })).toBeVisible()
    const screen = await open(doors[5]!)
    await expect(screen.locator('h1')).toContainText(words)
    const back = await open(address)
    await expect.soft(back.getByText('0 of 5 locked')).toBeVisible()
    const choice = await open('/coach')
    await expect(choice.getByRole('button', { name: 'Open a new room' })).toBeVisible()
    await enter(choice.getByRole('button', { name: 'Go back to your room' }))
    await press(phone, 'Stay here')
    await lock(phone).click()
    for (const page of [back, choice]) await expect(page.getByText('1 of 5 locked')).toBeVisible()
  })

  test('the big screen turns away a player before joining', async ({ context, page }) => {
    const { coach } = await openTabs(context, { seats: 0, big: false })
    const door = (await coach.locator('.doors a').first().getAttribute('href'))!
    await page.goto('/screen')
    let joined = false
    page.on('websocket', () => { joined = true })
    await page.getByRole('textbox').fill(door)
    await press(page, 'Take my seat')
    await expect(page.getByRole('alert')).toContainText('big screen')
    expect(joined).toBe(false)
    const phone = await context.newPage()
    await phone.goto(door)
    await expect(phone.getByRole('heading', { name: 'You are seat 1' })).toBeVisible()
  })

  test('a returning coach reveals unknown seats one at a time', async ({ context, page }) => {
    const { coach } = await openTabs(context, { seats: 1, big: false })
    await expect(coach.getByLabel('Seat 1 joined')).toBeVisible()
    await press(coach, 'Write the sentence')
    await expect(coach.getByRole('textbox')).toBeVisible()
    await coach.close()
    await page.goto('/coach')
    await enter(page.getByRole('button', { name: 'Go back to your room' }))
    // While she writes, the room says who is in and what she can still pick.
    await expect(page.getByRole('button', { name: 'Change habit' })).toBeVisible()
    await enter(page.getByText('Seat codes', { exact: true }))
    await expect(page.getByLabel('Seat 1 joined')).toBeVisible()
    const seats = page.locator('.doors li:not(:last-child)')
    await expect(seats.getByRole('link')).toHaveCount(4)
    // Once the round is on, it does not. The page shows only what it knew before.
    await page.getByRole('textbox').fill('Wait by the door.')
    await press(page, /Lock the words/)
    await expect(page.getByText('0 of 5 locked')).toBeVisible()
    await page.reload()
    await expect(page.getByText('0 of 5 locked')).toBeVisible()
    await enter(page.getByText('Seat codes', { exact: true }))
    await expect(page.getByLabel('Seat 1 joined before')).toBeVisible()
    await expect(page.getByText('May be taken')).toHaveCount(4)
    await expect(seats.locator('a, svg')).toHaveCount(0)
    for (const width of [320, 390, 768, 1366]) {
      await page.setViewportSize({ width, height: 844 })
      await fits(page)
    }
    await enter(seats.nth(1).getByRole('button', { name: 'Show it anyway' }))
    await expect(seats.getByRole('link')).toHaveAccessibleName('Open seat 2 in a new tab')
    await expect(seats.locator('svg')).toHaveCount(1)
  })

  test('the coach changes a habit and cancels a waiting sentence', async ({ context }) => {
    const { coach, players } = await openTabs(context, { seats: 1, big: false })
    await press(coach, 'Write the sentence')
    await expect(coach.getByRole('textbox')).toBeVisible()
    const { tab } = await secondTab(coach)
    await tab.getByRole('textbox').fill('Wait by the door.')
    await enter(coach.getByRole('button', { name: 'Change habit' }))
    await coach.getByRole('radio').nth(1).check()
    await press(coach, 'Write the sentence')
    await expect(tab.getByText('The round changed.')).toBeVisible()
    const send = tab.getByRole('button', { name: /Lock the words/ })
    await expect(send).toBeDisabled()
    await enter(tab.getByRole('button', { name: 'I checked it' }))
    await expect(send).toBeEnabled()
    await expect(tab.getByRole('textbox')).toHaveValue('')
    await tab.close()
    await press(coach, 'Use an example')
    const copy = await secondTab(coach)
    await expect(copy.tab.getByRole('textbox')).not.toHaveValue('')
    await copy.drop()
    const lockWords = copy.tab.getByRole('button', { name: /Lock the words/ })
    await enter(lockWords)
    await expect(lockWords).toBeFocused()
    await expect(lockWords).toBeDisabled()
    await expect(copy.tab.getByRole('textbox')).toBeDisabled()
    await expect(copy.tab.getByRole('checkbox').first()).toBeDisabled()
    await enter(copy.tab.getByRole('button', { name: 'Edit the words' }))
    await copy.tab.getByRole('textbox').fill('Wait here.')
    copy.back()
    await expect(copy.tab.getByText(/Trying to join/)).toHaveCount(0, { timeout: 15_000 })
    await press(copy.tab, /Lock the words/)
    await expect(players[0]!.getByText('"Wait here."')).toBeVisible()
    await expect(copy.tab.getByText('Change habit')).toHaveCount(0)
  })

  test('a waiting habit stays selected until the room answers', async ({ context }) => {
    const { coach } = await openTabs(context, { seats: 0, big: false })
    const copy = await secondTab(coach)
    const choice = copy.tab.getByRole('radio').nth(1)
    await choice.check()
    await copy.drop()
    const write = copy.tab.getByRole('button', { name: 'Write the sentence' })
    await enter(write)
    await expect(write).toBeFocused()
    await expect(choice).toBeChecked()
    await expect(copy.tab.getByRole('radio').first()).toBeDisabled()
    copy.back()
    await expect(copy.tab.getByLabel('One sentence for tomorrow')).toBeEnabled({ timeout: 20_000 })
  })

  test('a waiting rewrite freezes the whole form and can be taken back', async ({ context }) => {
    const { coach } = await revealedRoom(context)
    const copy = await secondTab(coach)
    await press(copy.tab, 'Change the words')
    const text = copy.tab.getByLabel('New sentence')
    await text.fill('Wait at the gate.')
    await copy.drop()
    const send = copy.tab.getByRole('button', { name: 'Try it on a similar round' })
    await enter(send)
    await expect(send).toBeFocused()
    await expect(text).toBeDisabled()
    await expect(copy.tab.getByRole('checkbox').first()).toBeDisabled()
    await expect(copy.tab.getByRole('button', { name: 'Go back' })).toBeDisabled()
    await enter(copy.tab.getByRole('button', { name: 'Edit the words' }))
    await expect(text).toBeEditable()
    await expect(text).toHaveValue('Wait at the gate.')
    copy.back()
  })

  test('leaving a rewrite keeps the reveal and the card offers other habits', async ({ context }) => {
    const { coach, big } = await revealedRoom(context)
    await press(coach, 'Change the words')
    await expect(coach.getByLabel('New sentence')).toBeVisible()
    await expect(big.locator('h1')).toHaveText('Nobody moved.')
    for (const width of [320, 390, 768, 1366]) {
      await coach.setViewportSize({ width, height: 844 })
      await fits(coach)
    }
    await enter(coach.getByRole('button', { name: 'Go back' }))
    await press(coach, 'Finish with these words')
    await finish(coach)
    await expect(coach.getByRole('link', { name: 'Browse other habits' })).toHaveAttribute('href', '/habits')
    const fresh = await context.newPage()
    await fresh.goto('/coach')
    await press(fresh, 'Go back to your room')
    await expect(fresh.locator('.result-card')).toBeVisible()
    await expect(fresh.getByRole('button', { name: 'Save for someone new' })).toBeVisible()
    await press(fresh, 'Open a new room')
    await expect(fresh.locator('.doors a')).toHaveCount(6)
  })

  test('a rewrite survives a lost seal and the other tab waits for review', async ({ context, page }) => {
    const { coach } = await revealedRoom(context)
    let dropped = false
    await page.routeWebSocket('**/api/rooms/*/socket', socket => {
      const server = socket.connectToServer()
      socket.onMessage(data => {
        if (data !== 'ping' && JSON.parse(String(data)).type === 'seal') dropped = true
        else server.send(data)
      })
    })
    await page.goto(coach.url())
    for (const tab of [coach, page]) await press(tab, 'Change the words')
    const text = 'Wait for me to check the door.'
    await page.getByLabel('New sentence').fill(text)
    const goal = page.getByRole('checkbox').nth(1)
    const picked = !await goal.isChecked()
    await goal.setChecked(picked)
    await press(page, 'Try it on a similar round')
    await expect.poll(() => dropped).toBe(true)
    await expect(coach.getByText('The round changed.')).toBeVisible()
    await expect(coach.getByRole('button', { name: 'Try it on a similar round' })).toBeDisabled()
    await expect(page.getByText('The round changed.')).toHaveCount(0)
    await page.reload()
    await expect(page.getByLabel('New sentence')).toHaveValue(text)
    await expect(goal).toBeChecked({ checked: picked })
  })

  test('a lost save reply can be retried after reload and the key can delete the session', async ({ context }) => {
    const coach = await finishedRoom(context)
    await coach.route('**/api/sessions', async route => {
      expect((await route.fetch()).ok()).toBe(true)
      await route.abort()
    }, { times: 1 })
    await press(coach, 'Save for someone new')
    await expect(coach.getByText('Check your connection.', { exact: true })).toBeVisible()
    await coach.reload()
    await expect(coach.locator('.result-card')).toBeVisible()
    await press(coach, 'Save for someone new')
    await expect(coach.getByRole('button', { name: 'Delete this session' })).toBeVisible()
    expect(await coach.evaluate(() => !localStorage['duck-live-coach'] && !sessionStorage['duck-live-coach'])).toBe(true)
    await coach.reload()
    await press(coach, 'Delete this session')
    await press(coach, 'Yes, delete it')
    await expect(coach.getByText('This session is gone. The link no longer works.')).toBeVisible()
  })

  // With match files on the pages, a closed room leaves the page at once. The server closes the room before its reply, so a new box comes up while the delete is on its way.
  for (const ends of ['well', 'badly', 'well, and a second one badly']) test('a slow delete that ends ' + ends + " is told right on the closed room's page", async ({ context }) => {
    await context.clock.install({ time: Date.UTC(2026, 11, 20) }) // the pages take no match files after their last day
    await context.route('**/solo/now', route => route.fulfill({ json: { address: '/solo/v1/' } }))
    const files = soloFiles(true)
    for (const key of Object.keys(names) as (keyof typeof names)[]) {
      await context.route('**/solo/v1/' + names[key] + '.json', route => route.fulfill({
        body: JSON.stringify(files[key]).replaceAll('"madeUp":true', '"madeUp":false'), contentType: 'application/json', headers: { 'X-Season-Version': 'v1' },
      }))
    }
    const coach = await finishedRoom(context)
    await expect(coach.locator('footer')).toContainText('Match data')
    await press(coach, 'Save for someone new')
    const box = coach.getByRole('region', { name: 'Save for someone new' })
    const gone = box.getByText('This session is gone. The link no longer works.')
    const failed = box.getByText('The link may still work. Try deleting it again.')
    const remove = async () => { await press(coach, 'Delete this session'); await press(coach, 'Yes, delete it') }
    await expect(coach.getByRole('button', { name: 'Delete this session' })).toBeVisible()
    let tries = 0
    let second = () => {}
    const secondCame = new Promise<void>(resolve => { second = resolve })
    await context.route('**/api/sessions/**', async route => {
      if (++tries === 2 && ends.includes('second')) {
        second()
        await expect(gone).toBeVisible()
        return route.abort()
      }
      const response = await route.fetch()
      if (tries > 1) return route.fulfill({ response })
      await expect(coach.getByText('This room has closed.')).toBeVisible()
      await expect(coach.locator('.result-card')).toHaveCount(0)
      if (ends === 'badly') {
        await press(coach, 'Copy the link')
        await expect(box.getByRole('status')).toHaveCount(1)
        return route.abort()
      }
      if (ends.includes('second')) { await remove(); await secondCame }
      return route.fulfill({ response })
    })
    await remove()
    if (ends === 'badly') {
      await expect(failed).toBeVisible()
      await remove()
    }
    await expect(gone).toBeVisible()
    if (ends.includes('second')) {
      await expect.poll(() => tries).toBe(2)
      await coach.waitForTimeout(500)
    }
    await expect(gone).toBeVisible()
    await expect(failed).toHaveCount(0)
    await expect(box.getByRole('link')).toHaveCount(0)
  })

  test('an unfinished drawing gives way to the arrow locked elsewhere', async ({ context }) => {
    const { coach, players } = await openTabs(context, { seats: 1, big: false })
    await sayIt(coach, words)
    const phone = players[0]!
    const { tab } = await secondTab(phone)
    await pick(tab, { index: 1 })
    await press(phone, 'Stay here')
    await lock(phone).click()
    await expect(tab.getByRole('alert')).toContainText('Another tab')
    await expect(tab.getByRole('img', { name: 'Your own arrow' })).toBeVisible()
    await expect(tab.getByRole('heading', { name: /Which word/ })).toBeVisible()
    await expect(phone.getByRole('alert')).toHaveCount(0)
  })
})

test.describe('late phones', () => {
  test.use({ reducedMotion: 'reduce' })

  test('seat 3 returns after the card and gets the same skip line', async ({ context }) => {
    const { coach, players, big } = await openTabs(context)
    await expect(coach).toHaveURL(/\/coach\?room=[\w-]{22}$/)
    await sayIt(coach, words)
    const phone = players[2]!
    for (const page of players) {
      if (page === phone) {
        await pick(page, 'Far shed')
        await page.getByLabel(/Use an ability/).selectOption('Drone')
      } else await press(page, 'Stay here')
      await lock(page).click()
    }
    await press(coach, 'Show all five')
    await expect(phone.getByRole('heading', { name: 'Look up' })).toBeVisible()
    const url = phone.url()
    await phone.goto('about:blank')
    // The drone ends past the spot, so our reader does not count it. The coach does.
    await press(coach, 'I read it differently')
    await coach.getByLabel('One seat').check()
    await coach.getByRole('radio', { name: 'Seat 3' }).check()
    await press(coach, 'Use my reading')
    await expect(coach.getByRole('button', { name: 'Use our reading' })).toBeEnabled()
    await press(coach, 'Write the last line')
    await expect(coach.getByLabel('Who checks it?')).toHaveValue('Seat 3')
    await press(coach, 'Make the card')
    const shared = big!.locator('.last-look .big-words')
    await expect(shared).toContainText('Skip this check unless you see it.')
    const line = await shared.innerText()
    await expect(coach.locator('.result-card').getByText(line, { exact: true })).toBeVisible()
    await phone.goto(url)
    await expect(phone.locator('h1')).toHaveText(line)
    await expect(phone.locator('main')).not.toContainText('with a drone')
  })

  test('a word still waiting at reveal is not counted and the player is told once', async ({ context }) => {
    const { coach, players } = await openTabs(context, { big: false })
    await sayIt(coach, words)
    await Promise.all(players.map(async phone => {
      await press(phone, 'Stay here')
      await lock(phone).click()
    }))
    await expect(players[0]!.getByText(/Which word/)).toBeVisible()
    const copy = await secondTab(players[0]!)
    const phone = copy.tab
    await expect(phone.getByText(/Which word/)).toBeVisible()
    await copy.drop()
    await phone.locator('button.word').first().click()
    await press(phone, 'Sure')
    const send = phone.getByRole('button', { name: 'I chose this' })
    await enter(send)
    await expect(send).toBeFocused()
    await expect(phone.locator('button.word').nth(1)).toBeDisabled()
    await expect(phone.getByRole('button', { name: 'Guessing' })).toBeDisabled()
    await expect(phone.getByRole('status').filter({ hasText: 'Your word is kept' })).toHaveCount(1)
    await press(coach, 'Show all five')
    await expect(coach.locator('h1')).toHaveText('Nobody moved.')
    copy.back()
    const late = phone.getByRole('alert')
    await expect(late).toHaveText(/word came too late.*not counted/, { timeout: 20_000 })
    await press(phone, 'Show it on this phone')
    await expect(late).toHaveCount(1)
    await expect(phone.getByText(/Your word is kept/)).toHaveCount(0)
  })

  test('an old lock in another tab does not mark the second answer late', async ({ context }) => {
    test.setTimeout(90_000)
    const { coach, players } = await openTabs(context)
    await sayIt(coach, words)
    const copy = await secondTab(players[0]!)
    await press(copy.tab, 'Stay here')
    await copy.drop()
    await enter(lock(copy.tab))
    await expect(copy.tab.getByText(/has not been sent yet/)).toBeVisible()
    for (const round of [1, 2]) {
      if (round === 2) {
        await press(coach, 'Change the words')
        await press(coach, 'Try it on a similar round')
      }
      await Promise.all(players.map(async phone => {
        await press(phone, 'Stay here')
        await lock(phone).click()
      }))
      await press(coach, 'Show all five')
    }
    await press(coach, 'Put both side by side')
    await press(coach, 'Finish with these words')
    await finish(coach)
    const line = 'Seat 1, your line'
    await expect(players[0]!.getByText(line)).toBeVisible()
    copy.back()
    await expect(copy.tab.getByText(line)).toBeVisible({ timeout: 20_000 })
    await expect(copy.tab.getByRole('alert')).toHaveText('We could not confirm your arrow. Ask the coach if it counted.')
    await copy.tab.reload()
    await expect(copy.tab.getByText(line)).toBeVisible()
    await expect(copy.tab.getByRole('alert')).toHaveText('We could not confirm your arrow. Ask the coach if it counted.')
  })

  test('a late lock stays visible through the reveal and reload until the next round', async ({ context, browser }) => {
    test.setTimeout(90_000)
    const { coach, players } = await openTabs(context, { seats: 1, big: false })
    const phone = await browser.newPage({ viewport: { width: 320, height: 844 }, reducedMotion: 'reduce' })
    try {
      let wire!: WebSocketRoute
      await phone.routeWebSocket('**/api/rooms/*/socket', socket => {
        wire = socket
        socket.connectToServer()
      })
      await phone.goto((await coach.locator('.doors a').first().getAttribute('href'))!)
      await expect(phone.getByRole('heading', { name: 'You are seat 2' })).toBeVisible()
      await sayIt(coach, words)
      await press(players[0]!, 'Stay here')
      await lock(players[0]!).click()
      const copy = await secondTab(phone)
      await press(phone, 'Stay here')
      await press(copy.tab, 'Stay here')
      await copy.drop()
      await enter(lock(copy.tab))
      await expect(copy.tab.getByText(/has not been sent yet/)).toBeVisible()
      await phone.context().setOffline(true)
      await wire.close()
      await expect(phone.getByText('Trying to join again.')).toBeVisible()
      await enter(lock(phone))
      await expect(phone.getByText(/has not been sent yet/)).toBeVisible()
      await coach.getByRole('button', { name: 'Show it with 1 of 5' }).click({ timeout: 40_000 })
      await expect(coach.getByRole('button', { name: 'Change the words' })).toBeVisible()
      // Fewer than five answers bring no faces, so the card must not slide up over the label above it.
      const [label, card] = await Promise.all([coach.locator('main > .source-tag'), coach.locator('.reveal-card')].map(part => part.boundingBox()))
      expect(card!.y).toBeGreaterThanOrEqual(label!.y + label!.height)
      await phone.context().setOffline(false)
      const alert = phone.getByRole('alert')
      const late = 'Your answer came too late. It is not in this round.'
      await copy.tab.reload()
      copy.back()
      await expect(copy.tab.getByRole('alert')).toHaveText(late, { timeout: 20_000 })
      await expect(alert).toHaveText(late, { timeout: 20_000 })
      await enter(phone.getByRole('button', { name: 'Show it on this phone' }))
      await expect(phone.locator('[data-arrow]')).toHaveCount(1)
      await expect(alert).toHaveText(late)
      await phone.reload()
      await expect(alert).toHaveText(late)
      await fits(phone)
      await press(coach, 'Change the words')
      await press(coach, 'Try it on a similar round')
      await expect(lock(phone)).toBeVisible()
      await expect(alert).toHaveCount(0)
    } finally { await phone.close() }
  })
})

test.describe('live correction', () => {
  test.use({ reducedMotion: 'reduce' })

  test('a waiting card keeps When and Go back still until the room replies', async ({ context }) => {
    const { coach } = await revealedRoom(context)
    await press(coach, 'I read it differently')
    await coach.getByRole('radio', { name: 'One seat' }).check()
    await coach.getByRole('radio', { name: 'Seat 2' }).check()
    await press(coach, 'Use my reading')
    await expect(coach.getByRole('button', { name: 'Write the last line' })).toBeEnabled()
    const copy = await secondTab(coach)
    await press(copy.tab, 'Write the last line')
    const when = copy.tab.getByLabel('When?', { exact: true })
    await when.fill('at the gate')
    await copy.drop()
    const make = copy.tab.getByRole('button', { name: 'Make the card' })
    await enter(make)
    await expect(make).toBeFocused()
    await expect(copy.tab.getByText(/has not been sent yet/)).toBeVisible()
    await when.press('End')
    await copy.tab.keyboard.type(' later')
    expect(await when.inputValue()).toBe('at the gate')
    await expect(make).toHaveAttribute('aria-disabled', 'true')
    await expect(copy.tab.getByRole('button', { name: 'Go back' })).toBeDisabled()
    for (const width of [320, 390, 768, 1366]) {
      await copy.tab.setViewportSize({ width, height: 768 })
      await fits(copy.tab)
    }
    copy.back()
    await expect(coach.locator('.result-card')).toContainText('at the gate', { timeout: 20_000 })
  })

  test('a second coach tab corrects and undoes while the last line is open', async ({ context }) => {
    const { coach: other, big } = await revealedRoom(context)
    const copy = await secondTab(other)
    const coach = copy.tab
    const correct = async () => {
      await press(other, 'I read it differently')
      await other.getByRole('radio', { name: 'One seat' }).check()
      await other.getByRole('radio', { name: 'Seat 2' }).check()
      await press(other, 'Use my reading')
    }
    await press(coach, 'Finish with these words')
    const open = coach.getByLabel(/Leave this open/)
    await enter(open, 'Space')
    await expect(open).toBeChecked()
    await copy.drop()
    await enter(coach.getByRole('button', { name: 'Make the card' }))
    await expect(coach.getByText(/has not been sent yet/)).toBeVisible()
    await correct()
    await expect(other.locator('h1')).toHaveText('Seat 2 cleared it.')
    copy.back()
    await expect(coach.getByRole('alert')).toHaveText('The reading changed. Check it again.', { timeout: 20_000 })
    const who = coach.getByLabel('Who checks it?')
    await who.fill('Seat 2')
    await coach.getByLabel('With what?').fill('a flash')
    await coach.getByLabel('When?', { exact: true }).fill('at the gate')
    await coach.getByLabel('Skip it if').fill('their box is gone')
    await press(other, 'Use our reading')
    await expect(open).toBeChecked()
    await expect(who).toHaveCount(0)
    await correct()
    await expect(who).toHaveValue('Seat 2')
    await expect(coach.getByLabel('With what?')).toHaveValue('a flash')
    await expect(coach.getByLabel('When?', { exact: true })).toHaveValue('at the gate')
    await expect(coach.getByLabel('Skip it if')).toHaveValue('their box is gone')
    await expect(open).toHaveCount(0)
    for (const width of [320, 390, 768, 1366]) {
      await coach.setViewportSize({ width, height: 844 })
      await fits(coach)
    }
    await enter(coach.getByRole('button', { name: 'Make the card' }))
    const line = big.locator('.last-look .big-words')
    await expect(line).toContainText('Seat 2 cleared it.')
    await expect(line).not.toContainText('Still open')
  })

  test('every screen follows a correction, reload, undo, finish and save', async ({ context, browser }) => {
    test.setTimeout(90_000)
    const { coach, players, big, faults } = await revealedRoom(context)
    const phones = players.slice(0, 2)
    for (const [i, phone] of phones.entries()) {
      await phone.setViewportSize({ width: i ? 390 : 320, height: 844 })
      await press(phone, 'Show it on this phone')
    }
    const correct = async (seat: number) => {
      await enter(coach.getByRole('button', { name: 'I read it differently' }))
      await enter(coach.getByRole('radio', { name: 'One seat' }), 'Space')
      await enter(coach.getByRole('radio', { name: 'Seat ' + seat }), 'Space')
      for (const width of [320, 390, 768, 1366]) {
        await coach.setViewportSize({ width, height: 844 })
        await fits(coach)
      }
      await enter(coach.getByRole('button', { name: 'Use my reading' }))
      for (const page of [coach, ...phones, big]) {
        await expect(page.locator('h1')).toHaveText(`Seat ${seat} cleared it.`)
        await expect(page.locator('.reveal-map [data-spot]')).toHaveText('Seat ' + seat)
        await expect(page.locator('.plans')).toContainText('Stays put')
        await expect(page.getByText('Our reading was that nobody cleared it.')).toBeVisible()
        if (page !== coach) await expect(page.getByRole('button', { name: 'Use our reading' })).toHaveCount(0)
        await fits(page)
      }
    }
    await correct(1)
    await phones[0]!.reload()
    await press(phones[0]!, 'Show it on this phone')
    await expect(phones[0]!.locator('h1')).toHaveText('Seat 1 cleared it.')
    await enter(coach.getByRole('button', { name: 'Use our reading' }))
    for (const page of [coach, ...phones, big]) await expect(page.locator('h1')).toHaveText('Nobody moved.')
    await correct(2)
    await press(coach, 'Write the last line')
    await expect(coach.getByLabel('Who checks it?')).toHaveValue('Seat 2')
    await finish(coach)
    const shared = big.locator('.last-look .big-words')
    await expect(shared).toHaveText(/^The coach read it this way\. Seat 2 cleared it\. Our reading was that nobody cleared it\. /)
    const line = await shared.innerText()
    expect(line.match(/The coach read it this way/g)).toHaveLength(1)
    const card = coach.locator('.result-card')
    await expect(card.getByText(line, { exact: true })).toBeVisible()
    expect((await card.innerText()).match(/The coach read it this way/g)).toHaveLength(1)
    for (const [i, phone] of players.entries()) {
      await expect(phone.getByText('For everyone: ' + line, { exact: true })).toBeVisible()
      const mine = await phone.locator('h1').innerText()
      await expect(card.getByText('Seat ' + (i + 1) + '. ' + mine, { exact: true })).toBeVisible()
      await whole(phone)
    }
    await coach.emulateMedia({ media: 'print' })
    await expect(card.getByText(line, { exact: true })).toBeVisible()
    await coach.emulateMedia({ media: 'screen' })
    await press(coach, 'Save for someone new')
    const url = await coach.getByRole('region', { name: 'Save for someone new' }).getByRole('link').getAttribute('href')
    const visitor = await browser.newPage({ reducedMotion: 'reduce' })
    try {
      await visitor.goto(url!)
      await press(visitor, /^Seat 3$/)
      await press(visitor, 'Stay here')
      const opened = visitor.waitForResponse(r => r.url().endsWith('/lock'))
      await lock(visitor).click()
      const { session } = await (await opened).json()
      expect(session.line).toBe(line)
      expect(session.rounds.at(-1).coachReading).toEqual([2])
      await expect(visitor.getByText(line, { exact: true })).toBeVisible()
      await expect(visitor.getByRole('region', { name: 'Saved answers' })).toContainText('Seat 2 cleared it.')
    } finally { await visitor.close() }
    expect(faults).toEqual([])
  })

  test('keeps the choice through a refusal and a lost message', async ({ context }) => {
    let attempts = 0
    let refuse!: () => void
    await context.routeWebSocket('**/api/rooms/*/socket', socket => {
      const server = socket.connectToServer()
      socket.onMessage(data => {
        if (data === 'ping') return server.send(data)
        const msg = JSON.parse(String(data))
        if (msg.type !== 'coach-reading') return server.send(data)
        attempts++
        // Hold the first press, then give the real room an old round. Lose the retry before it arrives.
        if (attempts === 1) refuse = () => server.send(JSON.stringify({ ...msg, roundId: 'old-round' }))
        else if (attempts === 2) void socket.close()
        else server.send(data)
      })
    })
    const { coach } = await revealedRoom(context)
    await press(coach, 'I read it differently')
    await coach.getByRole('radio', { name: 'One seat' }).check()
    const seat = coach.getByRole('radio', { name: 'Seat 2' })
    await seat.check()
    const save = coach.getByRole('button', { name: 'Use my reading' })
    await save.evaluate((button: HTMLButtonElement) => { button.click(); button.click() })
    await expect(save).toBeDisabled()
    await expect(coach.locator('h1')).toHaveText('Nobody moved.')
    await expect.poll(() => attempts).toBe(1)
    refuse()
    await expect(coach.getByRole('alert')).toContainText('That round is over.')
    await expect(seat).toBeChecked()
    await save.click()
    await expect(coach.getByRole('alert')).toContainText('Try again', { timeout: 15_000 })
    await expect(seat).toBeChecked()
    await expect(coach.locator('h1')).toHaveText('Nobody moved.')
    await save.click()
    await expect(coach.locator('h1')).toHaveText('Seat 2 cleared it.')
    expect(attempts).toBe(3)
  })
})

// The page asks the server which season to load. If the built page cannot find its loader, it shows the made-up season and says nothing.
test('the page we built, on the real server, loads a season first when it is named', async ({ page, request }) => {
  expect(await (await request.get('/solo/now')).json()).toHaveProperty('address')
  await page.route('**/solo/now', route => route.fulfill({ json: { address: '/solo/no-such-version/' } }))
  const loader = page.waitForResponse(r => /\/assets\/season-start-[\w-]+\.js$/.test(new URL(r.url()).pathname))
  // The files load together and the first missing one stops the others, so any of them may be the one that answers.
  const file = page.waitForResponse(r => /^\/solo\/no-such-version\/[\w/-]+\.json$/.test(new URL(r.url()).pathname))
  await page.goto('/')
  expect((await loader).headers()['content-type']).toContain('javascript')
  expect((await file).status()).toBe(404)
  await expect(page.getByRole('heading', { name: 'Season unavailable' })).toBeVisible()
})

test('seven browsers play one live round and keep their own seats through a drop and reload', async ({ browser }, testInfo) => {
  test.skip(testInfo.project.name !== 'laptop', 'This test sets all seven device sizes itself.')
  test.setTimeout(90_000)
  const coachContext = await browser.newContext({ viewport: { width: 320, height: 844 }, reducedMotion: 'reduce' })
  try {
    const coach = await coachContext.newPage()
    await coach.goto(new URL('/coach', liveURL).href)
    await liveRound(coach, options => browser.newContext(options), true)
  } finally {
    await coachContext.close()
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
    await expect(player.getByRole('heading', { name: 'Where will seat 2 go?' })).toBeVisible()
    await press(player, 'Skip')
    await expect(player.getByRole('heading', { name: 'Locked in', exact: true })).toBeVisible()
    await expect(player.getByRole('alert')).toHaveCount(0)
  } finally {
    await Promise.all(contexts.map(c => c.close()))
  }
})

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
  await press(coach, 'Finish with these words')
  await finish(coach)
  return coach
}

test('a saved session waits for a new arrow, opens again and can be deleted', async ({ browser }, testInfo) => {
  test.skip(testInfo.project.name !== 'laptop', 'This test sets the visitor sizes itself.')
  test.setTimeout(90_000)
  const coachContext = await browser.newContext({ reducedMotion: 'reduce' })
  const visitorContext = await browser.newContext({ viewport: { width: 320, height: 844 }, reducedMotion: 'reduce' })
  try {
    await savedSession(await finishedRoom(coachContext), visitorContext, true)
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

// Only the page keeps an arrow out of the walls while somebody draws. A drawing kept in the tab is not asked again, so the room has to say no.
test('an arrow through a wall is refused in the room and in a saved session, and the drawing stays', async ({ context, browser }) => {
  const { coach, players } = await openTabs(context)
  await sayIt(coach, words)
  const refused = async (page: Page, sit = async () => {}) => {
    await sit()
    await pick(page, { index: 1 })
    const across = await page.evaluate(() => {
      const key = Object.keys(sessionStorage).find(k => /^duck-(draft|visit)-.*1/.test(k) && sessionStorage.getItem(k)!.includes('"path"'))!
      const pad = JSON.parse(sessionStorage.getItem(key)!)
      pad.path = [pad.path[0], { x: pad.path[0].x, y: pad.path[0].y - 12 }] // straight up, through the wall
      pad.strokes = []
      sessionStorage.setItem(key, JSON.stringify(pad))
      return key
    })
    await page.reload()
    await sit()
    const drawn = page.locator('.drawing [data-arrow]').first()
    const before = await drawn.innerHTML()
    await lock(page).click()
    await expect(page.getByRole('alert')).toHaveText('That is behind a wall. Drag from your dot and go around it.')
    expect(await drawn.innerHTML()).toBe(before)
    expect(await page.evaluate(key => JSON.parse(sessionStorage.getItem(key)!).path.length, across)).toBe(2)
    await pick(page, { index: 2 })
    await lock(page).click()
    await expect(lock(page)).toHaveCount(0)
  }
  await refused(players[0]!)
  for (const page of players.slice(1)) {
    await press(page, 'Stay here')
    await lock(page).click()
  }
  await press(coach, 'Show all five')
  await press(coach, 'Finish with these words')
  await finish(coach)
  await press(coach, 'Save for someone new')
  const link = (await coach.getByRole('region', { name: 'Save for someone new' }).getByRole('link').getAttribute('href'))!
  const visitor = await (await browser.newContext()).newPage()
  await visitor.goto(link)
  await refused(visitor, () => visitor.getByRole('button', { name: /^Seat 1$/ }).click())
  await visitor.context().close()
})
