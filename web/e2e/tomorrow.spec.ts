import { expect, test, type Page } from '@playwright/test'
import habits from '../../content/made-up/habits.json' with { type: 'json' }
import { enter, fits, lock, openTabs, pick, press, sayIt, tab, watch } from './help.ts'

test.use({ reducedMotion: 'reduce' })

async function widths(page: Page, large = false) {
  for (const size of large ? ['100%', '200%'] : ['100%']) {
    await page.evaluate(size => { document.documentElement.style.fontSize = size }, size)
    for (const width of [320, 390, 768, 1366]) {
      await page.setViewportSize({ width, height: 844 })
      await fits(page)
    }
  }
  await page.evaluate(() => { document.documentElement.style.fontSize = '' })
}

test('a saved link opens once, retries a failed read and offers home after deletion', async ({ page }) => {
  const id = 'v'.repeat(22)
  const reads: string[] = []
  let release!: () => void
  const wait = new Promise<void>(resolve => { release = resolve })
  await page.route('**/api/sessions/' + id, async route => {
    reads.push(route.request().method())
    await wait
    await route.fulfill({ status: reads.length === 1 ? 500 : 404, json: { madeUp: true } })
  })
  const title = page.locator('.poster h1.big-title')
  const card = page.locator('.poster-card')
  const home = card.getByRole('link', { name: 'First page' })
  await page.goto('/saved#' + id)
  try {
    await expect(title).toBeFocused()
    await expect(title).toHaveAccessibleName('Opening the session.')
    await expect(page.locator('main [aria-live], main [role=status]')).toHaveCount(0)
    await expect(page.locator('.poster .quiet-art')).toBeVisible()
    await widths(page, true)
  } finally { release() }
  await expect(card).toContainText('The room server could not')
  await expect(home).toHaveAttribute('href', '/')
  await widths(page, true)
  const again = card.getByRole('button', { name: 'Try again' })
  await tab(page, again)
  await page.keyboard.press('Enter')
  await expect(title).toHaveAccessibleName('This session is missing or was deleted.')
  expect(reads).toEqual(['GET', 'GET'])
  await expect(again).toHaveCount(0)
  await widths(page, true)
  await enter(home)
  await expect(page.getByRole('button', { name: 'Draw what you would do' })).toBeVisible()
})

test('the middle in Edit the route works as a typed point', async ({ page }) => {
  await page.goto('/')
  await press(page, 'Draw what you would do')
  await pick(page, 'The corner')
  await enter(page.getByText('Edit the route'))
  await enter(page.getByRole('button', { name: 'Undo point' }))
  await widths(page, true)
  const help = await page.locator('details[open] p:not(.sr-only)').allTextContents()
  const middle = /middle at ([\d.]+) across, ([\d.]+) down/.exec(help.join(' '))
  expect(middle).toBeTruthy()
  await page.getByLabel('Across', { exact: true }).fill(middle![1]!)
  await page.getByLabel('Down', { exact: true }).fill(middle![2]!)
  await enter(page.getByRole('button', { name: 'Add point' }))
  await expect(page.getByRole('status').filter({ hasText: 'Your route' })).toContainText('39.8 across, 19.3 down')
})

async function first(page: Page, wording: string) {
  await page.goto('/')
  await press(page, 'Use my words')
  await page.getByLabel('Your sentence').fill(wording)
  await press(page, 'Draw what you would do')
  await pick(page, 'The corner')
  await page.getByLabel(/Use an ability/).selectOption('Drone')
  await lock(page).click()
  await press(page, 'Show it with 1 of 5')
  await expect(page.getByRole('button', { name: 'Finish with these words' })).toBeVisible()
}

