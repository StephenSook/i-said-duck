import { expect, test, type Page } from '@playwright/test'
import { answerAllFive, enter, finish, fits, lock, pick, press, tab } from './help.ts'

test.use({ reducedMotion: 'reduce' })

async function reveal(page: Page, place?: string) {
  if (place) {
    await pick(page, place)
    await page.getByLabel(/Use an ability/).selectOption('Drone')
    if (place === 'Far shed') await page.getByLabel(/Where on your path/).fill('0.5')
  } else await press(page, 'Stay here')
  await lock(page).click()
  await press(page, 'Show it with 1 of 5')
  await expect(page.getByRole('button', { name: 'Finish with these words' })).toBeVisible()
}

async function begin(page: Page, words?: string) {
  await page.goto('/')
  if (words) {
    await press(page, 'Use my words')
    await page.getByLabel('Your sentence').fill(words)
  }
  await press(page, 'Draw what you would do')
}

async function retry(page: Page, words: string, again = false) {
  await press(page, again ? 'Change the words again' : 'Change the words')
  await page.getByLabel('New sentence').fill(words)
  await press(page, 'Try it on a similar round')
  await reveal(page)
  await press(page, 'Put both side by side')
}

test('save both tries and open the team link with empty seats', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await begin(page)
  await reveal(page, 'The corner')
  await retry(page, 'Wait + look & go #2?')
  const last = page.getByRole('button', { name: 'Finish with these words' })
  await expect(last).toBeInViewport({ ratio: 1 })
  const save = page.getByRole('button', { name: 'Save as picture' })
  await tab(page, save)
  const [file] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Enter')])
  expect(file.suggestedFilename()).toBe('side-by-side.png')
  expect(await file.failure()).toBeNull()
  await enter(last)
  await finish(page)
  await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', {
    value: { writeText: (text: string) => { document.body.dataset.copy = text } },
  }))
  await enter(page.getByRole('button', { name: 'Copy for team chat' }))
  const chat = (await page.locator('body').getAttribute('data-copy'))!
  expect(chat).toContain('\nWatch:\n')
  const link = chat.split('\n').at(-1)!.replace('Try it yourself: ', '')
  expect(link).toBe(new URL(page.url()).origin + '/?practice#round=pond-2&step=draw&words=Wait+%2B+look+%26+go+%232%3F')
  await page.goto(link)
  await expect(page.getByRole('heading', { name: 'Seat 1 of 5' })).toBeVisible()
  await expect(page.locator('main')).toContainText('Wait + look & go #2?')
})

test('one clock steps both maps and stops each at its own end', async ({ page }) => {
  await begin(page)
  await reveal(page, 'The corner')
  await retry(page, 'Wait here.')
  const clock = page.getByRole('slider', { name: 'Round time' })
  const times = page.locator('section.card [data-second]')
  await expect(clock).toHaveValue('0')
  await enter(page.getByRole('button', { name: 'Step 1 s' }))
  await expect(times).toHaveText(['Second 1', 'Second 1'])
  await clock.press('ArrowRight')
  await expect(times).toHaveText(['Second 1.5', 'Second 1.5'])
  await expect(page.locator('section.card [data-arrow]')).toHaveCount(2)
  await clock.press('End')
  await expect(times).toHaveText(['Second 19 (end)', 'Second 18 (end)'])
  for (const width of [320, 390, 768, 1366]) {
    await page.setViewportSize({ width, height: 768 })
    await fits(page)
    const maps = page.locator('section.card svg.map')
    const first = await maps.first().boundingBox()
    const last = await maps.last().boundingBox()
    if (width < 768) expect(last!.y).toBeGreaterThan(first!.y + first!.height)
    else expect(last!.x).toBeGreaterThan(first!.x + first!.width)
    await maps.last().scrollIntoViewIfNeeded()
    await expect(clock).toBeInViewport()
  }
  await clock.press('Home')
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await press(page, /^Play$/)
  await expect.poll(async () => Number(await clock.inputValue())).toBeGreaterThan(0)
  await press(page, /^Pause$/)
  const paused = await clock.inputValue()
  await expect(times).toHaveText(['Second ' + paused, 'Second ' + paused])
})

