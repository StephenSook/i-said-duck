import { expect, test, type Page } from '@playwright/test'
import { testTone } from '../../scripts/test_tone.ts'
import { sample } from '../src/content.ts'
import { FIRST_WORDS } from '../src/ui/Sentence.tsx'
import { GOALS } from '../src/ui/words.ts'
import { fits, pick, press, tab, watch } from './help.ts'

const retry = 'Seat 3, clear the alarm box now.'
const rounds = sample.scenes.slice(0, 2).map(({ scene }, i) => ({
  madeUp: true, scene: i, wording: i ? retry : FIRST_WORDS, kind: i ? 'new-words' : 'first',
  recordedOn: '2030-01-02', sawRoundBefore: false, goals: [GOALS[i ? 0 : 2]!.goal],
  reasons: [{ seat: 2, reason: { word: 'clear', basis: 'chose-it', feel: i ? 'sure' : 'guessing' } }],
  answers: scene.players.filter(p => p.seat).map(({ seat, x, y, level }) => ({
    seat, path: [{ x, y }], hold: true, endLevel: level, leaveAt: 0, stamp: null,
  })),
}))
const run = { madeUp: true, id: 'test', group: 'Group 1', people: 5, consent: '2030-01-03', recordedOn: '2030-01-02',
  sceneId: sample.scenes[0]!.scene.id, wording: FIRST_WORDS, kind: 'first', sawRoundBefore: false, rounds }

async function withRecording(page: Page, tries = rounds) {
  await page.addInitScript(content => {
    Object.assign(window, { duckSeason: { address: '/solo/practice/', season: { content, examples: [content], data: { madeUp: true, habits: [] } } } })
  }, { ...sample, recorded: [{ ...run, rounds: tries }] })
}

test('the coach button plays a test tone only on request and stops on leaving', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const voice = { consent: '2030-01-04', file: 'a'.repeat(64) + '.mp3', caption: 'Test tone.' }
  let requests = 0
  await page.route('**/voices/**', route => {
    requests++
    expect(route.request().url()).toContain('/voices/' + voice.file)
    return route.fulfill({ contentType: 'audio/mpeg', body: testTone() })
  })
  await withRecording(page, rounds.map((r, i) => i ? r : { ...r, voice }))
  await page.goto('/')
  await press(page, 'Draw what you would do')
  const button = page.getByRole('button', { name: 'Hear the coach', exact: true })
  await expect(button).toBeVisible()
  await press(page, 'Skip drawing')
  await expect(button).toHaveCount(1)
  await expect(page.locator('.reveal-map')).toContainText(voice.caption)
  for (const width of [320, 390, 768, 1366]) {
    await page.setViewportSize({ width, height: 800 })
    await fits(page)
  }
  // The reveal moves the focus below the sentence, so the button is one of the stops before it.
  await tab(page, button, true)
  expect(requests).toBe(0)
  await page.keyboard.press('Enter')
  const audio = await page.locator('audio').elementHandle()
  const paused = () => audio!.evaluate(el => (el as HTMLAudioElement).paused)
  await expect.poll(() => audio!.evaluate(el => (el as HTMLAudioElement).currentTime)).toBeGreaterThan(0)
  expect(requests).toBeGreaterThan(0)
  await page.keyboard.press('Space')
  await expect.poll(paused).toBe(true)
  await button.click()
  await expect.poll(paused).toBe(false)
  await press(page, 'Play it back')
  await page.getByRole('button', { name: 'Sound', exact: true }).click()
  await expect.poll(paused).toBe(true)
  await button.click()
  await expect.poll(paused).toBe(false)
  await expect(page.getByRole('button', { name: 'Sound', exact: true })).toHaveAttribute('aria-pressed', 'false')
  await press(page, 'Change the words')
  await expect(button).toHaveCount(0)
  await expect.poll(paused).toBe(true)
})

