import { expect, test, type Page } from '@playwright/test'
import { answerAllFive, draw, finish, fits, lock, openTabs, press, sayIt } from './help.ts'

async function one(page: Page) {
  await press(page, 'Draw what you would do')
  await press(page, 'Stay here')
  await lock(page).click()
  await press(page, 'Show it with 1 of 5')
}

async function write(page: Page, text: string) {
  await page.goto('/')
  await press(page, 'Use my words')
  await page.getByLabel('Your sentence').fill(text)
}

test('the logo leaves no answers for the next person on Back', async ({ page }) => {
  await write(page, 'Wait by the door.')
  await one(page)
  await expect(page.locator('[data-arrow]')).toHaveCount(1)
  await press(page, 'Finish with these words')
  await finish(page)
  await expect(page.locator('.print')).toBeVisible()
  await page.getByRole('link', { name: 'I Said Duck, first page' }).press('Enter')
  const start = page.getByRole('button', { name: 'Draw what you would do' })
  await expect(start).toBeVisible()
  for (let i = 0; i < 3; i++) {
    await page.goBack()
    await expect(start).toBeVisible()
    await expect(page.locator('.print, [data-arrow]')).toHaveCount(0)
    await expect(page.locator('main')).not.toContainText('Wait by the door.')
    if (i === 0) await page.reload()
  }
})

test('a matching practice assigns the job after an open one', async ({ page }) => {
  await page.goto('/')
  await one(page)
  await press(page, 'Finish with these words')
  await page.getByLabel(/Leave this open/).check()
  await expect(page.getByLabel('Who checks it?')).toHaveCount(0)
  await write(page, 'Wait here')
  await page.getByLabel('One person clears').uncheck()
  await page.getByLabel('Nobody spends').check()
  await press(page, 'Draw what you would do')
  await answerAllFive(page, Array(5).fill('stay'))
  await press(page, 'Finish with these words')
  await page.getByLabel('Give one player the job').check()
  await expect(page.getByLabel('Who checks it?')).toHaveValue('')
  await page.getByLabel('Who checks it?').fill('Seat 2')
  await press(page, 'Make the card')
  await expect(page.locator('.print')).toContainText('The coach chose Seat 2. Seat 2 checks it')
  await expect(page.locator('.print section li').nth(1)).toContainText('This is your job.')
})

test('rewriting starts from this practice', async ({ page }) => {
  await page.goto('/')
  await one(page)
  await press(page, 'Change the words')
  await page.getByLabel(/Same words again/).check()
  await write(page, 'Completely new')
  await one(page)
  await press(page, 'Change the words')
  await expect(page.getByLabel('New sentence')).toHaveValue('Completely new')
})

test('the coach reloads both the sentence and the marked answers', async ({ page }) => {
  await page.goto('/coach')
  await press(page, 'Write the sentence')
  const field = page.getByLabel('One sentence for tomorrow')
  await field.fill('a'.repeat(200))
  await page.getByLabel('One person clears').uncheck()
  await page.getByLabel('Everyone goes').check()
  await page.reload()
  await expect(field).toHaveValue('a'.repeat(200))
  expect.soft(await page.getByLabel('Everyone goes').isChecked()).toBe(true)
  await field.fill('Go around')
  await press(page, /Lock the words/)
  await expect(page.locator('.sealed')).toContainText('Everyone goes around it')
  await expect(page.locator('.sealed')).not.toContainText('One person clears')
})

async function reason(page: Page) {
  await page.goto('/together')
  await page.getByLabel('One sentence for tomorrow').fill('Re-check now')
  await press(page, /Lock the words/)
  await draw(page, 5, 0)
  await lock(page).click()
  await press(page, 'Re-check')
  await press(page, 'I chose this')
  await press(page, 'Skip')
  await expect(page.getByRole('heading', { name: 'Locked in' })).toBeVisible()
}

