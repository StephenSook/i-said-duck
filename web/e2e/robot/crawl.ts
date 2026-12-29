import { expect, type Page } from '@playwright/test'
import assert from 'node:assert/strict'
import { audit, monitor, open, twice, routes, floor } from './audit.ts'
import { navigation, wheel } from './links.ts'
import { habits } from './habits.ts'
import pond from '../../../content/made-up/scenes.json' with { type: 'json' }
import court from '../../../content/made-up/season/scenes.json' with { type: 'json' }
import roof from '../../../content/made-up/season/rooftops.json' with { type: 'json' }
import { names, counts } from './site.ts'

export type Report = (key: string) => void
export const start = 'Draw what you would do'
export { open }

export async function crawl(page: Page, report: Report, short: boolean) {
  const errors = monitor(page)
  const seen = new Set<string>()
  const buttons = new Set<string>()
  let checks = 0
  let stage = ''
  const check = async (step: string, map = false) => {
    checks++
    for (const issue of await audit(page, errors, map))
      report(issue === 'overflow navigation' ? issue : stage + ' ' + step + ' ' + issue)
  }
  async function press(name: string) {
    buttons.add(name)
    if (await twice(page, name)) {
      report('double ' + name)
      // Restore the intended state so later checks still run.
      if (
        ['Play it back', 'Play', 'Pause', 'Show all arrows'].includes(name) &&
        (await page.getByRole('button', { name, exact: true }).count())
      )
        await page.getByRole('button', { name, exact: true }).evaluate((e) => (e as HTMLElement).click())
    }
    await check(name)
  }
  const visit = async (path: string) => {
    stage = path
    await open(page, path)
    await check('open', ['/', '/together', '/habits'].includes(path))
    const actual = new URL(page.url()).pathname
    assert.equal(actual, new URL(path, page.url()).pathname)
    seen.add(actual)
  }
  const nav = navigation(page, check)
  for (const path of routes) {
    await visit(path)
    await expect(page.getByRole('heading', { name: 'Nobody went here' })).toHaveCount(path === '/missing' ? 1 : 0)
    if (path === '/coach') await nav.doors()
    await nav.links()
    if (path === '/story' || path === '/look/kit') await wheel(page, check)
  }
  assert.deepEqual(floor(seen), [])
  async function choices(selector: string) {
    for (const item of await page.locator(selector).all()) {
      await item.evaluate((e) => (e as HTMLElement).click())
      await check(selector)
    }
  }
  const ranges = new Set<string>()
  async function sweep() {
    if (short) return
    for (const slider of await page.locator('input[type=range]').all()) {
      const [min, max, step, initial] = await slider.evaluate((node) => {
        const el = node as HTMLInputElement
        return [+el.min, +el.max, +el.step, +el.value] as const
      })
      const key = [min, max, step].join('/')
      if (ranges.has(key)) continue
      ranges.add(key)
      for (let i = 0; i <= Math.round((max - min) / step) + 1; i++) {
        const value = min + i * step
        await slider.evaluate(
          (node, v) => {
            // Use the native setter so React sees a user change.
            Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(node, String(v))
            node.dispatchEvent(new Event('input', { bubbles: true }))
          },
          value > max ? initial : value,
        )
        await check('slider ' + key, true)
      }
    }
  }
  async function picks(selector = 'select') {
    // One pick can switch another menu off, so look at each menu when its turn comes.
    for (const select of await page.locator(selector).all()) {
      if (!(await select.isVisible()) || (await select.isDisabled())) continue
      const values = await select
        .locator('option:enabled')
        .evaluateAll((opts) => opts.map((o) => (o as HTMLOptionElement).value))
      assert(values.length)
      for (const v of [...values.slice(1), values[0]!]) {
        // An old choice that the new list lacks stays only until something else is picked.
        if (!(await select.locator('option').evaluateAll((opts, v) => opts.some((o) => (o as HTMLOptionElement).value === v), v))) continue
        await select.selectOption(v)
        await expect(select).toHaveValue(v)
        await check('pick ' + v, true)
        if (v === 'Drone') await sweep()
      }
    }
  }
  if (!short) {
    await visit('/coach')
    await choices('input[type=radio]')
    await press('Write the sentence')
    await choices('summary')
    await visit('/table')
    await picks()
    await press('Open table')
    await page.getByRole('slider').waitFor()
    await page.locator('.practice section :is(canvas, svg.map):visible').first().waitFor()
    await choices('tbody button')
    await page.getByRole('slider').press('End')
    await check('table end')
    await press('Change paths')
    const scenes = [...pond, ...court, ...roof.scenes]
    assert(pond.length && court.length && roof.scenes.length)
    for (const { scene } of scenes) {
      assert(scene.madeUp)
      await visit('/#' + new URLSearchParams({ round: scene.id, step: 'draw', words: 'Wait here ' + scene.id }))
      await page.locator('.drawing').waitFor()
      await expect.poll(() => page.evaluate(() => {
        const saved = sessionStorage.getItem('duck-step-' + history.state?.usr?.step)
        return saved && JSON.parse(saved).room.now.sceneId
      })).toBe(scene.id)
      await check('draw ' + scene.id, true)
      await picks()
      await choices('summary')
    }
    await visit('/habits')
    await habits(page, check, picks, nav.follow)
    await press('Both')
    await page.getByRole('region', { name: 'Both teams' }).waitFor()
    await press('Later')
    await press('First')
    await check('both teams', true)
    await visit('/habits?team=Nobody')
    await expect(page.locator('[data-empty]')).toBeVisible()
    await expect(page.getByRole('button', { name: /^Switch to / })).toHaveCount(0)
    await page.getByRole('button', { name: 'More filters' }).click()
    await page.locator('.hb-filters').getByLabel('Opponent').selectOption('The Geese')
    await page.waitForURL((url) => url.searchParams.get('team') !== 'Nobody')
    await check('way out', true)
  }
  await visit('/')
  await press('Play the example')
  const example = page.getByRole('dialog', { name: 'Example' })
  await expect(example.locator('[data-arrow]')).toHaveCount(10)
  await expect(example.locator('.big-words')).toHaveText(['Nobody has the job.', 'Seat 2 has the job.'])
  await check('both examples', true)
  await press('Try it yourself')
  await expect(page.getByRole('button', { name: start })).toBeFocused()
  await picks()
  await press('Use my words')
  await choices('input[type=checkbox]')
  await choices('input[type=checkbox]')
  const opponent = page.getByLabel('Opponent')
  const teams = await opponent.locator('option').count()
  assert(teams, 'No opponents to play')
  async function round(all: number) {
    for (let i = 1; i <= all; i++) {
      await page.getByRole('heading', { name: 'Seat ' + i + ' of 5' }).waitFor()
      await check('seat ' + i, true)
      await picks()
      await press('Lock my arrow')
    }
    if (all < 5) await press('Show it with ' + all + ' of 5')
    else await press('Skip')
    await page.getByRole('button', { name: 'Play it back' }).waitFor()
    const said = page.locator('.reveal-said')
    const title = (await said.locator('h1').textContent())?.trim() ?? ''
    if (/the job\.|kept clear\.|spent anything here\./.test(title)) {
      const arrows = all === 1 ? '1 arrow' : all + ' arrows'
      await expect(said.locator(':scope > p').first()).toHaveText(new RegExp('^' + arrows + ', [1-5] plans?\\.$'))
    }
    await check('reveal', true)
  }
  // When the job is done, the page offers the last line instead of a change.
  const finish = async () => {
    const open = page.getByRole('button', { name: 'Finish with these words', exact: true })
    await press(await open.isVisible() ? 'Finish with these words' : 'Write the last line')
  }
  // The Geese, the Swans and Kettles follow each other. Our attackers round stands beside them, so it leads back to the first.
  const after = ['The Swans', 'Kettles', 'The Geese', 'The Geese']
  assert.equal(teams, after.length)
  for (let i = 0; i < teams; i++) {
    await opponent.selectOption({ index: i })
    await press(start)
    await round(short ? 1 : 5)
    // In our attackers round the setup is our own, so the button names our defender.
    const ours = page.getByRole('button', { name: 'Where our defender stood', exact: true })
    await press(await ours.isVisible() ? 'Where our defender stood' : 'Where the player stood')
    await press('Play it back')
    await press('Play')
    await press('Pause')
    await sweep()
    await page.locator('input[type=range]').press('End')
    await press('Play again')
    await press('Show all arrows')
    await finish()
    if (!short) {
      await press('Go back')
      await press('Change the words')
      await choices('input[type=radio]')
      await page.locator('input[type=radio]').first().check()
      await press('Try it on a similar round')
      await round(5)
      await press('Put both side by side')
      await finish()
    }
    await choices('input[type=checkbox]')
    // One player with the job needs a seat before there is a card.
    const seat = page.getByLabel('Which seat?')
    if (await seat.isVisible() && await seat.isEnabled()) await seat.selectOption('Seat 1')
    // Our attackers round ends with one change for our own defence.
    const change = page.getByLabel('What will we change on defence?')
    if (await change.isVisible()) await change.fill('Move the turret.')
    await press('Make the card')
    await press('Print it')
    await press('Copy for team chat')
    if (short) break
    await press('Another team')
    await expect(page.locator('.note')).toContainText(after[i]!)
    if (i + 1 < teams) await visit('/')
  }
  if (!short) {
    for (let n = 1; n < 5; n++) {
      await visit('/')
      await press(start)
      await round(n)
    }
    await visit('/together')
    await press('Show coach and player side by side')
    await press('Lock the words and send them')
    await page.locator('.drawing').waitFor()
    await picks()
    await press('Lock my arrow')
    await press('Show it with 1 of 5')
    await page.locator('[data-viewer=screen] [data-arrow]').first().waitFor()
    await check('demonstration', true)
    for (const n of [5, 1, 2, 3, 4]) {
      await visit('/together')
      await page.locator('textarea').fill('Clear it')
      await press('Lock the words and send them')
      for (let i = 1; i <= n; i++) {
        if (i !== 1) await press('Take seat ' + i)
        await page.locator('.drawing').waitFor()
        await picks()
        await press('Lock my arrow')
        await press('Clear')
        await press('it')
        await press(i % 2 ? 'I chose this' : 'I took it this way')
        await press('Skip')
      }
      await press(n === 5 ? 'Show all five' : 'Show it with ' + n + ' of 5')
      await press(n === 5 ? 'Change the words' : 'Start over')
      if (n === 5) {
        await page.locator('textarea').fill('Wait here')
        await press('Try it on a similar round')
        await page.locator('.drawing').waitFor()
        await picks()
        await press('Lock my arrow')
        await press('Show it with 1 of 5')
        await press('Start over')
      }
    }
  }
  for (const [label, value] of Object.entries({
    long: 'a '.repeat(99) + 'ab',
    solid: '待機'.repeat(100),
    rtl: 'انتظر هنا',
    symbol: 'Wait \u{1f986}',
  })) {
    await visit('/')
    // The page keeps what you typed, so the field may already be open.
    if (!(await page.locator('textarea').count())) await press('Use my words')
    await page.locator('textarea').fill(value)
    await page.getByRole('button', { name: start }).click()
    await page.locator('.drawing').waitFor()
    await check(label, true)
  }
  console.log(
    page.viewportSize(),
    seen.size,
    'routes',
    nav.seen.size,
    'links',
    buttons.size,
    'buttons',
    checks,
    'checks',
  )
}

export async function data(page: Page, report: Report) {
  const errors = monitor(page)
  for (const [i, name] of names.entries()) {
    await open(page, '/habits?team=' + encodeURIComponent(name))
    const card = page.locator('[data-seen]')
    await card.locator(':not(option)').getByText(name).filter({ visible: true }).first().waitFor()
    const words = (await card.innerText()).replace(/\s+/g, ' ')
    if (counts[i]) assert.match(words, new RegExp('1 of ' + counts[i]!.toLocaleString('en-US').replace(',', ',?') + ' round'))
    else assert.match(words, /No (matches in the data|first matches for Jo yet)/)
    assert.equal(await page.locator('.hb-box').count(), counts[i])
    for (const fault of await audit(page, errors, true))
      report(fault === 'overflow navigation' ? fault : name + ' ' + fault)
  }
}
