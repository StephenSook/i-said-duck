import { expect, test } from '@playwright/test'
import { files, habit } from '../src/habits/testing.ts'
import { bothTeams } from '../src/habits/fake.ts'
import { enter, fits } from './help.ts'

test('Us opens both extra attack habits by keyboard and keeps the choice in Both', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/habits?view=us')
  const nav = page.getByRole('navigation', { name: 'More of our habits' })
  const all = nav.locator('summary')
  await expect(nav.getByRole('button')).toHaveText(['Trapwire, Courtyard, attack', 'Trapwire, Rooftops, attack'])
  await expect(all).toHaveText('All our habits (2)')
  await enter(all)
  const extra = nav.locator('details button')
  await expect(extra).toHaveText(['Cyber cage, Courtyard, attack', 'Nanoswarm, Courtyard, attack'])
  for (const width of [320, 390, 768, 1366]) {
    await page.setViewportSize({ width, height: 768 })
    await fits(page)
  }
  await enter(extra.first())
  const own = page.locator('.hb-own')
  await expect(own).toBeFocused()
  await expect(own.locator('[data-ring]')).toHaveAttribute('data-ring', '22')
  await enter(nav.getByRole('button', { name: /Nanoswarm/ }))
  await page.reload()
  await expect(own.locator('[data-ring]')).toHaveAttribute('data-ring', '23')
  await enter(page.getByRole('button', { name: 'Both', exact: true }))
  await expect(page.getByRole('region', { name: 'Both teams' })).toContainText('Us, Teapots on attack')
  await page.goBack()
  await page.getByLabel('Our team').selectOption('The Swans')
  await expect(own).toContainText('Pondside')
  await expect(own).not.toContainText('All our habits')
})

test('Did we change opens by keyboard and keeps our match date through a map switch and reload', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/habits?view=us')
  const summary = page.getByText('Did we change?', { exact: true })
  const field = page.getByLabel('Match date', { exact: true })
  await expect(summary).toBeVisible()
  await expect(field).toBeHidden()
  await enter(summary)
  await expect(field.locator('option')).toHaveText(['Choose a date', ...[1, 2, 3, 4, 5].map(d => 'Mar ' + d + ', 2031')])
  await field.focus()
  await page.keyboard.type('Mar')
  await expect(field).toHaveValue('2031-03-01')
  await expect(page.getByText(/No rounds to count before Mar 1, 2031.*Too few rounds to tell/)).toBeVisible()
  await field.selectOption('2031-03-05')
  await expect(field).toHaveValue('2031-03-05')
  await expect(field).toBeFocused()
  await enter(page.getByRole('button', { name: 'Later match', exact: true }))
  expect(new URL(page.url()).searchParams.get('since')).toBe('2031-03-05')
  await page.reload()
  await expect(field).toHaveValue('2031-03-05')
  await expect(page.getByText('30 of 48 rounds before Mar 5, 2031. 8 of 12 rounds since.')).toBeVisible()
  for (const width of [320, 390, 768, 1366]) {
    await page.setViewportSize({ width, height: 768 })
    await fits(page)
  }
  await page.getByLabel('Our team').selectOption('The Swans')
  await expect(field).toBeHidden()
  expect(new URL(page.url()).searchParams.has('since')).toBe(false)
})

test('Both opens from the example with two numbered pairs in the shipped season', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/habits')
  await expect(page.locator('[data-seen=habit]')).toBeVisible()
  await page.getByRole('button', { name: 'Both', exact: true }).press('Enter')
  await expect(page.getByRole('list', { name: 'Close spots' }).getByRole('listitem')).toHaveText([
    'Bike rack. They: Lanterns, Trapwire, 29 of 48 rounds, Mar 1 to Mar 4, 2031. We: Teapots, Cyber cage, 22 of 48 rounds, Mar 1 to Mar 4, 2031.',
    'Bike rack. They: Lanterns, Trapwire, 29 of 48 rounds, Mar 1 to Mar 4, 2031. We: Teapots, Nanoswarm, 23 of 48 rounds, Mar 1 to Mar 4, 2031.',
  ])
  for (const width of [320, 390, 768, 1366]) {
    await page.setViewportSize({ width, height: 768 })
    await fits(page)
    await expect(page.locator('[data-marker] text')).toHaveText(['1', '2', 'T', 'U', 'U', 'U'])
  }
})

