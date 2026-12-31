import { expect, test, type Page } from '@playwright/test'
import { answerAllFive, enter, finish, fits, lock, pick, press, whole } from './help.ts'

test.use({ reducedMotion: 'reduce' })

async function reveal(page: Page, leave: number) {
  await page.goto('/')
  await press(page, 'Draw what you would do')
  await answerAllFive(page, ['stay'])
  await expect(page.getByRole('heading', { name: 'Seat 2 of 5' })).toBeVisible()
  await pick(page, 'The corner')
  await page.getByLabel(/Leave at/).fill(String(leave))
  await page.getByLabel('Use an ability?').selectOption('Drone')
  await lock(page).click()
  for (const seat of [3, 4, 5]) {
    await expect(page.getByRole('heading', { name: 'Seat ' + seat + ' of 5' })).toBeVisible()
    await press(page, 'Stay here')
    await lock(page).click()
  }
  await press(page, 'Skip')
  await expect(page.locator('[data-arrow]')).toHaveCount(5)
}

test('one clock suggests a smaller wait and disappears when the job is done', async ({ page }) => {
  await reveal(page, 3)
  await expect(page.getByText('If seat 2 leaves 2 seconds earlier, the job is done.')).toBeVisible()
  await expect(page.locator('[data-what-if]')).toContainText('1 s')
  await fits(page)
  await reveal(page, 1)
  await expect(page.locator('[data-what-if]')).toHaveCount(0)
})

test('the other spot keeps the same arrows and shows its own evidence', async ({ page }) => {
  await reveal(page, 1)
  const paths = () => page.locator('[data-arrow] path').evaluateAll(nodes => nodes.map(p => p.getAttribute('d')))
  const before = await paths()
  expect(before.length).toBeGreaterThan(0)
  await enter(page.getByRole('button', { name: 'What if they move it?' }))
  await expect(page.getByText(/At their other spot: 0 of 1 job still done/)).toBeVisible()
  await expect(page.getByText(/Players did not know about this spot/)).toBeVisible()
  await expect(page.getByText(/9 of 70 rounds.*Jan 10, 2030.*Jun 10, 2030/)).toBeVisible()
  expect(await paths()).toEqual(before)
  await fits(page)
})

test('the coach tries a spot of their own, by tap and by keyboard', async ({ page }) => {
  await reveal(page, 1)
  const arrows = () => page.locator('[data-arrow] path').evaluateAll(nodes => nodes.map(p => p.getAttribute('d')))
  const before = await arrows()
  await enter(page.getByRole('button', { name: 'What if they move it?' }))
  const pad = page.locator('[data-try-spot]')
  const ring = page.locator('[data-test-ring]')
  const counted = await ring.getAttribute('d')
  const box = (await pad.boundingBox())!
  await pad.click({ position: { x: box.width * 0.75, y: box.height * 0.9 } })
  await expect(page.getByText(/At your test spot: \d of 1 job still done/)).toBeVisible()
  await expect(page.getByText('Your own test. We did not count anything there.')).toBeVisible()
  await expect(page.getByText(/At their other spot/)).toHaveCount(0)
  const tapped = await ring.getAttribute('d')
  expect(tapped).not.toBe(counted)
  const places = page.getByLabel('Or pick a place')
  await places.selectOption({ index: 1 })
  expect(await ring.getAttribute('d')).not.toBe(tapped)
  await places.selectOption({ index: 0 })
  await expect(page.getByText(/At their other spot/)).toBeVisible()
  expect(await ring.getAttribute('d')).toBe(counted)
  expect(await arrows()).toEqual(before)
  for (const width of [320, 390, 768, 1366]) {
    await page.setViewportSize({ width, height: 768 })
    await fits(page)
  }
})