const when = 'Somebody clear the alarm box right away.'
test('Say when opens one pad, the recorded retry, comparison and card', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await withRecording(page, [rounds[0]!, { ...rounds[1]!, wording: when, recordedOn: '2030-01-03' }])
  await page.goto('/')
  await press(page, 'Draw what you would do')
  await press(page, 'Skip drawing')
  await press(page, 'Change the words')
  const choice = page.getByRole('radio', { name: /Say when. They tried this/ })
  const submit = page.getByRole('button', { name: 'Try it on a similar round' })
  const top = () => submit.evaluate(button => button.getBoundingClientRect().top + scrollY)
  await expect(choice).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  for (const width of [320, 390, 768, 1366]) {
    await page.setViewportSize({ width, height: 800 })
    await page.getByRole('radio', { name: /Same words again/ }).press('Space')
    await expect(page.locator('form')).toContainText('Nobody has answered this yet.')
    // The title fits itself to a new width a moment later. Measure when nothing moves any more.
    let before = -1
    await expect.poll(async () => { const last = before; before = await top(); return Math.abs(before - last) }).toBeLessThan(0.5)
    await choice.press('Space')
    await expect(page.getByLabel('New sentence')).toHaveValue(when)
    if (width < 480) expect(await top()).toBeCloseTo(before, 0)
    await fits(page)
  }
  await submit.press('Enter')
  await expect(page.getByRole('group', { name: 'Your arrow' })).toBeVisible()
  await expect(page.locator('[data-arrow]')).toHaveCount(0)
  await expect(page.locator('main')).not.toContainText('was sure')
  const pad = await page.evaluate(() => JSON.parse(sessionStorage['duck-step-' + history.state.usr.step]).room)
  expect(pad.now.answers).toEqual([])
  expect(pad.recordings['round-1'].rounds).toHaveLength(1)
  await pick(page, 'Back yard')
  await press(page, 'Lock my arrow')
  await expect(page.locator('.reveal-map [data-arrow]')).toHaveCount(6)
  await expect(page.locator('.reveal')).toContainText('1 of 5 was sure.')
  await expect(page.getByLabel('They tried again')).toHaveCount(0)
  const url = page.url()
  await page.goBack()
  // The pad keeps the visitor's own drawing. It holds nothing from the group.
  await expect(page.getByRole('group', { name: 'Your arrow' })).toBeVisible()
  await expect(page.locator('[data-arrow]')).toHaveCount(1)
  expect(await page.evaluate(() => JSON.parse(sessionStorage['duck-step-' + history.state.usr.step]).room.now.answers)).toEqual([])
  await page.reload()
  await press(page, 'Skip drawing')
  await expect(page.locator('.reveal-map [data-arrow]')).toHaveCount(5)
  await page.goto('/')
  await page.goto(url)
  await expect(page.locator('.reveal')).toContainText(when)
  await expect(page.locator('[data-dot="You"]')).toHaveCount(0)
  await press(page, 'Put both side by side')
  await expect(page.locator('.compare-words')).toHaveCount(2)
  await press(page, 'Finish with these words')
  await expect(page.locator('form')).toContainText(GOALS[0]!.say)
  await page.getByLabel(/Leave this open/).check()
  await press(page, 'Make the card')
  await expect(page.locator('.result-card')).toContainText(GOALS[0]!.say)
  await page.reload()
  await expect(page.locator('.result-card')).toContainText(GOALS[0]!.say)
  await expect(page.locator('.result-card')).toContainText('You locked your choices')
})

test('one word off or only another group tried it, so the visitor draws all five', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const other = { ...run, id: 'other', group: 'Group 2', rounds: [rounds[0], { ...rounds[1], wording: when }] }
  await page.addInitScript(content => {
    Object.assign(window, { duckSeason: { address: '/solo/practice/', season: { content, examples: [content], data: { madeUp: true, habits: [] } } } })
  }, { ...sample, recorded: [run, other] })
  await page.goto('/')
  await press(page, 'Draw what you would do')
  await press(page, 'Skip drawing')
  await press(page, 'Change the words')
  await expect(page.getByRole('radio', { name: /Say who. They tried this/ })).toBeChecked()
  await page.getByRole('radio', { name: /Say when/ }).check()
  await expect(page.locator('form')).toContainText('Nobody has answered this yet.')
  await page.getByLabel('New sentence').fill(retry.replace('now', 'later'))
  await expect(page.locator('form')).toContainText('Nobody has answered this yet.')
  await press(page, 'Try it on a similar round')
  await expect(page.locator('main')).toContainText('All five are you.')
  await expect(page.getByText(/Skip drawing/)).toHaveCount(0)
})