test('the retry opens after the saved reveal and compares only the arrows drawn', async ({ page }) => {
  const faults = watch(page)
  const wording = 'Check the box at the corner.'
  await first(page, wording)
  const shown = await page.evaluate(() => JSON.parse(sessionStorage['duck-step-' + history.state.usr.step]).room.shown[0])
  const habit = habits.habits.find(h => h.id === shown.notes.habitId)!
  expect(shown.scene.madeUp).toBe(true)
  const id = 'v'.repeat(22)
  const { scene, roundEndsAt, notes, sealHash } = shown
  const sealedAt = new Date(Date.UTC(2030, 1, 1, 12)).toISOString()
  const round = { id: shown.id, scene, roundEndsAt, notes, wording, sealHash, sealedAt }
  const { early, later, others } = habit
  const card = { who: 'Seat 1', withWhat: 'a drone', when: 'first', skipIf: 'their box is gone', leftOpen: false, early, later, others }
  const last = { ...shown, ...round, habit }
  const earlier = { ...last, id: 'earlier', wording: 'Wait at the gate.' }
  const session = { id, savedAt: sealedAt, rounds: [earlier, last], card, line: 'Seat 1 checks it with a drone, first. Skip it if their box is gone.' }
  const requests: string[] = []
  const panel = page.locator('.poster-card')
  let opening
  await page.route('**/api/sessions/**', async route => {
    const req = route.request()
    requests.push(req.method())
    if (req.method() === 'GET') {
      await page.evaluate(async () => { await document.fonts.ready })
      opening = await panel.boundingBox()
    }
    const json = req.method() === 'POST' ? { session, visitorToken: 't'.repeat(22), mine: req.postDataJSON().draft } : { id, round }
    return route.fulfill({ json })
  })
  await page.goto('/saved#' + id)
  await expect(page.getByRole('button', { name: 'Seat 1' })).toBeVisible()
  expect(await panel.boundingBox()).toEqual(opening)
  await press(page, 'Seat 1')
  const retry = page.getByRole('button', { name: 'Try a similar round' })
  await expect(retry).toHaveCount(0)
  await press(page, 'Stay here')
  await lock(page).click()
  await tab(page, retry)
  await page.keyboard.press('Enter')
  const text = page.getByLabel('One sentence for tomorrow')
  await expect(text).toHaveValue(wording)
  await expect(page.locator('.poster h1.big-title')).toHaveAccessibleName('Try a similar round')
  await widths(page, true)
  await text.fill('Go to the shed.')
  await press(page, 'Draw what you would do')
  await expect(page.getByText('"Go to the shed."')).toBeVisible()
  await pick(page, 'Far shed')
  await lock(page).press('Enter')
  await press(page, 'Back to saved arrows')
  await retry.press('Enter')
  await expect(page.getByText('"Go to the shed."')).toBeVisible()
  await press(page, 'Show it with 1 of 5')
  await expect(page.locator('main time')).toHaveCount(2)
  const saved = page.locator('main section').first()
  await expect(saved).toContainText(wording)
  await expect(saved).not.toContainText(earlier.wording)
  await expect(saved).toContainText('Seat 1 has the job.')
  await expect(saved).toContainText('1 arrow, 1 plan.')
  await expect(page.locator('main time').first()).toHaveText('Feb 1, 2030')
  await expect(page.locator('main time').last()).not.toHaveText('Feb 1, 2030')
  await expect(page.locator('main section').first().locator('[data-arrow]')).toHaveCount(1)
  await expect(page.locator('main section').last().locator('[data-arrow]')).toHaveCount(1)
  await expect(page.getByText('Seat 2: no answer.')).toHaveCount(2)
  await expect(page.getByText(/We cannot tell if the words helped/)).toBeVisible()
  await widths(page)
  expect(requests).toEqual(['GET', 'POST'])
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain('Go to the shed.')
  await press(page, 'Back to saved arrows')
  await expect(page.getByText('No other round for this habit.')).toBeVisible()
  await expect(retry).toHaveCount(0)
  expect(faults).toEqual([])
})

test('the logo and Start over clear only the sentences the coach did not keep', async ({ page }) => {
  const title = page.getByText('Sentences tried here', { exact: true })
  const box = page.getByLabel('Keep these on this computer')
  const rows = page.locator('.round-row')
  const logo = page.getByRole('link', { name: 'I Said Duck, first page' })
  await first(page, 'Wait by the gate.')
  await title.press('Enter')
  await expect(rows).toHaveCount(1)
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain('Wait by the gate.')
  await enter(logo)
  await expect(page.getByRole('button', { name: 'Draw what you would do' })).toBeVisible()
  await first(page, 'Watch the gate.')
  await title.press('Enter')
  await expect(rows).toHaveCount(1)
  await expect(rows).toContainText('Watch the gate.')
  await expect(box).not.toBeChecked()
  await page.keyboard.press('Shift')
  await box.press('Space')
  expect(await page.evaluate(() => localStorage.getItem('duck-sentences'))).toContain('Watch the gate.')
  await enter(logo)
  await expect(page.getByRole('button', { name: 'Draw what you would do' })).toBeVisible()
  await first(page, 'Hold here.')
  await title.press('Enter')
  await expect(rows).toHaveCount(2)
  await expect(box).toBeChecked()
  expect(await page.evaluate(() => JSON.stringify(localStorage))).toContain('Hold here.')
  await page.goto('/together')
  await press(page, 'Start over')
  await first(page, 'Go now.')
  await title.press('Enter')
  await expect(rows).toHaveCount(3)
  await expect(rows.last()).toContainText('Watch the gate.')
  await expect(box).toBeChecked()
  await box.uncheck()
  expect(await page.evaluate(() => localStorage.getItem('duck-sentences'))).toBeNull()
  await expect(rows).toHaveCount(0)
  await page.goto('/privacy')
  await expect(page.getByText(/stay on this computer/)).toContainText('Delete all sentences')
  await widths(page)
})

