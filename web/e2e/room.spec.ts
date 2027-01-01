import { expect, test, type Page } from '@playwright/test'
import { madeUp } from '../src/content.ts'
import { draw, enter, fits, lock, openTabs, pick, press, sayIt, sayWhy, type Tabs } from './help.ts'

const SENTENCE = 'Somebody clear the alarm box before we go in.'
const lockedCount = (coach: Page, n: number) => expect(coach.getByRole('heading', { name: 'of 5 locked' }).and(coach.locator('[aria-live="polite"]'))).toHaveText(`${n} of 5 locked`)
/** Move the clock of the coach's tab only. The 30 seconds are counted there. */
const later = (coach: Page, seconds: number) => coach.clock.fastForward(seconds * 1000)

/** Sends one message down a player's own line, the way a changed page could. */
const sneak = (page: Page, msg: object) => page.evaluate((m) => {
  const names = (window as unknown as { lines: string[] }).lines
  const mine = new BroadcastChannel(names.find((n) => !/-(door|bell)$/.test(n))!)
  mine.postMessage(m)
  mine.close()
}, msg)
const rememberLines = () => {
  const Real = window.BroadcastChannel
  const w = window as unknown as { lines: string[] }
  w.lines = []
  window.BroadcastChannel = class extends Real { constructor(name: string) { super(name); w.lines.push(name) } }
}

test('a coach, five players and the big screen finish two rounds, each in its own tab', async ({ context }) => {
  test.setTimeout(90_000)
  const { coach, players, big, faults, all } = await openTabs(context) as Tabs
  const everyScreenFits = async () => { for (const page of all) await fits(page) }
  await everyScreenFits()
  await sayIt(coach, SENTENCE)

  const round = async (places: string[], plans: number) => {
    for (const [i, page] of players.entries()) {
      await pick(page, places[i]!)
      if (i === 1) await page.getByLabel(/Use an ability/).selectOption('Drone')
      await lock(page).click()
      await sayWhy(page, i % 2 ? 'alarm' : 'clear')
      await lockedCount(coach, i + 1)
    }
    await everyScreenFits()
    await expect(big.locator('[data-arrow]')).toHaveCount(0)
    await press(coach, 'Show all five')
    await expect(big.locator('[data-arrow]')).toHaveCount(5)
    await expect(big.getByRole('heading', { name: 'Seat 2 has the job.', exact: true })).toBeVisible()
    await expect(big.locator('.reveal-said > p').first()).toHaveText(`5 arrows, ${plans} plans.`)
    await expect(big.locator('.reveal-said .source-tag')).toHaveText('Answers from seats')
    await expect(big.locator('.reveal')).toContainText('5 seats answered.')
    // The headline takes two lines at most, so it never runs into the sentence under it.
    expect(await big.locator('h1').evaluate((e) => Math.round((e as HTMLElement).offsetHeight / parseFloat(getComputedStyle(e).lineHeight)))).toBeLessThanOrEqual(2)
    await expect(big.getByText('Players said', { exact: true })).toBeVisible()
    await expect(players[0]!.getByRole('heading', { name: 'Look up' })).toBeVisible()
    await press(players[0]!, 'Show it on this phone')
    await expect(players[0]!.locator('[data-arrow]')).toHaveCount(5)
    await expect(players[0]!.getByRole('heading', { name: 'Seat 2 has the job.', exact: true })).toBeVisible()
    await everyScreenFits()
  }
  await round(['The corner', 'The corner', 'Back yard', 'Low road', 'Low road'], 4)
  await press(coach, 'Change the words')
  await expect(players[2]!.getByText("Waiting for the coach's words.")).toBeVisible()
  await press(coach, 'Try it on a similar round')
  await round(['Low road', 'The corner', 'Low road', 'Low road', 'Low road'], 3)

  await press(coach, 'Put both side by side')
  await expect(coach.getByRole('heading', { name: 'New words' })).toBeVisible()
  await expect(coach.locator('del')).toHaveCount(1)
  await press(coach, 'Write the last line')
  await press(coach, 'Make the card')
  await expect(coach.getByRole('heading', { name: 'One job. One person.' })).toBeVisible()
  for (const [i, page] of players.entries()) await expect(page.getByText(`Seat ${i + 1}, your line`)).toBeVisible()
  // Each player reads their own line, not the same one five times.
  const mine = await Promise.all(players.map((p) => p.locator('h1').innerText()))
  expect(mine[1]).toMatch(/^This is your job\./)
  expect(mine.filter((l) => l.startsWith('This is your job.'))).toHaveLength(1)
  await expect(big.getByRole('heading', { name: 'The last line' })).toBeVisible()
  await everyScreenFits()
  expect(faults).toEqual([])
})

