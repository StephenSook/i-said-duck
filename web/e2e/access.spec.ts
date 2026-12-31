import { expect, test, type Page } from '@playwright/test'
import { pick, tab, TAB } from './help.ts'
import { files, habit } from '../src/habits/testing.ts'

const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true })

/** The first, last or next choice. A closed list in a browser on a Mac does not know these keys, so there the choice is made for it. */
async function jump(p: Page, key: string) {
  const list = p.locator('select:focus')
  if (process.platform !== 'darwin' || !await list.count()) return p.keyboard.press(key)
  const [open, now] = await list.evaluate(e => [[...(e as HTMLSelectElement).options].filter(o => !o.disabled).map(o => o.index), (e as HTMLSelectElement).selectedIndex] as const)
  await list.selectOption({ index: key === 'ArrowDown' ? open.find(i => i > now) ?? now : open.at(key === 'End' ? -1 : 0)! })
}
async function press(p: Page, name: string) {
  await tab(p, button(p, name))
  await p.keyboard.press('Enter')
}
async function story(p: Page, name: string) {
  // A sheet that still slides is not where it will be.
  await p.evaluate(() => Promise.race([new Promise(done => setTimeout(done, 1500)), Promise.allSettled(document.getAnimations().filter(a => a.effect?.getTiming().iterations !== Infinity).map(a => a.finished))]))
  const tree = await p.locator('body').ariaSnapshot()
  await test.info().attach(name, { body: tree, contentType: 'text/plain' })
  expect.soft(tree).toMatch(/made.up/i)
  const clipped = await p.evaluate(() => Array.from(document.querySelectorAll<HTMLElement>(
    'h1, h2, .big-word, p, button, label, input, select, textarea, .hb-table, .strip-entry b, table, .logo'
  )).filter(e => {
    const r = e.getBoundingClientRect()
    return r.width > 2 && !e.closest('svg') && (r.left < -1 || r.right > innerWidth + 1 ||
      (e.matches('.hb-table, button, h1, h2') && e.scrollWidth > e.clientWidth + 2))
  }).map(e => e.tagName + ' ' + e.innerText.slice(0, 24)))
  expect.soft(clipped, name).toEqual([])
  return tree
}
async function shot(p: Page, name: string) {
  await p.screenshot({ path: test.info().outputPath(name + '.png'), animations: 'disabled' })
}
async function heading(p: Page) {
  const h = p.locator('main h1').first()
  await expect(h).toBeVisible()
  // The next step may still be on its way, so ask until it is here.
  await expect.poll(() => h.evaluate(e => {
    const step = e.closest('.solo[role=group]')
    // A heading takes the focus for screen readers, and shows no ring: nobody can press it.
    return step ? step === document.activeElement && step.getAttribute('aria-label') === e.textContent.trim() : e === document.activeElement
  })).toBe(true)
}
async function spacing(p: Page) {
  await p.addStyleTag({ content: '* { line-height:1.5!important; letter-spacing:.12em!important; word-spacing:.16em!important } p { margin-bottom:2em!important }' })
}

