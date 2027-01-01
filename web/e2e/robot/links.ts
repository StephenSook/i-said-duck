import { expect, type Locator, type Page } from '@playwright/test'
import assert from 'node:assert/strict'
import { audit, monitor, open, routes } from './audit.ts'
import { enter } from '../help.ts'

export type Check = (step: string, map?: boolean) => Promise<void>

export function navigation(page: Page, check: Check) {
  const seen = new Set<string>()

  async function follow(link: Locator, key: string) {
    const source = page.url()
    const url = new URL(await link.evaluate(e => (e as HTMLAnchorElement).href))
    if (url.origin !== new URL(source).origin) {
      assert.equal(url.protocol, 'https:')
      return
    }
    const target = url.pathname + url.search + url.hash
    assert(routes.includes(url.pathname), 'Unknown link ' + target)
    const id = JSON.stringify([key, target])
    if (seen.has(id)) return
    await enter(link)
    // The first page consumes the habit query and keeps the choice in history.
    const habit = url.searchParams.get('habit')
    await page.waitForURL(here => here.pathname === url.pathname &&
      (!!habit || !url.search || here.search === url.search) && here.hash === url.hash)
    await page.locator('main').waitFor()
    const tour = url.hash === '#tour'
    if (tour) await watchTour(target)
    else if (url.hash) assert(await page.evaluate(hash => !!document.getElementById(hash.slice(1)), url.hash), target)
    if (habit && url.pathname === '/') {
      await page.locator('[data-opening]').waitFor()
      await expect.poll(() => page.evaluate(() => {
        const saved = sessionStorage.getItem('duck-step-' + history.state?.usr?.step)
        return saved && JSON.parse(saved).room.habitId
      })).toBe(habit)
    }
    await check('link ' + target)
    seen.add(id)
    if (page.url() !== source && (!url.hash || tour || url.pathname !== new URL(source).pathname)) await open(page, source)
  }

  // Every step waits for Next here, because this robot asks for no motion.
  async function watchTour(target: string) {
    const bar = page.getByRole('region', { name: 'Practice tour' })
    await bar.waitFor()
    if (seen.has('tour')) return
    for (let step = 1; step < 9; step++) {
      await check(target + ' step ' + step)
      const line = await bar.getByRole('status').innerText()
      await enter(bar.getByRole('button', { name: 'Next' }))
      await expect(bar.getByRole('status')).not.toHaveText(line)
    }
    await bar.getByRole('link', { name: 'Try it yourself' }).waitFor()
    seen.add('tour')
  }

  async function links() {
    const path = new URL(page.url()).pathname
    const shown = page.locator('a[href]:visible:not(.doors a):not(dialog a)')
    const keys = await shown.evaluateAll(nodes => nodes.map(a =>
      a.closest('header,footer') ? a.getAttribute('aria-label') ?? a.textContent : null))
    for (const [i, key] of keys.entries()) await follow(shown.nth(i), key ? 'bar ' + key : path + ' ' + i)

    const menu = page.getByRole('button', { name: 'Menu', exact: true })
    if (!(await menu.isVisible())) return
    await enter(menu)
    const sheet = page.getByRole('dialog', { name: 'Menu' })
    await sheet.waitFor()
    await check('open menu')
    if (path === '/look/kit') {
      await enter(sheet.getByRole('button', { name: 'Start drawing' }))
      await check('drawing on')
      await enter(sheet.getByRole('button', { name: 'Stop drawing' }))
    }
    const items = sheet.locator('a[href]')
    const count = await items.count()
    assert(count, 'Empty menu')
    for (let i = 0; i < count; i++) {
      if (!(await sheet.isVisible())) await enter(menu)
      await follow(items.nth(i), 'menu ' + i)
    }
    if (await sheet.isVisible()) await enter(sheet.getByRole('button', { name: 'Close' }))
    if (path === '/look/kit') {
      await enter(page.getByRole('button', { name: 'Details' }))
      const details = page.getByRole('dialog', { name: 'Details' })
      await details.waitFor()
      await check('details')
      await enter(details.getByRole('button', { name: 'Close' }))
      await enter(page.getByRole('button', { name: 'Show sky' }))
      await page.locator('.sky-edge').waitFor()
      await check('sky')
      await enter(page.getByRole('button', { name: 'Show sun' }))
    }
  }

  async function doors() {
    const list = page.locator('.doors li')
    await list.first().waitFor()
    const names = await list.locator('b').allTextContents()
    assert.deepEqual(names, ['Seat 1', 'Seat 2', 'Seat 3', 'Seat 4', 'Seat 5', 'Big screen'])
    for (const [i, name] of names.entries()) {
      const link = list.nth(i).getByRole('link')
      const url = new URL(await link.evaluate(e => (e as HTMLAnchorElement).href))
      assert.equal(url.origin, new URL(page.url()).origin)
      const [child] = await Promise.all([page.context().waitForEvent('page'), link.click()])
      try {
        const errors = monitor(child)
        const screen = name === 'Big screen'
        await child.waitForURL(u => u.pathname === (screen ? '/screen' : '/play'))
        if (screen) await child.getByText(/of 5 are here/).waitFor()
        else await child.getByRole('heading', { name: 'You are ' + name.toLowerCase() }).waitFor()
        assert.deepEqual(await audit(child, errors), [])
        seen.add(name)
      } finally {
        await child.close()
      }
    }
    await check('all invitations')
  }
  return { seen, links, doors, follow }
}

export async function wheel(page: Page, check: Check) {
  const wheel = page.locator('.wheel')
  const scenes = wheel.locator('.disc > .scene')
  const count = await scenes.count()
  assert(count > 0)
  for (let i = 0; i < count; i++) {
    await expect(wheel.getByRole('status')).toHaveText(new RegExp('^' + (i + 1) + '\\. '))
    await expect(scenes.nth(i)).not.toHaveAttribute('inert')
    await check('scene ' + (i + 1))
    await enter(wheel.getByRole('button', { name: 'Next' }))
  }
  await expect(wheel.getByRole('status')).toHaveText(/^1\. /)
  await enter(wheel.getByRole('button', { name: 'Back' }))
  await expect(scenes.last()).not.toHaveAttribute('inert')
  // The skip link is offered only while the cards move.
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  const skip = page.getByRole('link', { name: 'Skip cards' })
  await skip.waitFor({ state: 'attached' })
  const hash = await skip.getAttribute('href')
  await enter(skip)
  await expect.poll(() => page.evaluate(() => location.hash)).toBe(hash)
  assert(await page.evaluate(() => !!document.getElementById(location.hash.slice(1))))
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await check('skip cards')
}