test('the list counts unreadable lines and keeps them through a new save', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => localStorage.setItem('duck-sentences', JSON.stringify({ rows: [null, { madeUp: true }] })))
  await first(page, 'Watch the gate.')
  await page.getByText('Sentences tried here', { exact: true }).press('Enter')
  await expect(page.locator('.round-row')).toHaveCount(1)
  await expect(page.getByRole('alert')).toContainText('could not read 2')
  await widths(page)
})

test('table choices survive reload and a blocked change gives a warning', async ({ page }) => {
  await page.goto('/table')
  const place = page.getByLabel('Seat 1 destination')
  const time = page.getByLabel('Seat 1 leave at')
  await place.selectOption('The corner')
  await time.selectOption('1')
  await page.getByLabel('Seat 2 destination').selectOption('Stay here')
  await page.reload()
  await expect(place).toHaveValue('The corner')
  await expect(time).toHaveValue('1')
  await expect(page.getByLabel('Seat 2 leave at')).toHaveCount(0)
  await expect(page.getByLabel('Seat 3 destination')).toHaveValue('')
  await page.evaluate(() => { Storage.prototype.setItem = () => { throw Error('blocked') } })
  await time.selectOption('2')
  await expect(page.getByRole('alert')).toContainText('Not saved')
  await widths(page)
})

test('a failed live room is clear and joined seats stay taken after reload', async ({ context }) => {
  await context.route('**/api/rooms', route => route.fulfill({ status: 503 }))
  const { coach } = await openTabs(context, { seats: 1, big: false })
  await expect(coach.getByLabel('Seat 1 joined')).toBeVisible()
  await expect.soft(coach.locator('main')).toContainText('The live room did not open. This room works only in this browser.')
  await sayIt(coach, 'Go now.')
  await expect(coach.locator('.sealed')).toBeVisible()
  await coach.reload()
  await coach.getByText('Seat codes', { exact: true }).press('Enter')
  await expect(coach.getByLabel('Code for Seat 2')).toBeVisible()
  await expect(coach.getByLabel('Seat 1 joined')).toBeVisible()
  await expect(coach.getByLabel('Code for Seat 1')).toHaveCount(0)
  await widths(coach)
})

test('after too many new rooms the coach is told when they open again, and Try again keeps this room', async ({ page }) => {
  let status = 429
  await page.route('**/api/rooms', route => route.fulfill({ status }))
  await page.goto('/coach')
  const wait = page.getByText(/^No more live rooms can open here until \d+:\d\d\s[AP]M( tomorrow)?\. This room works only in this browser\.$/)
  await expect(wait).toBeVisible()
  const links = () => page.locator('.doors a').evaluateAll(all => all.map(a => (a as HTMLAnchorElement).href))
  const before = await links()
  expect(before).toHaveLength(6)
  await expect(page.getByRole('button', { name: 'Go back to your room' })).toHaveCount(0)
  await widths(page)
  status = 503
  await press(page, 'Try again')
  await expect(page.getByRole('button', { name: 'Try again' })).toBeFocused()
  await expect(page.getByText('The live room did not open. This room works only in this browser.')).toBeVisible()
  await expect(wait).toHaveCount(0)
  expect(await links()).toEqual(before)
})

test('the saved link explains why Delete is missing after damaged storage', async ({ page }) => {
  const id = 'v'.repeat(22)
  await page.goto('/')
  await page.evaluate(id => localStorage.setItem('duck-saved-room', JSON.stringify({ id })), id)
  await page.goto('/saved#' + id)
  await expect(page.locator('main')).toContainText('could not read the saved details')
  await expect(page.getByRole('button', { name: 'Delete this session' })).toHaveCount(0)
})