test('both sentences and ten choices by keyboard', async ({ page: p }) => {
  test.setTimeout(120000)
  await p.emulateMedia({ reducedMotion: 'reduce' })
  await p.goto('/')
  await p.locator('h1').waitFor()
  await shot(p, 'start')
  const first = await story(p, 'first')
  expect.soft(first).toContain('The spot is near')
  expect.soft(first.split(await p.locator('.note').innerText())).toHaveLength(2)
  await press(p, 'Use my words')
  const words = p.getByLabel('Your sentence')
  await expect(words).toBeFocused()
  await tab(p, words)
  await p.keyboard.press('Control+a')
  await p.keyboard.type('Cover the corner.')
  await story(p, 'editor')
  await press(p, 'Draw what you would do')
  for (const round of [1, 2]) {
    for (let n = 1; n <= 5; n++) {
      await expect(p.getByRole('heading', { name: 'Seat ' + n + ' of 5' })).toBeVisible()
      await heading(p)
      const tree = await story(p, 'draw ' + round + '.' + n)
      expect.soft(tree).toContain('All five are you')
      expect.soft(tree).toContain('stored route')
      expect.soft(tree).not.toMatch(/Goes to|There by|Players said/)
      if (n === 1) {
        await tab(p, p.getByRole('slider').first())
        await p.keyboard.press('ArrowRight')
        await tab(p, p.getByLabel('Use an ability?'))
        await jump(p, 'ArrowDown')
        await tab(p, p.getByRole('slider').last())
        await p.keyboard.press('ArrowLeft')
        expect.soft(await p.locator(':focus').getAttribute('aria-valuetext')).toContain('95%')
      }
      if (n === 5) await press(p, 'Stay here')
      else {
        await tab(p, p.getByLabel(/Choose a place/))
        await jump(p, n === 2 ? 'End' : 'Home')
      }
      await story(p, 'choice ' + round + '.' + n)
      if (n === 2) await shot(p, 'seat')
      await press(p, 'Lock my arrow')
    }
    await press(p, 'Skip')
    await expect(p.locator('.reveal')).toBeVisible()
    await heading(p)
    const result = await story(p, 'answer ' + round)
    expect.soft(result).toContain('Goes to')
    expect.soft(result).toContain('Seat 1 leaves at 1 second and')
    expect.soft(result).toContain('Uses Drone 95%')
    expect.soft(result).not.toContain('1 seconds and')
    expect.soft(result).toContain('Seat 1 leaves')
    expect.soft(await p.locator('.reveal-facts [role=status]').count()).toBe(0)
    await shot(p, 'answer')
    if (round === 1) {
      await press(p, 'Play it back')
      await story(p, 'replay')
      expect.soft(await p.getByRole('slider').evaluate(e => e === document.activeElement)).toBe(true)
      await p.keyboard.press('ArrowRight')
      await p.keyboard.press('Escape')
      expect.soft(await button(p, 'Play it back').isVisible()).toBe(true)
      await tab(p, button(p, 'Change the words'), true)
      await p.keyboard.press('Enter')
      await heading(p)
      await tab(p, p.getByLabel('New sentence'))
      await p.keyboard.press('Control+a')
      await p.keyboard.type('Cover the corner with a drone.')
      const rewrite = await story(p, 'rewrite')
      expect.soft(rewrite.split('Only seat 2 gets there in time.').length).toBeLessThanOrEqual(2)
      expect.soft(rewrite).toContain('Seat 1 leaves')
      await press(p, 'Try it on a similar round')
    }
  }
  await press(p, 'Put both side by side')
  await heading(p)
  const comparison = await story(p, 'comparison')
  expect.soft(comparison.match(/Seat 1 leaves/g)).toHaveLength(2)
  await shot(p, 'compare')
  await press(p, 'Finish with these words')
  await heading(p)
  expect.soft(await story(p, 'line')).toContain('Seat 1 leaves')
  await expect(p.getByLabel('Who checks it?')).toHaveCount(0)
  await tab(p, p.getByLabel(/Leave this open/))
  await p.keyboard.press('Space')
  await press(p, 'Make the card')
  await heading(p)
  expect(await story(p, 'card')).toContain('Print it')
  await shot(p, 'card')
})

test('menu, filters, rounds and table', async ({ page: p }) => {
  await p.goto('/')
  if (await button(p, 'Menu').isVisible()) {
    await press(p, 'Menu')
    await expect(button(p, 'Close')).toBeFocused()
    await p.keyboard.press('Escape')
    await expect(button(p, 'Menu')).toBeFocused()
    await p.keyboard.press('Space')
  }
  await tab(p, p.getByRole('link', { name: /Habit map/i }))
  await p.keyboard.press('Enter')
  await expect(p.locator('.hb-who')).toBeVisible()
  await heading(p)
  await press(p, 'How this was counted')
  await expect(button(p, 'Close')).toBeFocused()
  await p.keyboard.press('Escape')
  await expect(button(p, 'How this was counted')).toBeFocused()
  await press(p, 'More filters')
  const filters = p.getByRole('form', { name: 'Filters' }).getByRole('combobox')
  await expect(filters).toHaveCount(9)
  // The opponent can clear every extra filter. Exercise those first on the opening habit.
  await tab(p, filters.last())
  for (const filter of (await filters.all()).reverse()) {
    await expect(filter).toBeEnabled()
    await tab(p, filter, true)
    await jump(p, 'End')
    await expect(filter).toBeFocused()
    await story(p, 'filter ' + await filter.getAttribute('id'))
    await jump(p, 'Home')
  }
  await p.keyboard.press('Escape')
  expect.soft(await button(p, 'More filters').isVisible()).toBe(true)
  await p.goto('/habits')
  await tab(p, button(p, 'Open the later matches').first())
  await p.keyboard.press('Enter')
  await expect(p.locator('[data-later]')).toBeFocused()
  expect.soft(await p.locator(':focus').evaluate(e => getComputedStyle(e).outlineWidth)).toBe('3px')
  await story(p, 'later')
  await shot(p, 'later')
  const boxes = p.locator('.hb-box')
  await tab(p, boxes.first())
  await p.keyboard.press('ArrowRight')
  await expect(boxes.nth(1)).toBeFocused()
  await p.keyboard.press('Space')
  await expect(p.locator('.hb-open')).toBeVisible()
  await story(p, 'round')
  await p.keyboard.press('Escape')
  expect.soft(await p.locator('.hb-open').count()).toBe(0)
  await tab(p, button(p, 'Show as a table'), true)
  await p.keyboard.press('Enter')
  await tab(p, p.locator('.hb-table'))
  await story(p, 'table of rounds')
})

