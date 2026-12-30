import { expect, test } from '@playwright/test'
import habits from '../../content/made-up/habits.json' with { type: 'json' }
import scenes from '../../content/made-up/scenes.json' with { type: 'json' }
import { orchard, scene } from '../src/map/orchard.fixture.ts'
import { answerAllFive, draw, finish, fits, lock, openTabs, press } from './help.ts'

test('lock five opens the reveal once and Back returns to seat five', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await press(page, 'Draw what you would do')
  await answerAllFive(page, Array(4).fill('stay'))
  await press(page, 'Stay here')
  await lock(page).dblclick()
  await expect(page.getByRole('heading', { name: /Which word/ })).toBeVisible()
  await page.reload()
  await press(page, /^Skip$/)
  await expect(page.getByRole('heading', { name: 'Nobody moved.' })).toBeVisible()
  await expect(page.getByText('Show all five')).toHaveCount(0)
  await page.reload()
  await expect(page.locator('[data-arrow]')).toHaveCount(5)
  await page.goBack()
  await expect(page.getByRole('heading', { name: 'Seat 5 of 5' })).toBeVisible()
  await page.goForward()
  await expect(page.locator('[data-arrow]')).toHaveCount(5)
})

for (const live of [false, true]) test('change and seal the second set of answers ' + (live ? 'as coach' : 'alone'), async ({ page: solo, context }) => {
  const tabs = live ? await openTabs(context, { big: false }) : null
  const page = tabs?.coach ?? solo
  await page.emulateMedia({ reducedMotion: 'reduce' })
  if (!live) await page.goto('/')
  if (live) {
    await press(page, 'Write the sentence')
    await page.getByLabel('One sentence for tomorrow').fill('Go around.')
  } else await press(page, 'Use my words')
  const clear = page.getByLabel('One person clears')
  const around = page.getByLabel('Everyone goes')
  const ignore = page.getByLabel('Nobody spends')
  await clear.uncheck()
  await around.check()
  if (live) {
    await press(page, 'Lock the words and send them')
    await expect(page.locator('.sealed')).toContainText('Everyone goes')
    for (const player of tabs!.players) {
      await press(player, 'Stay here')
      await lock(player).click()
    }
    await press(page, 'Show all five')
  } else {
    await press(page, 'Draw what you would do')
    await press(page, 'Stay here')
    await lock(page).click()
    await press(page, 'Show it with 1 of 5')
  }
  await expect(page.locator('.reveal')).toContainText(live
    ? 'All five stayed put, so nobody went around it.' : '1 of 5 answered, too few to tell.')
  await press(page, 'Change the words')
  await expect(clear).not.toBeChecked()
  await expect(around).toBeChecked()
  await around.uncheck()
  await ignore.press('Space')
  await page.reload()
  await expect(ignore).toBeChecked()
  for (const width of [320, 390, 768, 1366]) {
    await page.setViewportSize({ width, height: 900 })
    await fits(page)
  }
  await page.getByRole('button', { name: 'Try it on a similar round' }).press('Enter')
  if (live) {
    await expect(page.locator('.sealed')).toContainText('Nobody spends')
    await expect(page.locator('.sealed')).not.toContainText('Everyone goes')
    return
  }
  await press(page, 'Stay here')
  await lock(page).click()
  await press(page, 'Show it with 1 of 5')
  await expect(page.locator('.reveal')).toContainText('Nobody spends anything on it')
  await expect(page.locator('.reveal')).not.toContainText('Everyone goes around it')
  await press(page, 'Finish with these words')
  await expect(page.getByLabel('Which seat?')).toHaveValue('')
  await finish(page)
  await expect(page.locator('.print')).toContainText('1 of 5 answered, too few to tell.')
  await expect(page.getByText(/Answers you would be happy with were locked/)).toBeVisible()
})