test('handoff hides marks and completed arrows', async ({ page }) => {
  await reason(page)
  await press(page, 'Seat 2')
  await expect(lock(page)).toBeVisible()
  expect.soft(await page.getByText(/One person clears/).count()).toBe(0)
  const first = page.getByRole('button', { name: 'Seat 1' })
  await expect(first).toBeDisabled()
  await expect(page.getByRole('button', { name: 'Show coach and player side by side' })).toHaveCount(0)
  await expect(page.getByLabel('Your own arrow')).toHaveCount(0)
})

test('a locked arrow stays when the player passes without giving a reason', async ({ page }) => {
  await page.goto('/together')
  await page.getByLabel('One sentence for tomorrow').fill('Re-check now')
  await press(page, /Lock the words/)
  await press(page, 'Stay here')
  await lock(page).click()
  await expect(page.getByText('Which word did you act on?')).toBeVisible()
  const next = page.getByRole('button', { name: 'Take seat 2' })
  await expect(next).toBeEnabled()
  await next.click()
  await expect(page.getByLabel('Phone, seat 2')).toBeVisible()
  await page.reload()
  await press(page, "I'm seat 2")
  await expect(page.getByRole('button', { name: 'Seat 1 taken' })).toBeDisabled()
  await press(page, 'Give it to the coach')
  await press(page, 'Show it with 1 of 5')
  await expect(page.getByLabel('Big screen').locator('[data-arrow="1"]')).toBeVisible()
})

test('another opponent keeps the typed words and the marks', async ({ page }) => {
  await write(page, 'My own words')
  await page.getByLabel('Everyone goes').check()
  const pick = page.getByLabel('Opponent')
  const other = await pick.locator('option:not(:checked)').first().getAttribute('value')
  await pick.focus()
  await pick.selectOption(other)
  await expect(pick).toHaveValue(other!)
  await expect(page.getByLabel('Your sentence')).toHaveValue('My own words')
  await expect(page.getByLabel('Everyone goes')).toBeChecked()
  await expect(pick).toBeFocused()
  await page.reload()
  await expect(page.getByLabel('Your sentence')).toHaveValue('My own words')
})

test('the selected hyphenated word is underlined', async ({ page }) => {
  await reason(page)
  await press(page, 'Show it with 1')
  await expect(page.locator('[data-said]')).toContainText('Re-check now')
  await expect(page.locator('[data-said] u')).toHaveText('Re-check')
})

test('the coach can fix a long word before anyone draws', async ({ page }) => {
  await page.goto('/together')
  const field = page.getByLabel('One sentence for tomorrow')
  await field.fill('a'.repeat(141))
  await press(page, /Lock the words/)
  await expect(page.getByRole('alert')).toContainText('140')
  await field.fill('ここで待つ'.repeat(35))
  await press(page, /Lock the words/)
  await press(page, 'Stay here')
  await lock(page).click()
  await page.locator('button.word[aria-pressed]').filter({ hasText: /ここ/ }).first().click()
  await press(page, 'I chose this')
  await expect(page.getByRole('button', { name: 'Skip' })).toBeVisible()
})

test('a wall clock rollback cannot extend the reveal delay', async ({ context }) => {
  const { coach, players } = await openTabs(context, { seats: 1, big: false })
  await coach.clock.install()
  await sayIt(coach, 'Wait here')
  await press(players[0]!, 'Stay here')
  await lock(players[0]!).click()
  await expect(coach.getByText(/0 of 1 said why/)).toBeVisible()
  await coach.clock.setFixedTime(new Date(Date.now() - 3_600_000))
  await coach.clock.fastForward(31_000)
  await expect(coach.getByRole('button', { name: 'Show it with 1 of 5' })).toBeEnabled()
  await press(coach, 'Show it with 1 of 5')
  await expect(coach.getByText(/1 stayed put/).first()).toBeVisible()
})