test('table paths and time', async ({ page: p }) => {
  await p.goto('/table')
  for (let n = 1; n <= 5; n++) {
    await tab(p, p.getByLabel('Seat ' + n + ' destination'))
    await jump(p, n === 5 ? 'End' : 'Home')
  }
  expect.soft(await story(p, 'paths')).toContain('Seat 1 starts near')
  await press(p, 'Open table')
  await heading(p)
  if (await button(p, 'Turn left').isVisible()) {
    await press(p, 'Turn left')
    await press(p, 'Turn right')
  }
  await tab(p, p.getByRole('slider'))
  await jump(p, 'Home')
  await p.keyboard.press('ArrowRight')
  await p.keyboard.press('3')
  await expect(p.locator('tbody button').nth(2)).toHaveAttribute('aria-pressed', 'true')
  const table = await story(p, 'table')
  expect.soft(table).toContain('Seat 1 leaves')
  expect.soft(table).toContain('Following seat 3')
  await p.keyboard.press('Escape')
  expect.soft(await button(p, 'Open table').isVisible()).toBe(true)
})

test('spacing and contrast at desktop and zoom widths', async ({ page: p }, info) => {
  // Each project takes a different size. The narrow sizes match 1280 at 200% and 400%.
  const [width, height] = info.project.name === 'laptop' ? [1440, 900] : info.project.name === 'phone' ? [640, 400] : [320, 200]
  await p.setViewportSize({ width, height })
  for (const path of ['/', '/habits', '/together', '/table', '/coach', '/play', '/screen', '/how', '/privacy', '/saved', '/lost']) {
    await p.emulateMedia({ reducedMotion: 'reduce', forcedColors: 'none' })
    await p.goto(path)
    await expect(p.locator('h1').first()).toBeVisible()
    if (path === '/habits') await expect(p.locator('.hb-who')).toBeVisible()
    if (width === 1440) await shot(p, 'desktop' + path.replace('/', '-'))
    await p.emulateMedia({ forcedColors: 'active' })
    await spacing(p)
    await story(p, path)
    await shot(p, 'forced' + path.replace('/', '-'))
  }
})

test('rounds have a shape even without colour', async ({ page: p }) => {
  await p.goto('/habits')
  const hit = p.locator('.hb-box[data-hit=true] span').first()
  await expect(hit).toBeVisible()
  expect.soft(await hit.evaluate(e => getComputedStyle(e).textDecorationLine)).toContain('underline')
  await tab(p, p.locator('.hb-box').first())
  test.skip(!!process.env.E2E_ENGINE && process.env.E2E_ENGINE !== 'chromium', 'Only Chromium can show a page as a colour-blind person sees it.')
  const session = await p.context().newCDPSession(p)
  for (const type of ['protanopia', 'deuteranopia', 'tritanopia'] as const) {
    await session.send('Emulation.setEmulatedVisionDeficiency', { type })
    await shot(p, type)
  }
})