test.describe('saved cards on a habit', () => {
  test.use({ hasTouch: true })
  for (const how of ['mouse', 'touch', 'Enter']) {
    test('follow the count once by ' + how, async ({ page, context }) => {
      const habit = '/habits?habit=geese-pondside-alarm'
      const other = await context.newPage()
      await other.goto(habit)
      await expect(other.getByRole('link', { name: 'Practise this' })).toBeVisible()
      const name = '1 card saved in this browser'
      await expect(other.getByText(name)).toHaveCount(0)
      await reveal(page, 1)
      await press(page, 'Finish with these words')
      await finish(page)
      await press(page, 'Save this card')
      await expect(other.getByText(name)).toBeVisible()
      await page.goto(habit)
      const link = page.getByRole('link', { name, exact: true })
      await expect(link).toBeVisible()
      const viewport = page.viewportSize()!
      for (const width of [320, 390, 768, 1366]) {
        await page.setViewportSize({ width, height: 768 })
        await fits(page)
        expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(48)
      }
      await page.setViewportSize(viewport)
      await page.emulateMedia({ media: 'print' })
      await expect(page.getByText(name)).toBeHidden()
      await page.emulateMedia({ media: 'screen' })
      await link.evaluate(a => {
        a.scrollIntoView({ block: 'center' })
        document.body.addEventListener('click', e => {
          const hit = (e.target as Element).closest('a, button, summary')
          if (hit) document.body.dataset.actions = (document.body.dataset.actions ?? '') + (hit === a ? '1' : '2')
        }, true)
      })
      if (how === 'Enter') {
        await page.getByRole('link', { name: 'Practise this' }).focus()
        await page.keyboard.press('Tab')
        await expect(link).toBeFocused()
        await page.keyboard.press('Enter')
        await page.keyboard.press('Enter')
      } else {
        const box = (await link.boundingBox())!
        const x = box.x + box.width / 2, y = box.y + box.height / 2
        if (how === 'mouse') await page.mouse.dblclick(x, y)
        else { await page.touchscreen.tap(x, y); await page.touchscreen.tap(x, y) }
      }
      const card = page.locator('[data-saved-card] summary')
      await expect(card).toBeInViewport()
      await expect(page).toHaveURL(/\/coach#saved-cards$/)
      await expect(page.locator('body')).toHaveAttribute('data-actions', '1')
      await enter(card)
      await expect(page.getByText('Done means: one person clears the corner with an ability.')).toBeVisible()
      await press(page, 'Delete card')
      await expect(other.getByText(name)).toHaveCount(0)
      await other.close()
    })
  }
})

test('reopen two cards for the same habit and copy the dated mark', async ({ page }) => {
  const goal = 'Done means: one person clears the corner with an ability.'
  await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', {
    value: { writeText: async (text: string) => { document.body.dataset.copy = text } },
  }))
  for (const mark of ['Saw it', 'Could not tell']) {
    await reveal(page, 1)
    await press(page, 'Finish with these words')
    await finish(page)
    await expect(page.getByText(goal, { exact: true })).toBeVisible()
    await press(page, 'Save this card')
    await press(page, mark)
    if (mark === 'Could not tell') {
      await enter(page.getByRole('button', { name: 'Partly', exact: true }))
      await page.emulateMedia({ media: 'print' })
      await expect(page.locator('.print').getByText(goal)).toBeVisible()
      await expect(page.locator('.print [role="status"]').filter({ hasText: 'Coach marked the job partly done.' })).toBeVisible()
      await page.emulateMedia({ media: 'screen' })
    }
    await press(page, 'Copy for team chat')
    expect(await page.locator('body').getAttribute('data-copy')).toContain(goal)
    await expect(page.locator('body')).toHaveAttribute('data-copy', new RegExp(mark + '.*[0-9]{4}'))
    if (mark === 'Could not tell') await expect(page.locator('body')).toHaveAttribute('data-copy', /Coach marked the job partly done\./)
  }
  await page.goto('/coach')
  await page.getByText('Saved cards', { exact: true }).waitFor()
  await page.reload()
  await page.getByText('Saved cards', { exact: true }).click()
  const cards = page.locator('[data-saved-card]')
  await expect(cards).toHaveCount(2)
  await cards.first().locator('summary').click()
  await expect(cards.first().getByText(goal)).toBeVisible()
  const history = cards.first().getByRole('list')
  await expect(history).toContainText(/Saw it.*[0-9]{4}/)
  await expect(history).toContainText(/Could not tell.*[0-9]{4}/)
  const job = cards.first().getByRole('group', { name: 'The job' })
  await expect(job.getByRole('button', { name: 'Partly' })).toHaveAttribute('aria-pressed', 'true')
  for (const width of [320, 390, 768, 1366]) {
    await page.setViewportSize({ width, height: 768 })
    await fits(page)
  }
  await job.getByRole('button', { name: 'Not done' }).click()
  await expect(job.locator('[aria-pressed=true]')).toHaveText('Not done')
  const done = job.getByRole('button', { name: 'Done', exact: true })
  await enter(done)
  await press(page, 'Did not see it')
  await press(page, 'Copy for team chat')
  await expect(page.locator('body')).toHaveAttribute('data-copy', /Did not see it.*[0-9]{4}.*Coach marked the job done\./)
  await enter(done)
  await expect(job.locator('[aria-pressed=true]')).toHaveCount(0)
  await press(page, 'Copy for team chat')
  await expect(page.locator('body')).toHaveAttribute('data-copy', /Did not see it.*[0-9]{4}\nWatch:\n/)
  const text = (await page.locator('body').getAttribute('data-copy'))!
  expect(text).toContain(goal)
  expect(text.split('\n').at(-1)).toBe('Try it yourself: ' + new URL(page.url()).origin + '/?practice#round=pond-1&step=draw&words=Somebody+clear+the+alarm+box+before+we+go+in.')
  await fits(page)
})

test('open a coach room from both menus', async ({ page }) => {
  for (const width of [320, 390, 768, 1366]) {
    await page.setViewportSize({ width, height: 768 })
    await page.goto('/')
    if (width < 1024) await press(page, 'Menu')
    const link = page.getByRole('link', { name: 'Coach room' })
    await expect(link).toBeInViewport()
    await whole(page)
    await enter(link)
    await expect(page.locator('.doors')).toBeVisible()
  }
})

test('print only the five steps without the seat codes', async ({ page, browserName }) => {
  await page.goto('/coach')
  await enter(page.getByText('First session guide', { exact: true }))
  const guide = page.locator('[data-guide]')
  await expect(guide.locator('li')).toHaveCount(5)
  expect((await guide.innerText()).trim().split(/\s+/).length).toBeLessThan(200)
  await fits(page)
  await page.emulateMedia({ media: 'print' })
  await expect(guide).toBeVisible()
  await expect(page.locator('.doors')).toBeHidden()
  if (browserName === 'chromium') {
    const pdf = await page.pdf({ format: 'Letter' })
    expect(pdf.toString('latin1').match(/\/Type\s*\/Page\b/g)).toHaveLength(1)
  }
})
