import { expect, type Page } from '@playwright/test'
import assert from 'node:assert/strict'
import { audit, monitor, twice, routes, floor } from './audit.ts'
import { names, counts } from './site.ts'

export type Report = (key: string) => void
export const start = 'Draw what you would do'
export async function open(page: Page, path: string) {
  await page.goto(path)
  await page.locator('main').waitFor()
  // The habit page asks for its counts after it opens.
  await page.waitForLoadState('networkidle')
}

export async function crawl(page: Page, report: Report, short: boolean) {
  const errors = monitor(page)
  const seen = new Set<string>()
  const links = new Set<string>()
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
    seen.add(new URL(page.url()).pathname)
  }
  for (const path of routes) {
    await visit(path)
    // A seat link opens in its own tab, so this walk leaves it alone.
    const shown = page.locator('a:not([target=_blank])').filter({ visible: true })
    const read = (nodes: HTMLAnchorElement[]) =>
      nodes.map(link => [link.innerText, link.origin === location.origin ? link.pathname : null] as const)
    const targets = await shown.evaluateAll(read)
    // A link in a closed menu cannot be clicked, but it must still go to a page this list visits.
    for (const [, target] of await page.locator('a').evaluateAll(read)) if (target && !routes.includes(target)) report('unknown link ' + target)
    for (const [i, [name, target]] of targets.entries()) {
      if (!target) continue
      const key = name + target
      if (links.has(key)) continue
      links.add(key)
      await shown.nth(i).click()
      await page.waitForURL((url) => url.pathname === target)
      await page.locator('main').waitFor()
      await check('link ' + target)
      if (path !== target) await visit(path)
    }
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
  async function picks() {
    // One pick can switch another menu off, so look at each menu when its turn comes.
    for (const select of await page.locator('select').all()) {
      if (!(await select.isVisible()) || (await select.isDisabled())) continue
      const values = await select
        .locator('option:enabled')
        .evaluateAll((opts) => opts.map((o) => (o as HTMLOptionElement).value))
      assert(values.length)
      for (const v of [...values.slice(1), values[0]!]) {
        await select.evaluate((node, value) => {
          ;(node as HTMLSelectElement).value = value
          node.dispatchEvent(new Event('change', { bubbles: true }))
        }, v)
        // The menu must keep what was picked, also when other menus change with it.
        if (stage === '/habits') await expect(select).toHaveValue(v)
        await check('pick ' + v, true)
        if (v === 'Drone') await sweep()
      }
    }
  }
  if (!short) {
    await visit('/habits')
    await picks()
    await visit('/habits')
    await page.getByRole('button', { name: 'More filters' }).click()
    await check('more filters', true)
    await picks()
    await visit('/habits')
    for (const name of [/^Open the later match/, 'Show as a table', 'Show as boxes']) {
      await page.getByRole('button', { name }).first().click()
      await check('press ' + name, true)
    }
    await visit('/habits?team=Nobody')
    await page.getByRole('button', { name: 'Show the strongest habit' }).click()
    await page.waitForURL((url) => url.searchParams.get('team') !== 'Nobody')
    await check('way out', true)
  }
  await visit('/')
  await picks()
  await press('Use my words')
  await choices('input[type=checkbox]')
  await choices('input[type=checkbox]')
  const teams = await page.locator('select option').count()
  async function round(all: number) {
    for (let i = 1; i <= all; i++) {
      await page.getByRole('heading', { name: 'Seat ' + i + ' of 5' }).waitFor()
      await check('seat ' + i, true)
      await picks()
      await press('Lock my arrow')
    }
    await press(all === 5 ? 'Show all five' : 'Show it with ' + all + ' of 5')
    await page.getByRole('button', { name: 'Play it back' }).waitFor()
    await check('reveal', true)
  }
  for (let i = 0; i < teams; i++) {
    await page.locator('select').selectOption({ index: i })
    await press(start)
    await round(short ? 1 : 5)
    await press('Play it back')
    await press('Play')
    await press('Pause')
    await sweep()
    await page.locator('input[type=range]').press('End')
    await press('Play again')
    await press('Show all arrows')
    await press('Finish with these words')
    if (!short) {
      await press('Go back')
      await press('Change the words')
      await choices('input[type=radio]')
      await page.locator('input[type=radio]').first().check()
      await press('Try it on a similar round')
      await round(5)
      await press('Put both side by side')
      await press('Write the last line')
    }
    await choices('input[type=checkbox]')
    await press('Make the card')
    await press('Print it')
    await press('Copy for team chat')
    if (short) break
    await press(await page.getByRole('button', { name: /another team|first team/ }).innerText())
  }
  if (!short) {
    for (let n = 1; n < 5; n++) {
      await visit('/')
      await press(start)
      await round(n)
    }
    for (const n of [5, 1, 2, 3, 4]) {
      await visit('/together')
      await page.locator('textarea').fill('Clear it')
      await press('Lock the words and send them')
      for (let i = 1; i <= n; i++) {
        await press('Seat ' + i)
        await picks()
        await press('Lock my arrow')
        await press('Clear')
        await press('it')
        await press(i % 2 ? 'I chose this' : 'I took it this way')
      }
      await press(n === 5 ? 'Show all five' : 'Show it with ' + n + ' of 5')
      await press(n === 5 ? 'Change the words' : 'Start over')
      if (n === 5) {
        await page.locator('textarea').fill('Wait here')
        await press('Try it on a similar round')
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
    links.size,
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
    else assert.match(words, /No matches in the data/)
    assert.equal(await page.locator('.hb-box').count(), counts[i])
    for (const fault of await audit(page, errors, true))
      report(fault === 'overflow navigation' ? fault : name + ' ' + fault)
  }
}