test('coach, player and screen in separate tabs', async ({ page: p, context }) => {
  test.skip(process.env.E2E_ENGINE === 'firefox', 'Firefox moves focus only in the tab in front, and here two of three are behind it. Each person has a device of their own.')
  test.setTimeout(90000)
  await p.emulateMedia({ reducedMotion: 'reduce' })
  await p.goto('/coach')
  await expect(p.locator('.doors')).toBeVisible()
  await story(p, 'lobby')
  async function join(name: string) {
    await tab(p, p.getByRole('link', { name }))
    const next = context.waitForEvent('page')
    await p.keyboard.press('Enter')
    const child = await next
    await child.emulateMedia({ reducedMotion: 'reduce' })
    await child.locator('h1').first().waitFor()
    return child
  }
  const phone = await join('Open seat 1 in a new tab')
  await expect(p.locator('.door-taken')).toBeVisible()
  expect.soft(await p.locator('.door-taken').evaluate(e => e === document.activeElement)).toBe(true)
  const screen = await join('Open big screen in a new tab')
  await press(p, 'Write the sentence')
  await heading(p)
  await press(p, 'Use an example')
  expect.soft(await p.getByRole('textbox').evaluate(e => e === document.activeElement)).toBe(true)
  await tab(p, p.locator('summary'))
  await p.keyboard.press('Enter')
  await p.keyboard.press('Escape')
  expect.soft(await p.locator('details').evaluate(e => e.hasAttribute('open'))).toBe(false)
  await tab(p, button(p, 'Lock the words and send them'), true)
  await p.keyboard.press('Enter')
  await expect(button(phone, 'Stay here')).toBeVisible()
  await heading(phone)
  await story(phone, 'player')
  await press(phone, 'Stay here')
  await press(phone, 'Lock my arrow')
  await expect(button(phone, 'Somebody')).toBeVisible()
  await heading(phone)
  await story(phone, 'why')
  await press(phone, 'Somebody')
  const feel = phone.getByRole('group', { name: 'Were you sure?' })
  await expect(feel.getByRole('button', { pressed: false })).toHaveCount(2)
  await press(phone, 'Sure')
  await expect(button(phone, 'Sure')).toHaveAttribute('aria-pressed', 'true')
  await press(phone, 'Guessing')
  await expect(button(phone, 'Sure')).toHaveAttribute('aria-pressed', 'false')
  await expect(button(phone, 'Guessing')).toHaveAttribute('aria-pressed', 'true')
  await expect(button(phone, 'Guessing').locator('svg')).toBeVisible()
  await phone.keyboard.press('Shift')
  await phone.keyboard.press('Space')
  await expect(feel.getByRole('button', { pressed: false })).toHaveCount(2)
  await phone.keyboard.press('Shift')
  await phone.keyboard.press('Enter')
  await press(phone, 'I chose this')
  await press(phone, 'Skip')
  await expect(phone.getByText('Waiting for the others.')).toBeVisible()
  await heading(phone)
  for (const page of [phone, screen, p]) {
    const tree = await story(page, 'sealed ' + new URL(page.url()).pathname)
    expect(tree).not.toMatch(/Seat 1 stays|Players said|Goes to|I chose this|guessing/i)
    if (page !== p) expect(tree).not.toMatch(/of 5 locked|clears it with an ability/)
  }
  await expect(button(p, 'Show it with 1 of 5')).toBeEnabled({ timeout: 34000 })
  await press(p, 'Show it with 1 of 5')
  await press(phone, 'Show it on this phone')
  for (const page of [phone, screen, p]) {
    await expect(page.locator('.plans')).toBeVisible()
    await heading(page)
    const tree = await story(page, 'revealed ' + new URL(page.url()).pathname)
    expect(tree).toContain('no answer')
    expect.soft(tree).toContain('Seat 1 stays')
    expect.soft(tree).toContain('Seat 1 chose')
    expect.soft(tree).toContain('1 of 1 was guessing.')
    expect.soft(tree).not.toMatch(/Seat \d was (guessing|sure)|guessing: seat/i)
  }
})

test('together keeps focus on the active screen', async ({ page: p }) => {
  await p.goto('/together')
  await expect(p.getByRole('textbox')).toBeVisible()
  await press(p, 'Lock the words and send them')
  await press(p, 'Stay here')
  await press(p, 'Lock my arrow')
  await expect(button(p, 'Somebody')).toBeVisible()
  expect.soft(await p.locator(':focus').innerText({ timeout: 500 }).catch(() => '')).toContain('Which word')
  await press(p, 'Somebody')
  await press(p, 'I chose this')
  await press(p, 'Skip')
  await story(p, 'together waiting')
})