test('Both loads on the first key press and keeps one floor and a readable list', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.route('**/assets/habits-*.json', r => r.fulfill({ json: bothTeams() }))
  const requests: string[] = []
  page.on('request', r => { if (/\/Both-[^/]+\.js$/.test(r.url())) requests.push(r.url()) })
  await page.goto('/habits?team=Teapots&map=courtyard&side=defence')
  await expect(page.locator('[data-seen=habit]')).toBeVisible()
  expect(requests).toHaveLength(0)
  const both = page.getByRole('button', { name: 'Both', exact: true })
  await both.press('Space')
  const list = page.getByRole('list', { name: 'Close spots' })
  await expect(list.getByRole('listitem')).toHaveCount(1)
  expect(requests).toHaveLength(1)
  await expect(list).toContainText('Teapots, Turret, 19 of 40 rounds, Mar 1 to Mar 2, 2031')
  await expect(list).toContainText('Pans, Nanoswarm, 18 of 36 rounds, Mar 1 to Mar 3, 2031')
  await expect(page.locator('.hb-map')).toHaveCount(1)
  await expect(page.locator('[data-marker="T"] rect')).toBeVisible()
  await expect(page.locator('[data-marker="U"] circle')).toBeVisible()
  for (const width of [320, 390, 768, 1366]) {
    await page.setViewportSize({ width, height: 768 })
    await fits(page)
    await expect(page.locator('[data-marker] text')).toHaveText(['1', 'T', 'U'])
  }
  await page.getByLabel('Their side').selectOption('attack')
  await expect(list).toHaveCount(0)
  await page.getByLabel('Opponent', { exact: true }).selectOption('Pans')
  await page.getByLabel('Our team').selectOption('Teapots')
  await page.reload()
  await expect(list).toContainText('They: Pans')
  await expect(list).toContainText('We: Teapots')
})

test('keyboard, shared links and Back keep the team and the match in sync', async ({ page }) => {
  await page.goto('/habits?habit=mugs-rooftops-defence-spycam')
  const us = page.getByRole('button', { name: 'Us', exact: true })
  await us.focus()
  await page.keyboard.press('Space')
  await expect(us).toHaveAttribute('aria-pressed', 'true')
  const own = page.getByRole('region', { name: 'Our own habits' })
  await expect(own).toContainText('Made-up season')
  await expect(own.getByRole('heading')).toHaveText('We set the turret from near Bakery door in 30 of 48 rounds.')
  await expect(own).toContainText('We still do: 8 of 12 rounds, Mar 5, 2031.')
  const first = 'Our team, first matches: 30 of 48 rounds, Mar 1 to Mar 4, 2031, 4 matches.'
  await expect(own).toContainText(first)
  await expect(own).toContainText('Other teams: 11 of 240 rounds')
  await expect(own.getByRole('link', { name: 'Play as the attackers' })).toHaveCount(1)
  await expect(page.getByText('Practise this')).toHaveCount(0)
  await expect(own.locator('[data-ring]')).toHaveAttribute('data-ring', '30')
  await enter(own.getByRole('button', { name: 'Later match' }))
  await page.reload()
  await expect(own.locator('[data-ring]')).toHaveAttribute('data-ring', '8')
  await expect(own).toContainText('We still do: 8 of 12 rounds, Mar 5, 2031.')
  await expect(own).toContainText(first)
  for (const group of await page.locator('.hb-swap').all()) {
    const [a, b] = await group.getByRole('button').evaluateAll(nodes => nodes.map(n => n.getBoundingClientRect().toJSON()))
    for (const rect of [a,b]) expect(Math.min(rect.width, rect.height)).toBeGreaterThanOrEqual(48)
    expect(Math.max(b.left - a.right, b.top - a.bottom)).toBeGreaterThanOrEqual(8)
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width)
  await page.goBack()
  await expect(own.locator('[data-ring]')).toHaveAttribute('data-ring', '30')
  await page.goBack()
  await expect(page.locator('.hb-who')).toContainText('Mugs')
})