test('screen_never_shows_goals_before_reveal', async ({ context }) => {
  const { coach, players, big } = await openTabs(context, { seats: 1 }) as Tabs
  await press(coach, 'Write the sentence')
  await coach.getByLabel('One sentence for tomorrow').fill(SENTENCE)
  const goals = await coach.getByRole('checkbox').evaluateAll((all) => all.map((e) => e.closest('label')!.textContent!.trim()))
  expect(goals.length).toBeGreaterThan(1)
  await press(coach, /Lock the words/)
  await expect(big.getByText('Waiting for the others.')).toBeVisible()
  await expect(coach.getByText(goals[0]!)).toBeVisible() // the coach does see it
  for (const page of [big, players[0]!]) for (const goal of goals) await expect(page.locator('body')).not.toContainText(goal)
  await pick(players[0]!, 'The corner')
  await lock(players[0]!).click()
  await expect(coach.getByText('1 of 5 locked')).toBeVisible()
  await expect(big.locator('body')).not.toContainText(/\d of 5 locked|1 of 5/)
})

test('player_cannot_act_as_coach', async ({ context }) => {
  await context.addInitScript(rememberLines)
  const { coach, players: [player] } = await openTabs(context, { seats: 1, big: false })
  await sneak(player!, { type: 'pick', habitId: madeUp.habits[0]!.id })
  await sneak(player!, { type: 'seal', roundId: 'round-1', wording: 'Mine now.', goals: [{ who: 'any', how: 'clear-with-ability', grade: 'best' }] })
  await expect(player!.getByRole('heading', { name: 'You are seat 1' })).toBeVisible()
  await expect(coach.getByRole('heading', { name: 'Open the five seats' })).toBeVisible()
  await sayIt(coach, SENTENCE)
  await expect(lock(player!)).toBeVisible()
  await sneak(player!, { type: 'reveal', roundId: 'round-1' })
  await expect(player!.getByRole('alert')).toContainText('Only the coach')
  await lockedCount(coach, 0)
  // The coach's page in another tab has no key, so it cannot take the room over.
  const room = new URL(coach.url()).searchParams.get('room')
  await player!.goto(`/coach?room=${room}`)
  await expect(player!.getByRole('heading', { name: 'That room is not here' })).toBeVisible()
})

test('reload keeps the seat and the drawing', async ({ context }) => {
  const { coach, players: [player], faults } = await openTabs(context, { seats: 1, big: false })
  await sayIt(coach, SENTENCE)
  await draw(player!, 5, 2)
  await player!.getByLabel(/Leave at/).fill('4')
  const arrow = await player!.locator('[data-arrow] path').first().getAttribute('d')
  expect(player!.url()).not.toContain('#') // the seat code has left the link
  await player!.reload()
  await expect(player!.getByRole('heading', { name: 'Seat 1' })).toBeVisible()
  expect(await player!.locator('[data-arrow] path').first().getAttribute('d')).toBe(arrow)
  await expect(player!.getByLabel(/Leave at/)).toHaveValue('4')
  await lock(player!).click()
  await expect(player!.getByRole('heading', { name: /Which word/ })).toBeVisible()
  await player!.reload()
  await expect(player!.getByRole('heading', { name: /Which word/ })).toBeVisible()
  await lockedCount(coach, 1)
  expect(faults).toEqual([])
})