test('lifting another finger leaves the drawing finger in control', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone')
  test.skip(!!process.env.E2E_ENGINE && process.env.E2E_ENGINE !== 'chromium', 'Only Chromium lets a test use two fingers.')
  await page.goto('/')
  await press(page, 'Draw what you would do')
  const dot = page.locator('[data-dot="You"] > :is(rect, circle)').first()
  await dot.scrollIntoViewIfNeeded()
  const box = (await dot.boundingBox())!
  const touch = await page.context().newCDPSession(page)
  const point = (dx: number, dy = 0) => ({ x: box.x + box.width / 2 + dx, y: box.y + box.height / 2 + dy, id: dy ? 2 : 1 })
  const stroke = async (extra: boolean) => {
    const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', ...touchPoints: ReturnType<typeof point>[]) => touch.send('Input.dispatchTouchEvent', { type, touchPoints })
    await send('touchStart', point(0))
    await send('touchMove', point(15))
    if (extra) {
      await send('touchStart', point(15), point(0, 30))
      await send('touchEnd', point(0, 30))
    }
    await send('touchMove', point(30))
    await send('touchEnd')
    await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))))
    return page.evaluate(() => JSON.parse(sessionStorage[Object.keys(sessionStorage).find(k => k.startsWith('duck-draft-alone'))!]).path.at(-1).x as number)
  }
  const control = await stroke(false)
  expect(control).toBeGreaterThan(12)
  expect(await stroke(true)).toBeCloseTo(control)
})

test('the side by side demonstration is an explicit choice', async ({ page }) => {
  await page.goto('/together')
  await press(page, 'Show coach and player side by side')
  await press(page, /Lock the words/)
  await expect(page.getByText(/^Demonstration\./)).toContainText('All five are you.')
  await expect(page.locator('.sealed')).toContainText('One person clears')
  await expect(lock(page)).toBeVisible()
  await expect(page.getByLabel('Big screen')).toBeVisible()
})

test('solo reload restores marks even with the example words, a fresh visit clears them', async ({ page }) => {
  await page.goto('/')
  await press(page, 'Use my words')
  await page.getByLabel('One person clears').uncheck()
  await page.getByLabel('Everyone goes').check()
  await page.reload()
  await expect(page.getByLabel('Everyone goes')).toBeChecked()
  await page.getByLabel('Your sentence').fill('Old words')
  await page.goto('/')
  await press(page, 'Use my words')
  await expect(page.getByLabel('Your sentence')).not.toHaveValue('Old words')
  await expect(page.getByLabel('One person clears')).toBeChecked()
  await expect(page.getByLabel('Everyone goes')).not.toBeChecked()
})

test('a damaged draft survives a blocked backup and the next edit retries', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await write(page, 'Draft')
  const key = await page.evaluate(() => {
    const key = Object.keys(sessionStorage).find(k => k.startsWith('duck-words-'))!
    sessionStorage.setItem(key, '{broken')
    return key
  })
  await page.reload()
  await press(page, 'Use my words')
  await page.evaluate(key => {
    const write = Storage.prototype.setItem
    Storage.prototype.setItem = function (name, value) {
      if (name === key + '-damaged') {
        Storage.prototype.setItem = write
        throw new DOMException('full', 'QuotaExceededError')
      }
      write.call(this, name, value)
    }
  }, key)
  await page.getByLabel('Your sentence').fill('Wait here.')
  await expect(page.getByText(/Not saved.*sentence/)).toBeVisible()
  expect(await page.evaluate(key => sessionStorage.getItem(key), key)).toBe('{broken')
  for (const width of [320, 390, 768, 1366]) {
    await page.setViewportSize({ width, height: 900 })
    await fits(page)
  }
  await page.getByLabel('Everyone goes').press('Space')
  await expect(page.getByText(/Not saved.*sentence/)).toHaveCount(0)
  await page.reload()
  await expect(page.getByLabel('Your sentence')).toHaveValue('Wait here.')
  await expect(page.getByLabel('Everyone goes')).toBeChecked()
  expect(await page.evaluate(key => sessionStorage.getItem(key + '-damaged'), key)).toBe('{broken')
})