test('the duck stays above the drawing, its words and its buttons while scrolling', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await press(page, 'Draw what you would do')
  await page.locator('svg.drawing').waitFor()
  const home = page.getByRole('link', { name: 'I Said Duck, first page' })
  for (const width of [320, 390, 768, 1366]) {
    await page.setViewportSize({ width, height: 390 })
    for (const target of [page.locator('h1').first(), page.locator('svg.drawing'), button(page, 'Stay here')]) {
      await target.evaluate(el => el.scrollIntoView({ block: 'start' }))
      expect(await home.evaluate(link => link.getBoundingClientRect().bottom), String(width)).toBeLessThanOrEqual(0)
    }
  }
})

test('tight drawing controls', async ({ page: p }) => {
  await p.setViewportSize({ width: 320, height: 200 })
  await p.goto('/')
  await spacing(p)
  await press(p, 'Draw what you would do')
  await tab(p, p.getByLabel(/Choose a place/))
  await jump(p, 'End')
  await story(p, 'spaced pad')
  await shot(p, 'tight')
  await press(p, 'Lock my arrow')
  await press(p, 'Show it with 1 of 5')
  await expect(button(p, 'Change the words')).toBeVisible()
  await story(p, 'spaced answer')
})

test('keeping the chosen opponent and word editor', async ({ page: p }) => {
  await p.goto('/')
  const team = p.getByLabel('Opponent')
  await tab(p, team)
  await jump(p, 'End')
  expect.soft(await team.evaluate(e => e === document.activeElement)).toBe(true)
  // A tall phone has the buttons after the opponent. Every other screen has them before it.
  const own = button(p, 'Use my words')
  const before = await team.evaluate((e, b) => !!(e.compareDocumentPosition(b!) & Node.DOCUMENT_POSITION_PRECEDING), await own.elementHandle())
  await tab(p, own, before)
  await p.keyboard.press('Enter')
  await p.keyboard.press('Escape')
  expect.soft(await button(p, 'Use my words').isVisible()).toBe(true)
})

test('selection and movement stay visible in forced colours', async ({ page: p }) => {
  await p.emulateMedia({ forcedColors: 'active' })
  await p.goto('/')
  await press(p, 'Draw what you would do')
  await press(p, 'Stay here')
  expect.soft(await button(p, 'Stay here').evaluate(e => getComputedStyle(e).textDecorationLine)).toContain('underline')
  await press(p, 'Lock my arrow')
  expect.soft(await p.locator('[data-seat=locked]').first().evaluate(e => getComputedStyle(e).borderStyle)).toBe('solid')
  await press(p, 'Show it with 1 of 5')
  await heading(p)
  await expect.soft(p.locator('.reveal')).toHaveAttribute('data-side', 'arrows')
  expect.soft(await p.locator('[inert]').count()).toBe(0)
  await press(p, 'Where the player stood')
  await p.keyboard.press('Escape')
  expect.soft(await p.locator('.reveal').getAttribute('data-side')).toBe('arrows')
})

test('a route can turn, undo and lock without dragging', async ({ page: p }) => {
  await p.goto('/')
  await press(p, 'Draw what you would do')
  await tab(p, p.getByText('Edit the route', { exact: true }))
  expect((await p.locator('summary:focus').boundingBox())!.height).toBeGreaterThanOrEqual(48)
  await p.keyboard.press('Enter')
  await tab(p, p.getByRole('spinbutton', { name: 'Across' }))
  for (let i = 0; i < 5; i++) await p.keyboard.press('ArrowUp')
  await press(p, 'Add point')
  await expect(button(p, 'Lock my arrow')).toBeEnabled()
  await tab(p, p.getByRole('spinbutton', { name: 'Down' }), true)
  await jump(p, 'ArrowDown')
  await press(p, 'Add point')
  await expect(p.getByRole('spinbutton', { name: 'Down' })).toHaveValue('5')
  await expect(p.getByRole('status').filter({ hasText: 'Your route' })).toContainText('5 down')
  await press(p, 'Undo point')
  await p.keyboard.press('Escape')
  const tree = await story(p, 'custom path')
  expect(tree).toContain('Your route')
  expect(tree).toContain('Start near')
  await press(p, 'Lock my arrow')
  await press(p, 'Show it with 1 of 5')
  await expect(p.locator('.plans')).toBeVisible()
  expect(await story(p, 'one path')).toContain('Seat 1 leaves')
})