test('Back updates one result', async ({ page }) => {
  await page.goto('/')
  await press(page, 'Draw what you would do')
  await press(page, 'Stay here')
  await lock(page).click()
  await press(page, 'Show it with 1 of 5')
  const title = page.getByText('Sentences tried here', { exact: true })
  const rows = page.locator('.round-row')
  await title.press('Enter')
  await expect(rows).toContainText('1 stayed put.')
  await page.goBack()
  await press(page, 'Stay here')
  await lock(page).click()
  await press(page, 'Show it with 2 of 5')
  await title.press('Enter')
  await expect(rows).toHaveCount(1)
  await expect(rows).toContainText('2 stayed put.')
})

test('the coach can retry a blocked local cleanup after the link is gone', async ({ page }) => {
  await first(page, 'Watch the gate.')
  const id = 'v'.repeat(22)
  await page.evaluate(id => {
    const room = JSON.parse(sessionStorage['duck-step-' + history.state.usr.step]).room
    localStorage.setItem('duck-saved-' + room.id, JSON.stringify({ id, deleteKey: 'k'.repeat(22) }))
  }, id)
  let gone = false
  await page.route('**/api/sessions/**', route => {
    if (route.request().method() === 'DELETE' && !gone) {
      gone = true
      return route.fulfill({ status: 204 })
    }
    return route.fulfill({ status: 404, json: {} })
  })
  await page.goto('/saved#' + id)
  await page.evaluate(() => {
    const remove = Storage.prototype.removeItem
    Storage.prototype.removeItem = function (name) {
      if (name === 'duck-sentences') {
        Storage.prototype.removeItem = remove
        throw Error('blocked')
      }
      remove.call(this, name)
    }
  })
  await press(page, 'Delete this session')
  await press(page, 'Yes, delete it')
  await expect(page.getByRole('alert')).toContainText('browser')
  await expect(page.locator('main')).not.toContainText('This session is gone')
  await press(page, 'Delete this session')
  await press(page, 'Yes, delete it')
  await expect(page.locator('main')).toContainText('This session is gone')
  expect(await page.evaluate(() => sessionStorage.getItem('duck-sentences'))).toBeNull()
})

test('an uncertain miss can finish without assigning a seat', async ({ page }) => {
  await page.goto('/')
  await press(page, 'Draw what you would do')
  await pick(page, 'Far shed')
  await lock(page).click()
  await press(page, 'Show it with 1 of 5')
  await press(page, 'Finish with these words')
  await expect(page.locator('main')).toContainText('Too close to call')
  await expect(page.getByLabel('Which seat?')).toHaveCount(0)
  await expect(page.locator('main')).toContainText('Change the words')
  await widths(page)
  await page.getByLabel(/Leave this open/).press('Space')
  await press(page, 'Make the card')
  await expect(page.locator('.print')).toContainText('Still open')
})

test('the coach keeps the cue while fixing it and can erase one or all tried lines', async ({ page }) => {
  const faults = watch(page)
  await first(page, 'First words.')
  const words = 'Try the box again.'
  await first(page, words)
  await press(page, 'Finish with these words')
  const cue = page.getByLabel('Skip it if')
  for (const text of ['', words, 'We go first']) {
    await cue.fill(text)
    await press(page, 'Make the card')
    await expect(page.getByRole('alert')).toContainText('other team')
    await expect(cue).toHaveValue(text)
  }
  await cue.fill('their alarm box is gone')
  await press(page, 'Make the card')
  await expect(page.locator('.print')).toContainText('Skip it if their alarm box is gone.')
  await expect(page.locator('.counts li')).toHaveCount(3)
  await page.reload()
  const title = page.getByText('Sentences tried here', { exact: true })
  await expect(title).toBeVisible()
  await expect(page.locator('.round-row').first()).toBeHidden()
  await tab(page, title)
  await page.keyboard.press('Enter')
  const rows = page.locator('.round-row')
  await expect(rows).toHaveCount(2)
  await expect(rows.first()).toContainText(words)
  await page.getByLabel('Keep these on this computer').check()
  expect(await page.evaluate(() => localStorage.getItem('duck-sentences'))).toContain(words)
  await widths(page)
  await rows.first().getByRole('button').press('Enter')
  await expect(rows).toHaveCount(1)
  await expect(rows.first()).toContainText('First words.')
  await press(page, 'Delete all sentences')
  await expect(page.getByText('No sentences saved here.')).toBeVisible()
  await page.reload()
  await title.press('Enter')
  await expect(page.getByText('No sentences saved here.')).toBeVisible()
  await expect(rows).toHaveCount(0)
  expect(faults).toEqual([])
})
