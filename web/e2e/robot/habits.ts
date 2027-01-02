import { expect, type Locator, type Page } from '@playwright/test'
import assert from 'node:assert/strict'
import { enter } from '../help.ts'
import type { Check } from './links.ts'
import { open } from './audit.ts'
import { everyView } from '../../src/habits/count.ts'
import { shipped } from '../../src/habits/testing.ts'

const options = (select: Locator) => select.locator('option:enabled')
  .evaluateAll(nodes => nodes.map(n => (n as HTMLOptionElement).value))

export async function habits(page: Page, check: Check, picks: (selector: string) => Promise<void>,
  follow: (link: Locator, key: string) => Promise<void>) {
  const button = (name: string | RegExp) => page.getByRole('button', { name, exact: true }).first()
  const choose = async (select: Locator, value: string) => {
    await select.selectOption(value)
    await expect(select).toHaveValue(value)
    await check('pick ' + value)
  }
  const click = async (item: Locator) => {
    const name = await item.innerText()
    await enter(item)
    await check(name)
  }
  let rings = 0
  // Only some parts have rings, so switching to the other matches can take that button away. Press it first.
  const swaps = async (selector: string) => {
    const lands = button('Where it lands')
    if (await lands.isVisible()) {
      rings++
      await click(lands)
      await expect(page.locator('[data-landing]').first()).toBeVisible()
      await click(lands)
    }
    for (const item of await page.locator(selector).filter({ hasNotText: 'Where it lands' }).all()) await click(item)
  }
  await click(button('How this was counted'))
  await click(page.getByRole('dialog').getByRole('button', { name: 'Close' }))
  await click(page.locator('#hb-old'))
  await click(button('Check this note'))
  await click(page.locator('[data-note]').getByRole('button', { name: 'Show it on the map' }))
  await expect(page.locator('[data-later]')).toBeVisible()
  await click(button('More filters'))
  await picks('.hb-filters > .hb-pick select, .hb-note select')

  // Map changes both lists of abilities, the agents and the places in an old note.
  for (const form of ['.hb-filters', '.hb-note']) {
    const map = page.locator(form).getByLabel('Map', { exact: true })
    for (const value of await options(map)) {
      await choose(map, value)
      await picks(form + ' > .hb-pick:nth-child(4 of .hb-pick) select')
      await picks(form === '.hb-note' ? '.hb-note .hb-pick:last-child select' : '.hb-extra .hb-pick:first-child select')
    }
  }
  await click(button('Check this note'))
  await expect(page.locator('[data-note]')).toBeVisible()

  await open(page, '/habits')
  // Coming back from a practice shuts the folds again.
  const unfold = async () => {
    for (const fold of await page.locator('main details.hb-fold').all())
      if (await fold.getAttribute('open') === null) await click(fold.locator('summary').first())
  }
  await unfold()
  const more = button(/^Show all \d+ habits/)
  if (await more.isVisible()) await click(more)
  const all = page.locator('.hb-all button')
  const count = await all.count()
  assert(count)
  for (let i = 0; i < count; i++) {
    await unfold()
    if (await more.isVisible()) await click(more)
    await click(all.nth(i))
    await expect(all.nth(i)).toHaveAttribute('aria-current', 'true')
    const filters = button('More filters')
    if (await filters.isVisible()) await click(filters)
    await picks('.hb-extra > .hb-pick:not(:first-child) select')
    const later = button(/^Open the later match/)
    if (await later.isVisible()) await click(later)
    await expect(page.locator('[data-later]')).toBeVisible()
    await swaps('.hb-main .hb-swap button, [aria-labelledby=hb-examples] button')
    await unfold()
    const matches = button(/^Show all \d+ matches/)
    if (await matches.isVisible()) await click(matches)
    for (const box of await page.locator('.hb-box').all()) {
      await enter(box)
      await expect(box).toHaveAttribute('aria-expanded', 'true')
    }
    const table = button('Show as a table')
    if (await table.isVisible()) {
      await click(table)
      await click(button('Show as boxes'))
    }
    const practice = page.locator('main a.hb-go[href^="/?habit="]').first()
    if (await practice.isVisible()) await follow(practice, 'practise')
  }

  assert(rings, 'no habit offered its rings')

  await open(page, '/habits?patch=missing')
  await click(button('Clear patch'))
  await expect(page.locator('[data-seen]')).toHaveAttribute('data-seen', 'habit')
  const empty = new URL(page.url())
  empty.searchParams.set('ability', 'missing')
  await open(page, empty.href)
  await click(button(/^Switch to /))
  await expect(page.locator('[data-seen]')).toHaveAttribute('data-seen', 'habit')
  assert.equal(new URL(page.url()).searchParams.get('team'), empty.searchParams.get('team'))
  await open(page, empty.href)
  await click(page.locator('.hb-door').first())
  await expect(page.locator('[data-seen]')).toHaveAttribute('data-seen', 'habit')

  // Also open combinations. The same option can yield a different page for each team.
  const data = shipped()
  const views = everyView(data)
  assert(data.madeUp && views.length && data.weapons.length)
  for (const view of views) {
    await page.evaluate(query => {
      history.replaceState(null, '', '/habits?' + query)
      dispatchEvent(new PopStateEvent('popstate'))
    }, view)
    await expect(page.locator('[data-seen]')).toHaveAttribute('data-view', view)
    await check(view, true)
  }

  await click(button('Us'))
  const own = page.getByLabel('Our team', { exact: true })
  await own.waitFor()
  for (const team of await options(own)) {
    await choose(own, team)
    const others = page.getByRole('navigation', { name: 'More of our habits' }).getByRole('button')
    const names = await others.allTextContents()
    for (const name of ['', ...names]) {
      if (name) await click(button(name))
      await swaps('.hb-own .hb-swap button')
      const link = page.locator('.hb-own a')
      if (await link.isVisible()) await follow(link, 'attack')
    }
  }
  await click(button('Them'))
  await expect(page.locator('.hb-filters')).toBeVisible()
}
