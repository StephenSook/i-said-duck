// Shared by the browser tests: what every screen must pass, and how a room of seven tabs is opened.
import { expect, type BrowserContext, type Locator, type Page } from '@playwright/test'

/** Safari's own Tab key passes over links and buttons. With Option it stops at all of them, as Tab does everywhere else. */
const option = process.env.E2E_ENGINE === 'webkit' && process.platform === 'darwin' ? 'Alt+' : ''
export const TAB = option + 'Tab'
export const BACK_TAB = option + 'Shift+Tab'

// Only the keyboard moves focus. Check the actual focus target, including intermediate stops.
export async function tab(p: Page, target: Locator, backwards = false) {
  await expect(target).toBeVisible()
  for (let i = 0; i < 55; i++) {
    if (await target.evaluateAll(es => es.some(e => e === document.activeElement))) return
    await p.keyboard.press(backwards ? BACK_TAB : TAB)
    const problem = await p.evaluate(() => {
      const e = document.activeElement!
      const r = e.getClientRects()[0]!
      // A long table is taller than the window, so look at the middle of the part that shows.
      const middle = (from: number, to: number, end: number) => (Math.max(from, 0) + Math.min(to, end)) / 2
      const hit = document.elementFromPoint(middle(r.left, r.right, innerWidth), middle(r.top, r.bottom, innerHeight))
      if (e === document.body || !e.contains(hit) || parseFloat(getComputedStyle(e).outlineWidth) < 3)
        return e.outerHTML.slice(0, 110)
    })
    expect.soft(problem).toBeUndefined()
  }
  throw Error('Cannot reach ' + String(target))
}

/** Everything a page complained about. Look at it at the end. */
export function watch(page: Page, faults: string[] = []) {
  page.on('console', (m) => { if (m.type() === 'error') faults.push(m.text()) })
  page.on('pageerror', (e) => faults.push(e.message))
  return faults
}

/** No page wider than the screen, and no broken words. */
export async function whole(page: Page) {
  // A phone browser grows innerWidth with a page that is too wide, so compare with the screen we asked for.
  expect(await page.evaluate(() => document.documentElement.scrollWidth), 'page is too wide').toBeLessThanOrEqual(page.viewportSize()!.width)
  // A copied link stands in a text box as random letters, so NaN counts only at the start of a word.
  await expect(page.locator('body')).not.toContainText(/(?<![\w-])NaN|undefined|\[object/)
}

/** The same, and nothing too small to press or to read. */
export async function fits(page: Page) {
  await whole(page)
  const low = await page.locator('main').locator('button, select, summary, textarea, a.button, a.toggle').evaluateAll((all) =>
    all.map((e) => ({ name: `${e.tagName} ${e.textContent!.slice(0, 24)}`, tall: e.getBoundingClientRect().height })).filter((b) => b.tall > 0 && b.tall < 47.5))
  expect(low, 'too small to press').toEqual([])
  // A closed section still has a size, so ask if the words can be seen.
  // A map sets its letters from its own width, a moment after the window changed. A real fault is still there a second later.
  const tiny = () => page.locator('main *').evaluateAll((all) => all
    .filter((e) => e.checkVisibility() && e.getBoundingClientRect().width > 0 && [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim()))
    .map((e) => {
      const map = e.closest('svg.map') as SVGSVGElement | null
      const scale = map ? map.getBoundingClientRect().width / map.viewBox.baseVal.width : 1
      return { text: e.textContent!.slice(0, 24), px: parseFloat(getComputedStyle(e).fontSize) * scale }
    }).filter((t) => t.px < 13.9))
  await expect.poll(tiny, { message: 'too small to read', timeout: 1000 }).toEqual([])
}

export const lock = (page: Page) => page.getByRole('button', { name: 'Lock my arrow' })
/** Enter on a button, the way a hand gets there: another key comes first. Without one, a second Enter so soon counts as the same press. */
export async function enter(target: Locator, key = 'Enter') {
  await target.focus()
  await target.page().keyboard.press('Shift')
  await target.press(key)
}
export const press = (page: Page, name: string | RegExp) => page.getByRole('button', { name }).click()
export const pick = (page: Page, place: string | { index: number }) => page.getByLabel(/No drawing/).selectOption(place)

/** Drag from the player's own dot by a few metres on the map. */
export async function draw(page: Page, dx: number, dy: number) {
  const map = page.locator('svg.map.drawing')
  await map.scrollIntoViewIfNeeded()
  const box = (await map.boundingBox())!
  const wide = await map.evaluate((e) => (e as unknown as SVGSVGElement).viewBox.baseVal.width)
  const dot = (await map.locator('[data-dot="You"] > :is(rect, circle)').first().boundingBox())!
  const [x, y] = [dot.x + dot.width / 2, dot.y + dot.height / 2]
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + (dx * box.width) / wide, y + (dy * box.width) / wide, { steps: 10 })
  await page.mouse.up()
}