test('Go, Go, Wait compares the same Pondside round again', async ({ page }) => {
  await begin(page, 'Go')
  await reveal(page)
  await expect(page).toHaveURL(/round=pond-1/)
  await retry(page, 'Go')
  await expect(page.locator('section.card').getByText('Counted in made-up rounds')).toHaveCount(2)
  await expect(page).toHaveURL(/round=pond-2/)
  await retry(page, 'Wait', true)
  await expect(page).toHaveURL(/round=pond-1/)
  await expect(page.locator('main')).not.toContainText('similar rounds')
  await expect(page.locator('main')).toContainText('same round again')
  await fits(page)
})

test('the sixth single answer leaves only the last line', async ({ page }) => {
  await begin(page)
  await reveal(page)
  for (let n = 2; n <= 6; n++) await retry(page, 'Go ' + n, n > 2)
  await expect(page.getByText('That was the last round.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Change the words again' })).toHaveCount(0)
  await press(page, 'Finish with these words')
  await expect(page.getByRole('button', { name: 'Make the card' })).toBeVisible()
})

test('a stationary seat leaves the spot open until the check ends', async ({ page }) => {
  await begin(page)
  await reveal(page)
  await press(page, 'Play it back')
  for (const [second, status] of [['17.9', 'Open'], ['18', 'After the check'], ['18.1', 'After the check'], ['19', 'After the check']] as const) {
    await page.getByLabel(/^Second/).fill(second)
    await expect(page.locator('[data-spot] text').first()).toHaveText(status)
  }
})

test('the coach resolves two seat names before anyone gets a job', async ({ page }) => {
  await begin(page)
  await reveal(page, 'The corner')
  await press(page, 'Finish with these words')
  await page.getByLabel('Who checks it?').fill('Seat 1 after seat 2 calls')
  await press(page, 'Make the card')
  await expect(page.getByLabel('Which seat?')).toHaveValue('')
  await page.getByLabel('Which seat?').selectOption('Seat 1')
  await press(page, 'Make the card')
  const lines = page.locator('.print section li')
  await expect(lines).toHaveCount(5)
  await expect(lines.filter({ hasText: 'This is your job.' })).toHaveCount(1)
  await expect(lines.first()).toContainText('This is your job.')
})

for (const [goal, plan, mine] of [
  ['Nobody spends', 'Nobody uses an ability here', 'Save your abilities'],
  ['Everyone goes', 'Everybody goes around it', 'Stay clear'],
] as const) test('alone by keyboard, the card follows ' + goal, async ({ page }) => {
  const button = (name: string) => page.getByRole('button', { name })
  const sizes = async () => {
    for (const width of [320, 390, 768, 1366]) {
      await page.setViewportSize({ width, height: 800 })
      await fits(page)
    }
  }
  await page.goto('/')
  await enter(button('Use my words'))
  await page.getByLabel('Your sentence').fill(plan + '.')
  await page.getByLabel('One person clears').press('Space')
  await page.getByLabel(goal).press('Space')
  await enter(button('Draw what you would do'))
  const place = page.getByLabel(/No drawing/)
  await place.press('b')
  await expect(place).toHaveValue('Back yard')
  await enter(lock(page))
  for (let seat = 2; seat <= 5; seat++) {
    await expect(page.getByRole('heading', { name: `Seat ${seat} of 5` })).toBeVisible()
    await enter(button('Stay here'))
    await enter(lock(page))
  }
  await enter(button('Skip'))
  await enter(button('Finish with these words'))
  await expect(page.getByLabel(/Who checks|Which seat|With what/)).toHaveCount(0)
  await expect(page.locator('form')).toContainText(plan)
  await sizes()
  await tab(page, page.getByLabel('When?'))
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.type('on entry')
  await tab(page, page.getByLabel('Change this if'))
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.type('they move the trap')
  await tab(page, button('Make the card'))
  await page.keyboard.press('Enter')
  const card = page.locator('.print')
  const line = plan + ' on entry unless they move the trap.'
  await expect(card).toContainText(line)
  await expect(card.locator('section li').filter({ hasText: mine })).toHaveCount(5)
  await expect(card).not.toContainText(/checks?|drone|your job|One person/i)
  await sizes()
  await page.reload()
  await expect(card).toContainText(line)
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: (text: string) => { document.body.dataset.copied = text } } })
    const fill = CanvasRenderingContext2D.prototype.fillText
    CanvasRenderingContext2D.prototype.fillText = function (text, ...args) {
      document.body.dataset.picture = (document.body.dataset.picture ?? '') + text + ' '
      fill.call(this, text, ...args)
    }
  })
  await enter(button('Copy for team chat'))
  const [file] = await Promise.all([page.waitForEvent('download'), enter(button('Save as picture'))])
  expect(file.suggestedFilename()).toMatch(/\.png$/)
  for (const key of ['copied', 'picture']) expect(await page.locator('body').getAttribute('data-' + key)).toContain(line)
  await page.emulateMedia({ media: 'print' })
  await expect(card.getByText(line)).toBeVisible()
})