test('keyboard reveal, filter disclosure and round list', async ({ page: p }) => {
  await p.goto('/habits')
  await tab(p, button(p, 'Open the later matches').last())
  await p.keyboard.press('Enter')
  await expect(p.locator('h3:focus')).toBeVisible()
  await tab(p, button(p, 'Show as a table'), true)
  await p.keyboard.press('Enter')
  await tab(p, p.locator('.hb-table'))
  await p.keyboard.press('Escape')
  await expect(button(p, 'Show as a table')).toBeFocused()
  await tab(p, p.locator('#hb-old'))
  await p.keyboard.press('Enter')
  await tab(p, button(p, 'Check this note'))
  await p.keyboard.press('Enter')
  await story(p, 'note')
})

test('reflow keeps titles and text apart', async ({ page: p }) => {
  await p.goto('/')
  await spacing(p)
  await p.locator('h1').waitFor()
  const crowded = await p.locator('h1 .line').evaluateAll(es => es.some(e =>
    e.getBoundingClientRect().height < parseFloat(getComputedStyle(e).lineHeight) - 1))
  expect(crowded).toBe(false)
  await press(p, 'Use my words')
  await expect(p.getByRole('textbox')).toBeFocused()
  await p.keyboard.type('Try')
  expect.soft(await p.locator('.start-say [role=status]').count()).toBe(0)
})

test('short screens leave room for the motion controls', async ({ page: p }) => {
  await p.setViewportSize({ width: 320, height: 200 })
  await p.emulateMedia({ reducedMotion: 'reduce' })
  await p.goto('/look/kit')
  await spacing(p)
  await press(p, 'Menu')
  await p.keyboard.press('Escape')
  await tab(p, button(p, 'Details'))
  await press(p, 'Details')
  await p.keyboard.press('Escape')
  await tab(p, p.locator('.wheel'))
  await p.keyboard.press('ArrowRight')
  await expect(p.getByRole('status')).toHaveText('2. Draw it')
  await story(p, 'motion controls')
  expect(await p.locator('header').evaluate(e => getComputedStyle(e).position)).not.toBe('sticky')
})

test('round columns remain readable and table paths keep their labels', async ({ page: p }) => {
  await p.setViewportSize({ width: 320, height: 640 })
  await p.goto('/habits')
  await press(p, 'Show as a table')
  const first = p.locator('tbody td').first()
  expect.soft(await first.evaluate(e => e.clientWidth)).toBeGreaterThan(120)
  await shot(p, 'rows')
  await p.goto('/table')
  await expect(p.getByText('Leave at', { exact: true }).first()).toBeVisible()
  await shot(p, 'destinations')
})

test('map and words do not compete with the answer', async ({ page: p }) => {
  await p.goto('/')
  await press(p, 'Draw what you would do')
  await press(p, 'Stay here')
  await press(p, 'Lock my arrow')
  await press(p, 'Show it with 1 of 5')
  await expect(p.locator('.plans')).toBeVisible()
  const tree = await story(p, 'hold')
  expect.soft(tree.match(/Nobody goes to that spot/g)).toHaveLength(1)
  await press(p, 'Change the words')
  await expect(p.getByRole('textbox')).toBeVisible()
  expect.soft(await p.locator('main [role=status]').count()).toBe(0)
})

test('expanded habits and match dates keep a place in the list', async ({ page: p }) => {
  const season = files().season
  const habits = Array.from({ length: 10 }, (_, i) => habit(Array.from({ length: 8 }, () => [8, 12]), [[6, 12]], { id: 'h' + i, team: 'Team ' + i }))
  await p.route('**/assets/habits-*.json', r => r.fulfill({ json: { ...season, lastMatch: undefined, madeUp: true, habits } }))
  await p.goto('/habits?habit=h0')
  await tab(p, p.locator('.hb-matches > summary'))
  await p.keyboard.press('Enter')
  const matches = p.getByRole('button', { name: 'Show all 8 matches' })
  await tab(p, matches)
  await p.keyboard.press('Enter')
  await expect.soft(p.locator('[data-match]').nth(6).locator('button').first()).toBeFocused({ timeout: 1000 })
  await p.keyboard.press('Escape')
  await expect.soft(matches).toBeFocused({ timeout: 1000 })
  await tab(p, p.locator('summary', { hasText: 'All habits' }))
  await p.keyboard.press('Enter')
  const show = p.getByRole('button', { name: /^Show all .* habits$/ })
  await tab(p, show)
  const before = await p.locator('.hb-fold .hb-all li').count()
  await p.keyboard.press('Enter')
  await expect.soft(p.locator('.hb-fold .hb-all button').nth(before)).toBeFocused()
  await p.keyboard.press('Escape')
  await expect.soft(show).toBeFocused()
})