test('the compact coach keeps the seat count and clock at every width', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/together')
  await press(page, 'Show coach and player side by side')
  await press(page, /Lock the words/)
  await press(page, 'Stay here')
  await lock(page).press('Enter')
  await press(page, 'Show it with 1 of 5')
  const coach = page.getByLabel('Coach screen')
  const clock = page.getByLabel('Big screen').locator('.strip-entry b')
  await page.addStyleTag({ content: 'html { font-size: 200% }' })
  for (const width of [320, 390, 768, 1366]) {
    await page.setViewportSize({ width, height: 900 })
    await expect(coach.getByText(/1 person alone\. 1 seat answered\. 1 round\./)).toBeVisible()
    await expect(clock).toHaveText(/^First attacker \d+ s$/)
    await fits(page)
    expect(await clock.evaluate(label => {
      const strip = label.closest('.strip')!
      const rect = label.getBoundingClientRect()
      const bounds = strip.getBoundingClientRect()
      return rect.left >= bounds.left - 1 && rect.right <= bounds.right + 1 &&
        [...strip.querySelectorAll('.strip-tick')].every(tick => tick.getBoundingClientRect().top >= rect.bottom)
    })).toBe(true)
  }
})

test('finishing and reloading keep the visitor separate from the recording in print', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await press(page, 'Draw what you would do')
  await answerAllFive(page, Array(5).fill('stay'))
  await expect(page.locator('.reveal')).toBeVisible()
  // Stand in for a recorded result in this test tab only. The shipped list stays empty.
  await page.evaluate(() => {
    const key = 'duck-step-' + history.state.usr.step
    const step = JSON.parse(sessionStorage[key])
    const shown = step.room.shown[0]
    if (shown.scene.madeUp !== true) throw Error('Expected a made-up round')
    step.room.recordings = { [shown.id]: { people: 5, recordedOn: '2030-01-02', sawRoundBefore: false } }
    const { path, hold, leaveAt, stamp, endLevel } = shown.answers[0]
    step.mine = { path, hold, leaveAt, stamp, endLevel }
    sessionStorage[key] = JSON.stringify(step)
  })
  await page.reload()
  const map = page.locator('.reveal-map svg.map')
  await expect(map.locator('[data-dot="You"]')).toHaveCount(1)
  await expect(map.locator('[data-arrow]')).toHaveCount(6)
  await page.getByRole('button', { name: 'Finish with these words' }).press('Enter')
  await finish(page)
  await expect(page.locator('.print')).toContainText('You locked your choices')
  await page.reload()
  await page.emulateMedia({ media: 'print' })
  const card = page.locator('.print')
  await expect(card.getByText(/Recorded run, 5 people, Jan 2, 2030/)).toBeVisible()
  await expect(card).toContainText(/You\s+.*of the five went this way too\./)
  await expect(card).not.toContainText(/skipped|before anyone drew|live round/)
})

test('an arrow that is too short stays on the pad, also when a recording is ready', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const habit = { ...habits.habits[0]!, map: orchard.name, ability: 'TrapWire' }
  const recorded = {
    madeUp: true, id: 'test', sceneId: scene.id, wording: 'Somebody clear the trapwire before we go in.', people: 5,
    recordedOn: '2030-01-02', consent: '2030-01-02', kind: 'first', sawRoundBefore: false, reasons: [],
    answers: scene.players.map(({ seat, x, y }) => ({ seat, roundId: 'test', path: [{ x, y }], hold: true, stamp: null, leaveAt: 0, endLevel: 0 })),
  }
  const content = { madeUp: true, world: orchard, habits: [habit], scenes: [{ ...scenes[0]!, habitId: habit.id, scene }], places: { [scene.id]: [] }, recorded: [recorded] }
  await page.addInitScript(data => {
    Object.assign(window, { duckSeason: { address: '/solo/orchard/', season: { content: data, examples: [data], data: { madeUp: true, habits: [] } } } })
  }, content)
  await page.goto('/')
  await press(page, 'Draw what you would do')
  await expect(page.getByText('Recorded run, 5 people, Jan 2, 2030.')).toBeVisible()
  await draw(page, 0, 0.6)
  await lock(page).click()
  await expect(page.getByRole('alert')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Your arrow', exact: true })).toBeVisible()
  await press(page, 'Stay here')
  await lock(page).click()
  await expect(page.locator('h1')).toHaveText('Nobody moved.')
  await expect(page.getByText('Five of the five went this way too.')).toBeVisible()
})