test('late_arrow_is_refused after the words changed, and the page says why', async ({ context }) => {
  await context.addInitScript(rememberLines)
  const { coach, players: [one, two] } = await openTabs(context, { seats: 2, big: false })
  await coach.clock.install()
  await coach.reload()
  await sayIt(coach, SENTENCE)
  await pick(one!, 'The corner')
  await lock(one!).click()
  await lockedCount(coach, 1)
  await later(coach, 31)
  await press(coach, 'Show it with 1 of 5')
  await press(coach, 'Change the words')
  await press(coach, 'Try it on a similar round')
  await expect(lock(two!)).toBeVisible()
  await sneak(two!, { type: 'lock', roundId: 'round-1', draft: { path: [{ x: 7, y: 21 }, { x: 20, y: 20 }], leaveAt: 0, stamp: null, endLevel: 0 } })
  await expect(two!.getByRole('alert')).toContainText('The words changed')
  await lockedCount(coach, 0)
  await pick(two!, 'The corner')
  await lock(two!).click()
  await lockedCount(coach, 1)
})

test('the coach can finish without any locks after the deadline', async ({ context }) => {
  const { coach } = await openTabs(context, { seats: 1, big: false })
  await coach.emulateMedia({ reducedMotion: 'reduce' })
  await coach.clock.install()
  await coach.reload()
  await sayIt(coach, SENTENCE)
  const show = coach.getByRole('button', { name: /Show it/ })
  await expect(show).toBeDisabled()
  await later(coach, 31)
  await expect(show).toHaveText('Show it with 0 of 5')
  await show.press('Enter')
  await expect(coach.locator('.reveal')).toContainText('Nobody answered')
  await press(coach, 'Finish with these words')
  await coach.getByLabel(/Leave this open/).check()
  await press(coach, 'Make the card')
  await expect(coach.locator('.result-card')).toContainText('Nobody answered')
  await expect(coach.locator('[data-arrow]')).toHaveCount(0)
})

test('the coach can show it with an empty seat after 30 seconds, and that seat says no answer', async ({ context }) => {
  const { coach, players: [one], big } = await openTabs(context, { seats: 1 }) as Tabs
  await coach.clock.install()
  await coach.reload()
  await sayIt(coach, SENTENCE)
  await pick(one!, 'The corner')
  await lock(one!).click()
  const wait = coach.getByRole('button', { name: /Show it/ })
  await expect(wait).toBeDisabled()
  await expect(wait).toHaveText(/Show it in \d+ s/)
  await later(coach, 31)
  await expect(wait).toHaveText('Show it with 1 of 5')
  await wait.click()
  await expect(big.getByText('Seats 2, 3, 4 and 5: no answer.')).toBeVisible()
  await expect(big.locator('[data-arrow]')).toHaveCount(1)
})

test('a waiting lock keeps Stay here without a drone and keeps focus', async ({ context }) => {
  const { coach, players } = await openTabs(context, { seats: 1, big: false })
  const phone = players[0]!
  await phone.emulateMedia({ reducedMotion: 'reduce' })
  await sayIt(coach, SENTENCE)
  await press(phone, 'Stay here')
  await coach.goto('about:blank')
  await expect(phone.getByText(/The coach left/)).toBeVisible()
  await enter(lock(phone))
  const ability = phone.getByLabel(/Use an ability/)
  await ability.selectOption('Drone', { force: true })
  expect(await ability.inputValue()).toBe('')
  await expect(lock(phone)).toBeFocused()
  await expect(lock(phone)).toHaveAttribute('aria-disabled', 'true')
  await expect(phone.getByRole('status').filter({ hasText: 'Your arrow is kept here' })).toHaveCount(1)
  await expect(phone.getByLabel(/No drawing/)).toBeDisabled()
  await expect(phone.getByRole('button', { name: 'Stay here' })).toBeDisabled()
  await phone.getByText('Edit the route').click()
  await expect(phone.getByLabel('Across', { exact: true })).toBeDisabled()
  await expect(phone.getByRole('button', { name: 'Add point' })).toBeDisabled()
  for (const width of [320, 390, 768, 1366]) {
    await phone.setViewportSize({ width, height: 768 })
    await fits(phone)
  }
  await coach.goBack()
  await lockedCount(coach, 1)
  await expect(phone.getByText(/Which word/)).toBeVisible()
})