test('the habit is said once and all nine filter values fit', async ({ page: p }) => {
  await p.setViewportSize({ width: 390, height: 844 })
  await p.goto('/habits')
  await spacing(p)
  await press(p, 'More filters')
  const text = await p.locator('.hb-who').innerText()
  const tree = await story(p, 'filter story')
  expect.soft(tree.split(text)).toHaveLength(2)
  await tab(p, p.getByRole('form', { name: 'Filters' }).getByLabel('Line-up'))
  await jump(p, 'End')
  const clipped = await p.locator('.hb-filters select').evaluateAll(es => es.filter(e => {
    const s = getComputedStyle(e)
    const ctx = document.createElement('canvas').getContext('2d')!
    ctx.font = s.fontWeight + ' ' + s.fontSize + ' ' + s.fontFamily
    ctx.letterSpacing = s.letterSpacing
    const value = (e as HTMLSelectElement).selectedOptions[0]!.text
    return s.opacity !== '0' && ctx.measureText(value).width > e.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight)
  }).map(e => (e as HTMLSelectElement).value))
  expect.soft(clipped).toEqual([])
  for (const select of await p.locator('.hb-filters select').all()) {
    expect(await select.evaluate(e => e.previousElementSibling?.textContent)).toBe(await select.evaluate(e => (e as HTMLSelectElement).selectedOptions[0]!.text))
  }
  await shot(p, 'filter-values')
})

test('the seat choices tell which seats have locked', async ({ page: p }) => {
  await p.goto('/')
  await press(p, 'Draw what you would do')
  await press(p, 'Stay here')
  await press(p, 'Lock my arrow')
  await expect(p.getByRole('heading', { name: 'Seat 2 of 5' })).toBeVisible()
  const tree = await story(p, 'second seat')
  expect.soft(tree).toContain('Seat 1 locked')
  expect.soft(tree).toContain('Seat 3 waiting')
  expect.soft(tree).toContain('Enemy near')
  expect.soft(tree).toContain('Seat 2 starts')
})

test('phone controls follow the displayed order', async ({ page: p }) => {
  await p.setViewportSize({ width: 390, height: 844 })
  await p.emulateMedia({ reducedMotion: 'reduce' })
  await p.goto('/')
  await p.locator('h1').waitFor()
  const tree = await story(p, 'tall phone')
  expect.soft(tree.indexOf('Draw what you would do')).toBeLessThan(tree.indexOf('Play the example'))
  const team = p.getByLabel('Opponent')
  await tab(p, team)
  await p.keyboard.press(TAB)
  await expect(button(p, 'Draw what you would do')).toBeFocused()
  await p.keyboard.press(TAB)
  await expect(button(p, 'Play the example')).toBeFocused()
  await p.keyboard.press(TAB)
  await expect(button(p, 'Use my words')).toBeFocused()
})

test('spacing keeps the start button, route help and comparison clear', async ({ page: p }) => {
  await p.setViewportSize({ width: 320, height: 200 })
  await p.emulateMedia({ reducedMotion: 'reduce' })
  await p.goto('/')
  await spacing(p)
  for (let round = 1; round <= 2; round++) {
    await press(p, round === 1 ? 'Draw what you would do' : 'Try it on a similar round')
    await tab(p, p.getByText('Edit the route', { exact: true }))
    await p.keyboard.press('Enter')
    const route = await story(p, 'route editor ' + round)
    expect.soft(route).toContain('Walls')
    await p.keyboard.press('Escape')
    await tab(p, p.getByLabel(/Choose a place/), true)
    await jump(p, 'End')
    await press(p, 'Lock my arrow')
    await press(p, 'Show it with 1 of 5')
    await story(p, 'partial reveal ' + round)
    await press(p, round === 1 ? 'Change the words' : 'Put both side by side')
  }
  await story(p, 'narrow comparison')
  const title = p.locator('h1')
  await expect(title).toBeFocused()
  const r = (await title.boundingBox())!
  const peek = (await p.locator('.look-over:visible').first().boundingBox())!
  expect.soft(r.x + r.width <= peek.x || r.y + r.height <= peek.y).toBe(true)
  await press(p, 'Finish with these words')
  await story(p, 'narrow line')
  if (await p.getByRole('checkbox').count()) {
    await tab(p, p.getByRole('checkbox'))
    await p.keyboard.press('Space')
  }
  await press(p, 'Make the card')
  await story(p, 'narrow card')
})