test('a legacy sentence loads safely and invalid saved selections cannot break the form', async ({ page }) => {
  await write(page, 'Draft')
  const restore = async (draft: unknown) => {
    await page.evaluate(value => {
      const slot = Object.keys(sessionStorage).find(k => k.startsWith('duck-words-'))!
      sessionStorage.setItem(slot, JSON.stringify(value))
    }, draft)
    await page.reload()
  }
  await restore('Wait here')
  await expect(page.getByLabel('Your sentence')).toHaveValue('Wait here')
  await restore({ text: 'Wait again', picked: [99, null] })
  await expect(page.getByLabel('One person clears')).toBeChecked()
  await press(page, 'Draw what you would do')
  await press(page, 'Stay here')
  await expect(lock(page)).toBeEnabled()
  await page.evaluate(() => {
    const slot = Object.keys(sessionStorage).find(k => k.startsWith('duck-draft-alone'))!
    sessionStorage.setItem(slot, JSON.stringify({ path: [null] }))
  })
  await page.reload()
  await expect(lock(page)).toBeDisabled()
  await expect(page.getByText('"Wait again"')).toBeVisible()
})

test('solo and rewrite both stop overlong words and keep the form editable', async ({ page }) => {
  await write(page, 'a'.repeat(141))
  await press(page, 'Draw what you would do')
  await expect(page.getByRole('alert')).toContainText('140')
  await page.getByLabel('Your sentence').fill('Wait here')
  await one(page)
  await press(page, 'Change the words')
  await page.getByLabel('New sentence').fill('b'.repeat(141))
  await press(page, 'Try it on a similar round')
  await expect(page.getByRole('alert')).toContainText('140')
  await page.getByLabel('New sentence').fill('先等一下'.repeat(50))
  await press(page, 'Try it on a similar round')
  await expect(lock(page)).toBeVisible()
})

test('who answered in a shared browser with empty seats, in copy, print and the picture', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await reason(page)
  await press(page, 'Show it with 1 of 5')
  const screen = page.getByLabel('Big screen')
  await expect(screen.locator('.reveal-said .source-tag')).toHaveText('Answers from seats')
  await expect(screen.locator('[data-strip] .source-tag').first()).toHaveText('Answers from seats')
  await expect(screen.locator('[data-arrow]')).toHaveCount(1)
  await expect(screen.locator('.reveal-said')).toContainText('Seats 2, 3, 4 and 5: no answer.')
  await expect(screen).toContainText('1 seat answered.')
  for (const width of [320, 390, 768, 1366]) {
    await page.setViewportSize({ width, height: 900 })
    await fits(page)
  }
  await press(page, 'Finish with these words')
  await finish(page)
  const card = page.locator('.print')
  await page.emulateMedia({ media: 'print' })
  await expect(card.locator('.source-tag').first()).toHaveText('Answers from seats')
  await expect(card).toBeVisible()
  await page.emulateMedia({ media: 'screen' })
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: (text: string) => { document.body.dataset.copied = text } } })
    const fill = CanvasRenderingContext2D.prototype.fillText
    CanvasRenderingContext2D.prototype.fillText = function (text, ...args) {
      document.body.dataset.picture = (document.body.dataset.picture ?? '') + ' ' + text
      fill.call(this, text, ...args)
    }
  })
  await page.getByRole('button', { name: /Copy/ }).press('Enter')
  await expect(page.locator('body')).toHaveAttribute('data-copied', /Answers from seats/)
  const download = page.waitForEvent('download')
  await press(page, 'Save as picture')
  expect((await download).suggestedFilename()).toMatch(/\.png$/)
  await expect(page.locator('body')).toHaveAttribute('data-picture', /Answers from seats/)
})