test('a keyboard choice stays in the link across habits, periods and views', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/habits?view=us')
  const pick = page.getByRole('combobox', { name: 'Our team' })
  await expect(pick).toHaveValue('Teapots')
  await pick.focus()
  await page.keyboard.type('Th')   // on a Mac the down arrow opens the list
  await expect(pick).toHaveValue('The Geese')
  await expect(pick).toBeFocused()
  const own = page.locator('.hb-own')
  await expect(own.getByRole('link')).toHaveAttribute('href', '/?habit=geese-pondside-alarm')
  await own.getByRole('button', { name: /Turret, Pondside/ }).press('Enter')
  await enter(own.getByRole('button', { name: /^Later/ }))
  await expect(own.locator('[data-ring]')).toHaveAttribute('data-ring', '4')
  expect(new URL(page.url()).searchParams.get('own')).toBe('The Geese')
  await page.reload()
  await expect(pick).toHaveValue('The Geese')
  await expect(own.locator('[data-ring]')).toHaveAttribute('data-ring', '4')
  await expect(own.getByRole('link')).toHaveCount(0)
  await expect(own).toContainText('No practice round')
  for (const width of [320, 390, 768, 1366]) {
    await page.setViewportSize({ width, height: 844 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    expect((await pick.boundingBox())!.height).toBeGreaterThanOrEqual(48)
  }
  await page.getByRole('button', { name: 'Them', exact: true }).click()
  await page.getByRole('form', { name: 'Filters' }).getByLabel('Opponent').selectOption('Mugs')
  await page.getByRole('button', { name: 'Us', exact: true }).click()
  await expect(pick).toHaveValue('The Geese')
  await pick.selectOption('Mugs')
  await expect(own).toContainText('25 of 44 rounds')
  await expect(own.getByRole('link')).toHaveCount(0)
  await page.goBack()
  await expect(pick).toHaveValue('The Geese')
})

test('small samples give both counts without a verdict', async ({ page }) => {
  await page.route('**/assets/habits-*.json', route => route.fulfill({ json: {
    madeUp: true, ownTeam: 'Thimbles', habits: [habit([[2, 3]], [[1, 2]], { team: 'Thimbles', id: 'small' })],
  } }))
  await page.goto('/habits?view=us')
  await expect(page.getByRole('heading', { name: 'Too few rounds to say.' })).toBeVisible()
  await expect(page.locator('.hb-own')).toContainText('2 of 3 rounds')
  await expect(page.locator('.hb-own')).toContainText('1 of 2 rounds')
  await expect(page.locator('.hb-own')).not.toContainText(/Easiest to read|We still do/)
  await expect(page.locator('.hb-own a')).toHaveCount(0)
})

test('a small sample that never did it still shows the other teams', async ({ page }) => {
  await page.route('**/assets/habits-*.json', route => route.fulfill({ json: {
    madeUp: true, ownTeam: 'Teapots', habits: [habit([[0, 3]], [[1, 2]])],
  } }))
  await page.goto('/habits?view=us')
  const own = page.locator('.hb-own')
  await expect(own).toContainText('0 of 3 rounds')
  await expect(own).toContainText('1 of 2 rounds')
  await expect(own).toContainText(/Other teams: \d+ of \d+ rounds, .*20\d\d/)
})

test('our four surest habits are reachable in one press', async ({ page }) => {
  const season = files().season
  const habits = season.habits.filter(h => h.side === 'defence').map(h => ({ ...h, team: 'Teapots' }))
  await page.route('**/assets/habits-*.json', route => route.fulfill({ json: { ...season, lastMatch: undefined, habits } }))
  await page.goto('/habits?view=us')
  const other = page.getByRole('navigation', { name: 'More of our habits' }).getByRole('button')
  await expect(other).toHaveText(['Spycam, Rooftops, defence', 'Trapwire, Courtyard, defence', 'Alarmbot, Rooftops, defence'])
  await other.first().press('Enter')
  await expect(page.locator('.hb-own')).toContainText('No practice round shows this spot from the other side.')
  await enter(other.last())
  await expect(page.locator('.hb-own')).toContainText('It is unclear if we still do:')
  await page.goBack()
  await expect(page.locator('.hb-own')).toContainText('We still do:')
})