test('the recorded goal stays on the way to the card', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await withRecording(page)
  await page.goto('/')
  await press(page, 'Draw what you would do')
  await press(page, 'Skip drawing')
  await expect(page.getByRole('button', { name: 'Hear the coach' })).toHaveCount(0)
  await expect(page.locator('audio')).toHaveCount(0)
  const goal = GOALS[2]!.say
  await expect(page.locator('.reveal')).toContainText(goal)
  await press(page, 'Finish with these words')
  await expect(page.locator('form')).toContainText(goal)
  await press(page, 'Make the card')
  const card = page.locator('.result-card')
  await expect(card).toContainText(goal)
  await page.reload()
  await expect(card).toContainText('Nobody uses an ability here when we go in unless they move it.')
  await expect(card).toContainText('You locked your choices')
  await expect(card).not.toContainText('do not match the seal')
})

test('keyboard keeps your arrow beside the first five and shows a worse retry', async ({ page }) => {
  const faults = watch(page)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await withRecording(page)
  const press = async (name: string) => {
    await tab(page, page.getByRole('button', { name, exact: true }))
    await page.keyboard.press('Enter')
  }
  for (const width of [320, 390, 768, 1366]) {
    await page.setViewportSize({ width, height: 800 })
    await page.goto('/')
    await press('Draw what you would do')
    await expect(page.getByText(retry, { exact: false })).toHaveCount(0)
    await tab(page, page.getByLabel(/No drawing/))
    await page.keyboard.type('Back')
    await expect(page.getByLabel(/No drawing/)).toHaveValue('Back yard')
    await press('Lock my arrow')
    await expect(page.locator('h1')).toHaveText('Nobody moved.')
    await expect(page.getByText('None of the five went this way.')).toBeVisible()
    const map = page.locator('.reveal-map svg.map')
    await expect(map.locator('[data-arrow]')).toHaveCount(6)
    await expect(map.locator('[data-dot="You"]')).toHaveCount(1)
    await expect(page.locator('[data-said] u')).toHaveText('clear')
    await expect(page.locator('[data-said]')).toContainText('1 of 5 was guessing. 4 did not say.')
    await expect(page.locator('.reveal')).toContainText('Players said')
    await press('Play it back')
    const slider = page.getByRole('slider')
    await slider.press('ArrowRight')
    await expect(slider).toHaveValue('0.5')
    await expect(map.locator('[data-dot="You"]')).toHaveCount(1)
    await press('Where the player stood')
    await expect(page.locator('[data-stood-note]')).toContainText('The player stood here in these rounds.')
    await press('Where the player stood')
    // The big title keeps clear of the menu button above it.
    const top = (await page.locator('h1').boundingBox())!.y - (await page.locator('main').boundingBox())!.y
    expect(top, `title at ${width}`).toBeGreaterThanOrEqual(16)
    const comparison = page.getByRole('region', { name: 'They tried again' })
    await expect(comparison).toBeVisible()
    await expect(page.getByRole('button', { name: 'I read it differently' })).toHaveCount(0)
    const cards = comparison.locator('section')
    await expect(cards).toHaveCount(2)
    await expect(cards.first()).toContainText(FIRST_WORDS)
    await expect(cards.last()).toContainText(retry)
    await expect(cards.last()).toContainText('The words left this open.')
    for (const card of [cards.first(), cards.last()]) {
      await expect(card.locator('[data-arrow]')).toHaveCount(5)
      await expect(card).toContainText('5 people, Jan 2, 2030')
    }
    await expect(page.locator('[data-arrow]')).toHaveCount(16)
    await expect(comparison).not.toContainText(/proved|works|live round|All five are you/i)
    await fits(page)
    await page.reload()
    await expect(comparison).toBeVisible()
    await tab(page, page.getByRole('button', { name: 'Finish with these words' }))
  }
  expect(faults).toEqual([])
})