test('a coach can give the next check to a different seat', async ({ page }) => {
  await begin(page)
  await reveal(page, 'The corner')
  await expect(page.locator('.reveal h1')).toHaveText('Seat 1 has the job.')
  await enter(page.getByRole('button', { name: 'Finish with these words' }))
  await page.getByLabel('Who checks it?').fill('Seat 2')
  await enter(page.getByRole('button', { name: 'Make the card' }))
  const card = page.locator('.print')
  await expect(card).toContainText('The coach chose Seat 2. Seat 2 checks it with')
  await expect(card.locator('section li').first()).toContainText('You drew the corner. Leave the check to Seat 2.')
  await expect(card.locator('section li').nth(1)).toContainText('This is your job.')
  for (const width of [320, 390, 768, 1366]) {
    await page.setViewportSize({ width, height: 800 })
    await fits(page)
  }
})

test('a call that names a seat says when another seat cleared it', async ({ page }) => {
  await begin(page, 'Seat 2, clear the alarm box before we go in.')
  await reveal(page, 'The corner')
  const title = page.locator('.reveal h1')
  const call = page.locator('.reveal .big-line')
  await expect(title).toHaveText('Seat 1 cleared it.')
  await expect(call).toHaveText('The words named seat 2. Seat 1 did it.')
  await expect(page.locator('main')).not.toContainText('has the job')
  for (const width of [320, 390, 1366]) {
    await page.setViewportSize({ width, height: 800 })
    await expect(title).toBeVisible()
    await expect(call).toBeVisible()
    await fits(page)
  }
  await press(page, 'Finish with these words')
  await page.getByLabel('Who checks it?').fill('Seat 3')
  await press(page, 'Make the card')
  const lines = page.locator('.print section li')
  await expect(page.locator('.print')).toContainText('The words named seat 2. Seat 1 did it.')
  await expect(lines.nth(1)).toHaveText('Seat 2. No arrow from you in this one. Seat 3 checks the corner.')
  await expect(lines.nth(3)).toContainText('No change for you.')
  for (const width of [320, 390, 1366]) {
    await page.setViewportSize({ width, height: 800 })
    await fits(page)
  }
})

test('an uncertain positive needs a coach choice that prints with the card', async ({ page }) => {
  await begin(page)
  await reveal(page, 'Far shed')
  await expect(page.locator('main')).toContainText('Too close to call')
  await expect(page.locator('main')).toContainText('we do not score it')
  const reading = await page.evaluate(() => JSON.parse(sessionStorage['duck-step-' + history.state.usr.step]).room.shown[0].reading)
  expect(reading).toMatchObject({ sure: false, goalsMet: [true] })
  await press(page, 'Finish with these words')
  await press(page, 'Make the card')
  await expect(page.getByLabel('Which seat?')).toHaveValue('')
  await page.getByLabel('Which seat?').selectOption('Seat 3')
  await press(page, 'Make the card')
  await expect(page.locator('.print')).toContainText('The coach chose Seat 3. The drawing did not settle it.')
  await expect(page.locator('.print section li').nth(2)).toContainText('This is your job.')
  await fits(page)
  await page.emulateMedia({ media: 'print' })
  await expect(page.getByText(/The coach chose Seat 3/)).toBeVisible()
})