test('a second tab locks and says why before the waiting arrow comes back during guessing', async ({ context }) => {
  const { coach, players } = await openTabs(context, { big: false })
  const first = players[0]!
  await sayIt(coach, SENTENCE)
  await expect(lock(first)).toBeVisible()
  const popup = first.waitForEvent('popup')
  await first.evaluate(() => { window.open('about:blank') })
  const away = await popup
  // Only this copy misses the bell when the coach reopens the practice room.
  await away.addInitScript(() => {
    window.BroadcastChannel = class extends BroadcastChannel {
      constructor(name: string) {
        super(name)
        if (name.endsWith('-bell')) this.addEventListener('message', e => e.stopImmediatePropagation())
      }
    }
  })
  await away.goto(first.url())
  await press(away, 'Stay here')
  await away.getByLabel(/Use an ability/).selectOption('Drone')
  await coach.goto('about:blank')
  await expect(away.getByText(/The coach left/)).toBeVisible()
  await enter(lock(away))
  await expect(away.getByText(/Your arrow is kept/)).toBeVisible()
  await coach.goBack()
  await lockedCount(coach, 0)
  await Promise.all(players.map(async player => {
    await press(player, 'Stay here')
    await lock(player).click()
  }))
  await press(first, /^clear$/i)
  await press(first, 'I chose this')
  await expect(first.getByText(/Where will seat/)).toBeVisible()
  await away.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })))
  await expect(away.getByText(/Where will seat/)).toBeVisible()
  await expect(away.getByRole('alert')).toHaveText(/Another tab.*arrow that counts/)
  await press(coach, 'Show all five')
  await expect(away.getByRole('alert')).toHaveText(/kept a different arrow/)
})

test('when the coach closes the tab, everybody is told, and an arrow locked meanwhile goes in when the coach is back', async ({ context }) => {
  const { coach, players: [one], big } = await openTabs(context, { seats: 1 }) as Tabs
  await sayIt(coach, SENTENCE)
  await pick(one!, 'The corner')
  await coach.goto('about:blank')
  await expect(one!.getByText('The coach left. What you have here is kept.', { exact: false })).toBeVisible()
  await expect(big.getByText('The coach left.', { exact: false })).toBeVisible()
  await enter(lock(one!))
  await expect(one!.getByText('Your arrow is kept here and goes in when the coach is back.', { exact: false })).toBeVisible()
  await expect(one!.getByRole('slider').first()).toBeDisabled()
  const before = await one!.locator('[data-arrow] path').first().getAttribute('d')
  await draw(one!, 3, 0)
  await expect(one!.locator('[data-arrow] path').first()).toHaveAttribute('d', before!)
  await fits(one!)
  await coach.goBack()
  await lockedCount(coach, 1)
  await expect(one!.getByText('The coach left')).toHaveCount(0)
  await coach.close()
  await expect(one!.getByText('The coach left', { exact: false })).toBeVisible()
  await one!.reload()
  await expect(one!.getByRole('heading', { name: 'No room is open here' })).toBeVisible()
  await fits(one!)
})

test('a seat code opens one seat once, typed or from the link, and a wrong one says what to do', async ({ context }) => {
  const { coach, faults } = await openTabs(context, { seats: 0, big: false })
  const door = coach.locator('.doors li').nth(2)
  await expect(door.getByRole('img', { name: 'Code for Seat 3' })).toBeVisible()
  const code = (await door.locator('.door-code').innerText()).trim()
  const link = (await door.getByRole('link').getAttribute('href'))!
  const page = await context.newPage()
  await page.goto('/play')
  await page.getByLabel(/Type the code/).fill('nope')
  await press(page, 'Take my seat')
  await expect(page.getByRole('alert')).toContainText('That code is not complete.')
  await page.getByLabel(/Type the code/).fill(` ${code.toUpperCase()} `)
  await press(page, 'Take my seat')
  await expect(page.getByRole('heading', { name: 'You are seat 3' })).toBeVisible()
  await expect(door.getByText('Joined')).toBeVisible()
  const second = await context.newPage()
  await second.goto(link)
  await expect(second.getByRole('alert')).toBeVisible()
  await expect(second.getByRole('button', { name: 'Take my seat' })).toBeVisible()
  await second.goto('/play#zzzzz.abcd')
  await expect(second.getByRole('heading', { name: 'No room is open here' })).toBeVisible()
  await expect(second.getByRole('link', { name: 'Play it alone' })).toBeVisible()
  expect(faults).toEqual([])
})