test('side by side shows the same five after a lock or skip and keeps the link clean', async ({ page }) => {
  const faults = watch(page)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await withRecording(page, [rounds[0]!, { ...rounds[1]!, wording: FIRST_WORDS, kind: 'same-words' },
    { ...rounds[0]!, wording: retry, kind: 'new-words', sawRoundBefore: true }])
  await page.goto('/together')
  await press(page, 'Show coach and player side by side')
  await press(page, /Lock the words/)
  await expect(page.getByLabel('Phone', { exact: true })).toContainText('Your arrow')
  await expect(page.locator('[data-arrow]')).toHaveCount(0)
  await pick(page, 'Back yard')
  await press(page, 'Lock my arrow')
  const coach = page.getByLabel('Coach screen')
  await expect(coach.locator('[data-arrow]')).toHaveCount(5)
  await expect(page.getByLabel('Phone', { exact: true }).locator('[data-dot="You"]')).toHaveCount(1)
  await expect(page.getByText('None of the five went this way.')).toHaveCount(1)
  await expect(coach).toContainText('3 rounds. Their first look.')
  const link = new URL(page.url())
  expect(link.pathname).toBe('/together')
  expect(link.search).toBe('')
  expect([...new URLSearchParams(link.hash.slice(1))]).toEqual([['round', run.sceneId], ['step', 'reveal'], ['words', FIRST_WORDS]])
  const maps = page.getByLabel('They tried again').locator('svg.map')
  await expect(maps).toHaveCount(3)
  const sizes = await maps.evaluateAll(nodes => nodes.map(node => {
    const rect = node.getBoundingClientRect()
    return [Math.round(rect.width), Math.round(rect.height)]
  }))
  expect(sizes[0]![0]).toBeGreaterThan(0)
  expect(sizes).toEqual([sizes[0], sizes[0], sizes[0]])
  await fits(page)
  await page.reload()
  await expect(coach.locator('[data-arrow]')).toHaveCount(5)
  await expect(page.locator('[data-dot="You"]')).toHaveCount(1)
  await page.goBack()
  await press(page, 'Skip drawing')
  await expect(page.getByText('You skipped this one.')).toHaveCount(1)
  await expect(page.locator('[data-dot="You"]')).toHaveCount(0)
  await expect(coach.locator('[data-arrow]')).toHaveCount(5)
  await expect(page.locator('h1')).toHaveText('Nobody moved.')
  await press(page, 'Start over')
  await expect(page.getByRole('button', { name: 'Show coach and player side by side' })).toBeVisible()
  expect(new URL(page.url()).pathname + new URL(page.url()).hash).toBe('/together')
  await expect(page.locator('[data-arrow]')).toHaveCount(0)
  expect(faults).toEqual([])
})

test('declining the closest words keeps the typed words and starts with empty seats', async ({ page }) => {
  await withRecording(page)
  await page.goto('/')
  await press(page, 'Use my words')
  const text = 'Somebody clear the alarm box first.'
  await page.getByLabel('Your sentence').fill(text)
  await expect(page.getByText(/Is this what you mean/)).toContainText(FIRST_WORDS)
  await page.getByRole('button', { name: 'No', exact: true }).press('Enter')
  await expect(page.getByText(/Nobody has answered this yet/)).toBeVisible()
  await expect(page.getByLabel('Your sentence')).toHaveValue(text)
  await press(page, 'Draw what you would do')
  await expect(page.locator('main')).toContainText('All five are you.')
  await expect(page.locator('[data-arrow]')).toHaveCount(0)
  await expect(page.getByText(/Skip drawing/)).toHaveCount(0)
})

test('idle plays the whole recording, then a touch or key gives the same page back', async ({ page }, info) => {
  await withRecording(page, [...rounds, { ...rounds[0]!, sawRoundBefore: true, wording: 'Last try.', reasons: [] }])
  await page.clock.install({ time: 0 })
  await page.clock.pauseAt(10_000)
  await page.goto('/', { waitUntil: 'networkidle' })
  await page.clock.runFor(400) // React waits up to 300 ms before it shows a second late part.
  const snapshot = () => page.evaluate(() => [location.href, history.state, { ...sessionStorage }, scrollY])
  await page.clock.fastForward(3000)
  await page.mouse.move(10, 10)
  const before = await snapshot()
  const demo = page.locator('[data-idle-demo]')
  await page.clock.fastForward(60_000)
  await expect(demo).toContainText('Recorded run, not you')
  await expect(demo).toContainText(FIRST_WORDS)
  await page.clock.runFor(8300)
  await expect(demo).toContainText(retry)
  await page.clock.runFor(14_000)
  await expect(demo).toContainText('Last try.')
  await expect(demo).toContainText('They saw this round before.')
  await expect(demo.locator('[data-arrow]')).toHaveCount(5)
  await expect(demo.locator('.card')).toBeInViewport({ ratio: 1 })
  await page.clock.runFor(2000)
  await expect(demo).toContainText('Nobody uses an ability here when we go in unless they move it.')
  if (info.project.use.hasTouch) await page.touchscreen.tap(100, 100)
  else await page.keyboard.press('Enter')
  await expect(demo).toHaveCount(0)
  expect(await snapshot()).toEqual(before)
})