test('closed opponent control has room for its full value', async ({ page: p }) => {
  await p.emulateMedia({ reducedMotion: 'reduce' })
  await p.goto('/')
  const team = p.getByLabel('Opponent')
  await tab(p, team)
  for (const width of [360, 390, 1366]) {
    await p.setViewportSize({ width, height: 768 })
    for (const key of ['Home', 'End']) {
      await jump(p, key)
      expect.soft(await team.evaluate(e => {
        const s = getComputedStyle(e)
        const ctx = document.createElement('canvas').getContext('2d')!
        ctx.font = s.fontWeight + ' ' + s.fontSize + ' ' + s.fontFamily
        return e.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight) - ctx.measureText((e as HTMLSelectElement).selectedOptions[0]!.text).width
      }), 'room at ' + width).toBeGreaterThanOrEqual(-1)
    }
  }
})

test('contrast borders leave room around the counting help', async ({ page: p }) => {
  await p.setViewportSize({ width: 320, height: 640 })
  await p.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' })
  await p.goto('/habits')
  await spacing(p)
  const help = button(p, 'How this was counted')
  await tab(p, help)
  await shot(p, 'counting-help')
  for (const control of [help, button(p, 'More filters')]) {
    expect.soft(await control.evaluate(e => {
      const text = document.createRange()
      text.selectNodeContents(e)
      const r = e.getBoundingClientRect()
      const t = text.getBoundingClientRect()
      return Math.min(t.left - r.left, r.right - t.right)
    })).toBeGreaterThanOrEqual(10)
  }
})

test('turning the phone keeps the keyboard on the main button', async ({ page: p }) => {
  await p.setViewportSize({ width: 390, height: 844 })
  await p.goto('/')
  await p.waitForFunction(() => !('duckDraft' in window))
  const draw = button(p, 'Draw what you would do')
  const below = () => p.evaluate(() => !document.querySelector('.start-say .main-button') && !!document.querySelector('.main-button'))
  await expect.poll(below).toBe(true)
  await draw.focus()
  await p.setViewportSize({ width: 844, height: 390 })
  await expect.poll(below).toBe(false)
  await expect(draw).toBeFocused()
  await p.setViewportSize({ width: 390, height: 844 })
  await expect.poll(below).toBe(true)
  await expect(draw).toBeFocused()
})

test('shorter phone layouts put the draw button before the opponent', async ({ page: p }) => {
  await p.emulateMedia({ reducedMotion: 'reduce' })
  await p.goto('/')
  const draw = button(p, 'Draw what you would do')
  const opponent = p.getByLabel('Opponent')
  for (const [width, height] of [[360, 844], [390, 820], [540, 900], [800, 1024]] as const) {
    await p.setViewportSize({ width, height })
    // A new size gives the button a new place, so it can be out of the page for a moment.
    await expect.poll(async () => {
      const [first, second] = [await draw.boundingBox(), await opponent.boundingBox()]
      return !!first && !!second && first.y < second.y
    }, { message: 'button above the opponent at ' + width }).toBe(true)
    await draw.press(TAB)
    await expect(button(p, 'Play the example')).toBeFocused()
    const tree = await story(p, 'order at ' + width)
    expect.soft(tree.indexOf('Draw what you would do')).toBeLessThan(tree.indexOf('Opponent'))
  }
})

test('a tap right after a key press is not lost when the lock bar moves', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await button(page, 'Draw what you would do').click()
  await pick(page, { index: 1 })
  await page.getByLabel(/Leave at/).press('Home')
  const stay = button(page, 'Stay here')
  await stay.scrollIntoViewIfNeeded()
  const box = (await stay.boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  expect((await stay.boundingBox())!.y, 'the page moved under the finger').toBeCloseTo(box.y, 0)
  await page.mouse.up()
  await expect(stay).toHaveAttribute('aria-pressed', 'true')
})