type Activate = (control: Locator) => Promise<void>
const click: Activate = control => control.click()

/** One person, seat after seat. Skip the optional reason after the fifth lock. */
export async function answerAllFive(page: Page, places: string[], activate = click) {
  for (const [i, place] of places.entries()) {
    await expect(page.getByRole('heading', { name: `Seat ${i + 1} of 5` })).toBeVisible()
    if (place === 'stay') await activate(page.getByRole('button', { name: 'Stay here' }))
    else await pick(page, place)
    await activate(lock(page))
  }
  if (places.length < 5) return
  // Only a person playing alone is asked about the last arrow. Five people passing one phone are not.
  const skip = page.getByRole('button', { name: 'Skip', exact: true })
  await expect(skip.or(page.getByRole('button', { name: 'Show all five' }))).toBeVisible()
  if (await skip.isVisible()) await activate(skip)
}

/** Writes the last line. Leaves the job open when nobody covered it. */
export async function finish(page: Page, activate = click) {
  await expect(page.getByRole('heading', { name: /^(The last line|Finish with these words)$/ })).toBeVisible()
  const open = page.getByLabel(/Leave this open/)
  if (await open.count() && !await open.isChecked()) await activate(open)
  await activate(page.getByRole('button', { name: 'Make the card' }))
}

export type Tabs = { coach: Page; players: Page[]; big: Page; faults: string[]; all: Page[] }

/** The coach, five players and the big screen, each in its own tab of one browser. */
export async function openTabs(context: BrowserContext, { seats = 5, big = true } = {}): Promise<Omit<Tabs, 'big'> & { big: Page | null }> {
  const faults: string[] = []
  const open = async (url: string) => { const page = await context.newPage(); watch(page, faults); await page.goto(url); return page }
  const coach = await open('/coach')
  const doors = coach.locator('.doors a')
  await expect(doors).toHaveCount(6)
  const links = await doors.evaluateAll((all) => all.map((a) => (a as HTMLAnchorElement).href))
  const players: Page[] = []
  for (let i = 0; i < seats; i++) {
    const page = await open(links[i]!)
    await expect(page.getByRole('heading', { name: `You are seat ${i + 1}` })).toBeVisible()
    players.push(page)
  }
  const screen = big ? await open(links[5]!) : null
  if (screen) await expect(screen.getByText(`${seats} of 5 are here.`)).toBeVisible()
  return { coach, players, big: screen, faults, all: [coach, ...players, ...(screen ? [screen] : [])] }
}

/** The coach picks the first habit and seals a sentence. Every player is on the drawing page after this. */
export async function sayIt(coach: Page, sentence: string) {
  await press(coach, 'Write the sentence')
  await coach.getByLabel('One sentence for tomorrow').fill(sentence)
  await press(coach, /Lock the words/)
}

/** Say why, then skip the guess. */
export async function sayWhy(page: Page, word: string) {
  await page.getByRole('button', { name: word, exact: true }).click()
  await press(page, 'I took it this way')
  await press(page, 'Skip')
  await expect(page.getByRole('heading', { name: 'Locked in' })).toBeVisible()
}