test('without a recording one person can draw all five side by side', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/together')
  await press(page, 'Show coach and player side by side')
  await press(page, /Lock the words/)
  await expect(page.locator('main')).toContainText('All five are you.')
  for (let seat = 1; seat <= 5; seat++) {
    await expect(page.getByLabel('Phone, seat ' + seat)).toBeVisible()
    await press(page, 'Stay here')
    await press(page, 'Lock my arrow')
  }
  await expect(page.getByLabel('Big screen').locator('[data-arrow]')).toHaveCount(5)
  await expect(page.getByLabel('Coach screen')).toContainText('All five are you.')
  await expect(page.getByLabel('Phone, seat 5').locator('[data-dot="You"]')).toHaveCount(1)
  const link = page.url()
  expect([...new URLSearchParams(new URL(link).hash.slice(1))]).toEqual([['round', run.sceneId], ['step', 'reveal'], ['words', FIRST_WORDS]])
  const fresh = await page.context().newPage()
  try {
    await fresh.goto(link)
    await expect(fresh.getByLabel('Phone', { exact: true })).toContainText('Seat 1 of 5')
    await expect(fresh.locator('[data-arrow]')).toHaveCount(0)
  } finally { await fresh.close() }
})

test('a shared recording plays from the dots and skips to the end without a visitor', async ({ page }) => {
  await withRecording(page)
  await page.clock.install({ time: 0 })
  await page.clock.pauseAt(10_000)
  const link = '/#' + new URLSearchParams({ round: run.sceneId, step: 'reveal', words: FIRST_WORDS })
  await page.goto(link, { waitUntil: 'networkidle' })
  await page.clock.runFor(400) // React waits up to 300 ms before it shows a second late part.
  const reveal = page.locator('.reveal')
  await expect(reveal.locator('.reveal-said').locator('..')).toHaveAttribute('data-on', 'false')
  await expect(reveal.locator('[data-dot="You"]')).toHaveCount(0)
  await page.clock.runFor(1200)
  await expect(reveal.locator('.reveal-map [data-arrow]')).toHaveCount(5)
  await expect(reveal.locator('.reveal-said').locator('..')).toHaveAttribute('data-on', 'false')
  await page.mouse.click(2, 2)
  await expect(reveal.getByRole('button', { name: 'Change the words' })).toBeVisible()
  await expect(reveal).toContainText('5 people, Jan 2, 2030')
  await expect(reveal).not.toContainText('You skipped this one.')
  await press(page, 'Change the words')
  await expect(page).toHaveURL(/step=reword/)
  const reword = page.url()
  await page.goto('/')
  await page.goto(reword, { waitUntil: 'networkidle' })
  await page.clock.runFor(400)
  await expect(page.getByRole('button', { name: 'Try it on a similar round' })).toBeVisible()
  await page.goto(link.replace('step=reveal', 'step=last'), { waitUntil: 'networkidle' })
  await page.clock.runFor(400)
  await expect(page.getByRole('button', { name: 'Make the card' })).toBeVisible()
})

test('a link opens the recording that the sender chose, not the first one with the same words', async ({ page }) => {
  const faults = watch(page)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.addInitScript(content => {
    Object.assign(window, { duckSeason: { address: '/solo/practice/', season: { content, examples: [content], data: { madeUp: true, habits: [] } } } })
  }, { ...sample, recorded: [run, { ...run, id: 'second', recordedOn: '2030-01-03', rounds: rounds.map(r => ({ ...r, recordedOn: '2030-01-03' })) }] })
  await page.goto('/#' + new URLSearchParams({ round: run.sceneId, step: 'draw', words: FIRST_WORDS, run: 'second' }))
  await press(page, 'Skip drawing')
  await expect(page.locator('.reveal')).toContainText('Recorded run, 5 people, Jan 3, 2030.')
  await expect(page.locator('.reveal')).not.toContainText('Jan 2, 2030')
  expect(faults).toEqual([])
})
