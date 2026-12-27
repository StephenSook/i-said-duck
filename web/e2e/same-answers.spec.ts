import { expect, test, type Page } from '@playwright/test'
import cases from '../../reader/cases/shared/round.json' with { type: 'json' }
import { answerAllFive, finish, fits, lock, pick, press, watch } from './help.ts'

if (process.env.TABLE_CHROMIUM) test.use({ launchOptions: { executablePath: process.env.TABLE_CHROMIUM } })
test.use({ reducedMotion: 'reduce' })

test('the sixth comparison lets the coach finish', async ({ page }) => {
  test.setTimeout(120000)
  const errors = watch(page)
  await page.goto('/')
  await press(page, 'Draw what you would do')
  for (let n = 1; n <= cases.rounds.max; n++) {
    await answerAllFive(page, Array(5).fill('stay'))
    await press(page, 'Show all five')
    if (n > 1) await press(page, 'Put both side by side')
    if (n === cases.rounds.max) break
    await press(page, n === 1 ? 'Change the words' : 'Change the words again')
    await page.getByLabel('New sentence').fill(n % 2 ? 'Stay' : 'Go')
    await press(page, 'Try it on a similar round')
  }
  await expect(page.getByText('That was the last round.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Change the words again' })).toHaveCount(0)
  await fits(page)
  await press(page, 'Write the last line')
  await finish(page)
  await expect(page.getByRole('button', { name: 'Print it' })).toBeVisible()
  expect(errors).toEqual([])
})

test('a broken pad affects only that seat', async ({ page }) => {
  const errors = watch(page)
  await page.goto('/together')
  await press(page, 'Show all screens side by side')
  await page.getByLabel('One sentence for tomorrow').fill('Go')
  await press(page, /Lock the words/)
  await press(page, 'Seat 3')
  await pick(page, 'The corner')
  for (const bad of cases.restore.pads) {
    await press(page, 'Seat 2')
    await pick(page, 'The corner')
    await page.evaluate(value => {
      const key = Object.keys(sessionStorage).find(k => /^duck-draft-.*-round-\d+-2-/.test(k))!
      sessionStorage.setItem(key, JSON.stringify(value))
    }, bad)
    await press(page, 'Seat 3')
    await expect(lock(page)).toBeEnabled()
    await press(page, 'Seat 2')
    await expect(lock(page)).toBeDisabled()
  }
  await press(page, 'Stay here')
  await expect(lock(page)).toBeEnabled()
  expect(errors).toEqual([])
})

test('a damaged coach room offers a working fresh start', async ({ page }) => {
  const errors = watch(page)
  await page.goto('/coach')
  for (const damage of cases.restore.rooms) {
    await expect(page.locator('.doors a')).toHaveCount(6)
    const other = await page.context().newPage()
    await other.goto(await page.locator('.doors a').first().evaluate(a => (a as HTMLAnchorElement).href))
    await expect(other.getByRole('heading', { name: 'You are seat 1' })).toBeVisible()
    await other.close()
    await page.evaluate(damage => {
      const key = Object.keys(sessionStorage).find(k => k.startsWith('duck-room-' + new URL(location.href).searchParams.get('room')))!
      const saved = JSON.parse(sessionStorage[key])
      if (damage.now) Object.assign(saved.room.now, damage.now)
      sessionStorage.setItem(key, JSON.stringify(damage.room ? damage : saved))
    }, damage)
    await page.reload()
    await expect(page.getByText(/saved room could not be read/)).toBeVisible()
    await press(page, 'Open a new room')
  }
  await expect(page.locator('.doors a')).toHaveCount(6)
  expect(errors).toEqual([])
})

async function firstSeat(page: Page) {
  await page.goto('/')
  await press(page, 'Draw what you would do')
  await expect(lock(page)).toBeVisible()
}

test('untouched ability control locks at the destination', async ({ page }) => {
  await firstSeat(page)
  await pick(page, cases.ability.place)
  await page.getByLabel(/Use an ability/).selectOption(cases.ability.ability)
  await lock(page).click()
  await expect(page.getByRole('heading', { name: 'Seat 2 of 5' })).toBeVisible()
  const stamp = await page.evaluate(() => {
    const key = JSON.parse(sessionStorage['duck-steps']).at(-1)
    return JSON.parse(sessionStorage['duck-step-' + key]).room.now.answers[0].stamp
  })
  expect(stamp).toEqual({ ability: cases.ability.ability, at: cases.ability.at })
})

test('the pad stops at the shared point budget', async ({ page }) => {
  await firstSeat(page)
  const map = page.locator('svg.map.drawing')
  await map.scrollIntoViewIfNeeded()
  const dot = (await map.locator('[data-dot="You"] > :is(rect, circle)').boundingBox())!
  const x = dot.x + dot.width / 2
  const y = dot.y + dot.height / 2
  await page.mouse.move(x, y)
  // Every browser numbers its mouse in its own way.
  await map.evaluate(svg => svg.addEventListener('pointerdown', e => { (svg as SVGElement).dataset.finger = String((e as PointerEvent).pointerId) }, true))
  await page.mouse.down()
  let count = 1
  for (const [n, expected] of cases.points as [number, number, string][]) {
    await map.evaluate((svg, { count, n, x, y }) => {
      for (let i = count; i < n; i++) svg.dispatchEvent(new PointerEvent('pointermove', {
        bubbles: true, pointerId: Number((svg as SVGElement).dataset.finger), isPrimary: true, clientX: x + (i % 2) * 12, clientY: y,
      }))
    }, { count, n, x, y })
    count = n
    await expect.poll(() => page.evaluate(() => {
      const key = Object.keys(sessionStorage).find(k => k.startsWith('duck-draft-alone'))!
      return JSON.parse(sessionStorage[key]).path.length
    })).toBe(expected)
  }
  await page.mouse.up()
  await expect(page.getByText(/Point limit reached/)).toBeVisible()
})