test('the coach can also leave an uncertain job open', async ({ page }) => {
  await begin(page)
  await reveal(page, 'Far shed')
  await press(page, 'Finish with these words')
  await page.getByLabel('Leave this open on purpose.').check()
  await press(page, 'Make the card')
  await expect(page.locator('.print')).toContainText('The drawing did not settle it. Still open: nobody has this job.')
  await expect(page.locator('.print')).not.toContainText('This is your job.')
})

test('a retired habit starts fresh once and explains why', async ({ page }) => {
  await begin(page)
  await reveal(page)
  await page.evaluate(() => {
    const key = 'duck-step-' + history.state.usr.step
    const saved = JSON.parse(sessionStorage[key])
    saved.room.shown[0].notes.habitId = 'retired'
    sessionStorage.setItem(key, JSON.stringify(saved))
  })
  await page.reload()
  const draw = page.getByRole('button', { name: 'Draw what you would do' })
  await expect(draw).toBeVisible()
  await expect(page.locator('main')).toContainText('started a new practice')
  await page.reload()
  await expect(draw).toBeVisible()
  await expect(page.locator('main')).not.toContainText('started a new practice')
  await press(page, 'Draw what you would do')
  await expect(lock(page)).toBeVisible()
})

test('three answers stay one person on the reveal and card', async ({ page }) => {
  await begin(page)
  for (let i = 0; i < 3; i++) {
    await press(page, 'Stay here')
    await lock(page).click()
  }
  await press(page, 'Show it with 3 of 5')
  const line = '1 person alone. 3 seats answered. 1 round. Your first look in this session.'
  await expect(page.locator('.reveal')).toContainText(line)
  await expect(page.locator('[data-empty-uniform]')).toHaveCount(1)
  await expect(page.locator('.reveal')).toContainText('Seats 4 and 5: no answer.')
  await expect(page.locator('.reveal [data-said]')).toHaveCount(0)
  await press(page, 'Finish with these words')
  await finish(page)
  await expect(page.locator('.print')).toContainText(line)
})

test('five plans keep every destination with large text and a keyboard', async ({ page }) => {
  await begin(page)
  await answerAllFive(page, ['Back yard', 'Far shed', 'Home wall', 'stay', 'Middle gap'])
  await expect(page.locator('.plans tbody tr')).toHaveCount(5)
  await expect(page.getByText('2 more plans')).toHaveCount(0)
  await enter(page.locator('.reveal-said summary'))
  await expect(page.locator('.reveal-said details[open] p')).toContainText('Same place')
  await expect(page.locator('.reveal-said')).toContainText('Middle gap')
  await expect(page.locator('.reveal-said')).toContainText('Stays put')
  await expect(page.locator('.reveal')).toContainText('1 person alone. All five are you.')
  await expect(page.locator('.reveal .button:not(.quiet)')).toHaveCount(1)
  await page.addStyleTag({ content: 'html { font-size: 200% }' })
  const check = async (selector: string) => {
    for (const width of [320, 390, 768, 1366]) {
      await page.setViewportSize({ width, height: 800 })
      await fits(page)
      const outside = await page.locator(selector).evaluateAll(nodes => nodes.filter(el => {
        const box = el.getBoundingClientRect()
        return box.width && (box.left < -1 || box.right > innerWidth + 1)
      }).map(el => el.className))
      expect(outside, String(width)).toEqual([])
    }
  }
  await check('.reveal :is(table, th, td, button, summary, p, .strip-entry b)')
  await press(page, 'Change the words')
  await page.getByLabel('New sentence').fill('Wait.')
  await press(page, 'Try it on a similar round')
  await reveal(page)
  await press(page, 'Put both side by side')
  await check('main section, main button, main p')
  await press(page, 'Finish with these words')
  await finish(page)
  await check('.print :is(li, span, button, p)')
})
