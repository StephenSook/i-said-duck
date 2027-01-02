import { execFileSync } from 'node:child_process'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { database, quote, set } from '../../scripts/match_db.ts'
import { soloFiles } from '../src/habits/testing.ts'
import { names } from '../src/source/read.ts'
import { enter, finish, fits, lock, openTabs, pick, press, sayIt } from './help.ts'

// Run this file alone. The local switch applies to every room in the database, so its tests also wait for each other.
test.describe.configure({ mode: 'default' })
test.skip(!process.env.LIVE_URL, 'Part of pnpm e2e:live.')
test.use({ reducedMotion: 'reduce' })

/** `past` moves the spot off the named place, towards another one. On a real map the name of a site is metres from the device. */
function upload(from: string, rooms: string, past = 0) {
  const files = soloFiles(false)
  for (const round of files.scenes.slice(2)) round.goal = 'go-around'
  const roof = files.maps.maps.find(m => m.name === 'rooftops')!
  roof.places.find(p => p.name === 'Roof hatch')!.name = 'Sky door'
  mkdirSync(join(from, 'season'), { recursive: true })
  for (const [key, file] of Object.entries(names)) {
    writeFileSync(join(from, file + '.json'), JSON.stringify(files[key as keyof typeof files]))
  }
  const pair = soloFiles(true).scenes.filter(r => r.scene.map === roof.name).slice(0, 2)
  const habit = files.season.habits.find(h => h.id === pair[0]!.habitId)!
  const [door, next] = ['Sky door', 'Chimney'].map(name => roof.places.find(p => p.name === name)!.at) as [{ x: number; y: number }, { x: number; y: number }]
  const spot = habit.spot.map(p => ({ x: p.x + past * (next.x - door.x), y: p.y + past * (next.y - door.y) }))
  const habitId = 'roof-drill'
  const scenes = pair.map((r, i) => ({
    ...r, spot, use: 'room', habitId, approvedBy: 'us', pickedBecause: 'Made-up test pair.',
    similarId: 'drill-' + (1 - i), scene: { ...r.scene, id: 'drill-' + i,
      players: r.scene.players.map(p => p.seat ? { ...p, seat: p.seat % 5 + 1 } : p) },
  }))
  writeFileSync(rooms, JSON.stringify({ madeUp: true, habits: [{ ...habit, spot, id: habitId }], scenes }))
  execFileSync('pnpm', ['data:push', '--from', from, '--rooms', rooms, '--local'], { stdio: 'inherit' })
}

const switchTo = (mode: string) => execFileSync('pnpm', ['data:switch', mode, '--local'], { stdio: 'inherit' })
const words = 'Check the door before we go in.'
const putBack = (original: Record<string, unknown>[], version: string) => database(["DELETE FROM settings WHERE name IN ('DATA_MODE', 'MATCH_VERSION', 'JUDGE_LINK');",
  ...original.map(row => set(String(row.name), String(row.value))),
  'DELETE FROM match_files WHERE version = ' + quote(version) + ';'].join('\n'), '--local')

const currentSettings = () => database("SELECT name, value FROM settings WHERE name IN ('DATA_MODE', 'MATCH_VERSION', 'JUDGE_LINK')", '--local')

test('a coach switches rounds until the first seat joins, then plays the match round', async ({ browser, context, page }, info) => {
  test.skip(info.project.name !== 'laptop', 'Sets all four sizes here.')
  test.setTimeout(120_000)
  const version = 'test-' + randomUUID()
  const original = currentSettings()
  try {
    upload(info.outputPath(version), info.outputPath('rooms.json'))
    // Only the local copy of this made-up season stands in for matches. Give its map a distinct name.
    database(`UPDATE match_files SET body = replace(replace(body, 'rooftops', 'loft'), '"madeUp":true', '"madeUp":false') WHERE version = ${quote(version)};`, '--local')
    switchTo('everyone')
    const made = page.getByRole('button', { name: 'Use made-up rounds' })
    const real = page.getByRole('button', { name: 'Use real rounds' })
    const choices = page.getByRole('radio')
    const checkSize = async () => {
      for (const width of [320, 390, 768, 1366]) {
        await page.setViewportSize({ width, height: 844 })
        await fits(page)
      }
    }
    await page.goto('/coach')
    await expect(page.locator('fieldset')).toContainText('Loft')
    await expect(page.locator('fieldset .source-tag')).toHaveText('Counted in matches')
    await expect(choices).toHaveCount(1)
    await expect(made).toBeVisible()
    await checkSize()
    const first = page.url()
    const seat = page.locator('.doors a').first()
    const code = await seat.getAttribute('href')
    await page.route(/\/api\/rooms\?made-up$/, route => route.fulfill({ status: 429 }), { times: 1 })
    await enter(made)
    await expect(page.getByRole('alert')).toContainText('This room is still open.')
    await expect(page).toHaveURL(first)
    await expect(seat).toHaveAttribute('href', code!)
    await page.reload()
    await enter(made)
    await expect(real).toBeVisible()
    await expect(choices).toHaveCount(4)
    await expect(page).toHaveURL(/\/coach\?room=[\w-]{22}$/)
    expect(page.url()).not.toBe(first)
    await checkSize()
    await page.reload()
    await enter(real)
    await expect(made).toBeVisible()
    await expect(choices).toHaveCount(1)
    await expect(page.locator('fieldset')).toContainText('Loft')
    const links = await page.locator('.doors a').evaluateAll(all => all.map(a => (a as HTMLAnchorElement).href))
    expect(links).toHaveLength(6)
    expect(links[0]).not.toBe(code)
    const players: Page[] = []
    for (const link of links.slice(0, 5)) {
      const phone = await context.newPage()
      await phone.goto(link)
      players.push(phone)
      await expect(page.locator('.door-taken')).toHaveCount(players.length)
      await expect(made.or(real)).toHaveCount(0)
    }
    // The line of one phone breaks while its map loads. The phone asks again by itself.
    let cut = 0
    await players[0]!.route('**/solo/room-*/maps.json', route => { cut++; return route.abort() }, { times: 1 })
    await sayIt(page, words)
    for (const phone of players) {
      await pick(phone, 'Sky door')
      await enter(lock(phone))
    }
    expect(cut).toBe(1)
    await press(page, 'Show all five')
    await expect(page.locator('.reveal-map [data-arrow]')).toHaveCount(5)
    await press(page, /Write the last line|Finish with these words/)
    await finish(page)
    await expect(page.locator('.result-card')).toContainText('Sky door')

    const robot = await browser.newPage()
    try {
      await robot.goto('/coach?made-up')
      await expect(robot.getByRole('radio')).toHaveCount(4)
      await expect(robot).toHaveURL(/\/coach\?room=[\w-]{22}$/)
      await expect(robot.getByRole('button', { name: /Use (real|made-up) rounds/ })).toHaveCount(0)
      await robot.goto('/coach?made-up')
      await expect(robot.getByRole('button', { name: 'Go back to your room' })).toBeVisible()
    } finally {
      await robot.close()
    }
  } finally {
    putBack(original, version)
  }
})

test('a second season plays, saves and closes on all seven screens', async ({ context, page }, info) => {
  test.skip(info.project.name !== 'laptop', 'Sets all four sizes here.')
  test.setTimeout(120_000)
  const version = 'test-' + randomUUID()
  const original = currentSettings()
  try {
    upload(info.outputPath(version), info.outputPath('rooms.json'))
    switchTo('everyone')
    const { coach, players, big, faults, all } = await openTabs(context)
    await expect(coach).toHaveURL(/\/coach\?room=[\w-]{22}$/)
    await expect(coach.locator('fieldset')).toContainText('Rooftops')
    await expect(coach.locator('fieldset .source-tag')).toHaveText('Counted in made-up rounds')
    for (const phone of players) await expect(phone.locator('main .source-tag')).toHaveCount(0)
    await press(coach, 'Write the sentence')
    await expect(coach.locator('svg.map')).toHaveAttribute('aria-label', /Sky door/)
    await coach.getByLabel('One sentence for tomorrow').fill(words)
    await enter(coach.getByRole('button', { name: /Lock the words/ }))
    await expect(big!.locator('svg.map')).toHaveAttribute('aria-label', /Sky door/)
    for (const [i, phone] of players.entries()) {
      await phone.setViewportSize({ width: [320, 390, 768, 1366, 390][i]!, height: 844 })
      await expect(phone.locator('main .source-tag').first()).toHaveText('Counted in made-up rounds')
      await expect(phone.locator('svg.drawing')).toHaveAttribute('aria-label', /Rooftops.*Sky door/)
      await pick(phone, 'Sky door')
      await fits(phone)
      await enter(lock(phone))
    }
    await press(coach, 'Show all five')
    for (const phone of players) await press(phone, 'Show it on this phone')
    for (const tab of all) {
      await expect(tab.locator('.reveal-map [data-arrow]')).toHaveCount(5)
      await expect(tab.getByLabel('Paths')).toContainText('Sky door')
    }
    await press(big!, 'Table view')
    await expect(big!.getByRole('button', { name: 'Follow 1' })).toBeVisible()
    await expect(big!.getByLabel('Paths').last()).toContainText('Sky door')
    await press(coach, /Write the last line|Finish with these words/)
    await finish(coach)
    await expect(coach.locator('.result-card')).toContainText('Sky door')
    await press(coach, 'Save for someone new')
    const saved = coach.getByRole('region', { name: 'Save for someone new' }).getByRole('link')
    await expect(saved).toBeVisible()
    await page.goto((await saved.getAttribute('href'))!)
    await press(page, 'Seat 3')
    await pick(page, 'Sky door')
    await enter(lock(page))
    const answers = page.getByRole('region', { name: 'Saved answers', exact: true })
    await expect(answers.locator('[data-arrow]')).toHaveCount(5)
    await expect(page.getByText(/Seat 3 ends at Sky door/).first()).toBeVisible()
    await page.reload()
    await expect(answers.getByLabel('Paths')).toContainText('Sky door')
    await expect(page.locator('main .source-tag').first()).toHaveText('Counted in made-up rounds')
    await press(coach, 'Delete this session')
    const removed = coach.waitForResponse(r => r.request().method() === 'DELETE' && r.url().includes('/api/sessions/'))
    await press(coach, 'Yes, delete it')
    expect((await removed).status()).toBe(204)
    expect(faults).toEqual([])

    const second = await openTabs(context)
    await sayIt(second.coach, words)
    await expect(second.big!.locator('svg.map')).toHaveAttribute('aria-label', /Sky door/)
    for (const phone of second.players) await expect(phone.locator('svg.drawing')).toBeVisible()
    await press(second.players[0]!, 'Stay here')
    switchTo('made-up')
    await lock(second.players[0]!).click()
    for (const tab of second.all) {
      await expect(tab.getByText('This room has closed.')).toBeVisible()
      await expect(tab.locator('svg.map, [data-arrow], main .source-tag')).toHaveCount(0)
      await expect(tab.locator('main')).not.toContainText(words)
    }
    expect(second.faults).toEqual([])
  } finally {
    putBack(original, version)
  }
})

test('the judge link opens match rounds on one laptop, and the phones it lets in get only their floor', async ({ browser }, info) => {
  test.skip(info.project.name !== 'laptop', 'Sets its own sizes.')
  test.setTimeout(120_000)
  const version = 'test-' + randomUUID()
  const code = randomBytes(16).toString('base64url')
  const original = database("SELECT name, value FROM settings WHERE name IN ('DATA_MODE', 'MATCH_VERSION', 'JUDGE_LINK')", '--local')
  const faults: string[] = []
  /** A browser of its own, with a list of everything it asked for under /solo/ and what it was told. */
  const visitor = async (width: number) => {
    const context = await browser.newContext({ viewport: { width, height: 844 }, reducedMotion: 'reduce' })
    const page = await context.newPage()
    const asked: string[] = []
    page.on('response', r => { const { pathname, search } = new URL(r.url()); if (pathname.startsWith('/solo/')) asked.push(`${r.status()} ${pathname}${search}`) })
    page.on('pageerror', e => faults.push(e.message))
    return { page, asked, context }
  }
  const team = (page: Page) => page.locator('fieldset .source-tag')
  try {
    upload(info.outputPath(version), info.outputPath('rooms.json'), 0.45)
    // The upload takes no real files into this database. So these made-up ones only say that they are real.
    database(`UPDATE match_files SET body = replace(body, '"madeUp":true', '"madeUp":false') WHERE version = ${quote(version)};`, '--local')
    database(set('JUDGE_LINK', createHash('sha256').update(code).digest('hex')), '--local')
    switchTo('judges')

    // Somebody who found the site alone.
    const stranger = await visitor(1366)
    await stranger.page.goto('/coach')
    await expect(team(stranger.page).first()).toHaveText('Counted in made-up rounds')
    await stranger.page.goto('/judges#' + 'x'.repeat(22))
    await expect(stranger.page).toHaveURL('/judges')
    await expect(stranger.page.getByRole('alert')).toContainText('That private link does not work any more.')
    expect(stranger.asked.filter(line => !line.startsWith('200 /solo/now') && line !== '403 /solo/judge')).toEqual([])

    // A judge.
    const judge = await visitor(1366)
    await judge.page.goto('/coach')
    await expect(team(judge.page).first()).toHaveText('Counted in made-up rounds')
    const openRoom = judge.page.url()
    const waiting = await judge.context.newPage()
    await waiting.goto('/coach')
    const offer = waiting.getByRole('button', { name: 'Go back to your room' })
    await expect(offer).toBeVisible()
    const addresses: string[] = []
    judge.page.on('request', r => addresses.push(r.url().split('#')[0]!, r.headers().referer ?? ''))
    await judge.page.goto('/judges#' + code)
    await expect(judge.page).toHaveURL('/')
    await expect(judge.page.locator('main .source-tag').first()).toHaveText('Counted in matches')
    expect(await judge.page.evaluate(() => document.cookie)).toBe('')
    // No address that a server saw has the code in it.
    expect(addresses.length).toBeGreaterThan(5)
    expect(addresses.join()).not.toContain(code)
    await expect(offer).toHaveCount(0)
    await waiting.close()
    await judge.page.goto(openRoom)
    await expect(judge.page.getByText('Open the room in the browser that made it.')).toBeVisible()
    await judge.page.goto('/judges')
    await expect(judge.page.getByText('These rounds come from real matches.')).toBeVisible()
    await expect(judge.page.getByRole('link', { name: 'Go back to made-up rounds' })).toBeVisible()
    // The first thing to open is what the counts say to our own team.
    const finding = judge.page.getByRole('region', { name: /^For .+ about / })
    await expect(finding).toContainText(/An old note on .+ would be out of date\..* \d+ of \d+ rounds, then in \d+ of \d+\./)
    await expect(finding.getByRole('link', { name: 'Show it on the map' })).toHaveAttribute('href', /^\/habits\?habit=.+&later=1$/)
    // The map opens on it too. A filter then narrows that habit, and does not jump to another team.
    await judge.page.goto('/habits')
    await expect(judge.page.locator('[data-later]')).toBeVisible()
    const opponent = judge.page.getByRole('combobox', { name: 'Opponent' })
    const named = await opponent.inputValue()
    await judge.page.getByRole('button', { name: 'More filters' }).click()
    await judge.page.getByRole('combobox', { name: 'Patch (game version)' }).selectOption({ index: 1 })
    await expect(judge.page).toHaveURL(/patch=/)
    await expect(opponent).toHaveValue(named)
    await expect(judge.page.locator('[data-later]')).toBeVisible()
    await judge.page.goto('/coach')
    // No tag here: this map has the name of one that the site ships with, so the page does not guess.
    await expect(judge.page.locator('fieldset')).toContainText('Rooftops')
    await expect(team(judge.page)).toHaveCount(0)
    const storage = await judge.page.evaluate(([code, fingerprint]) => {
      const entries = [...Object.entries(localStorage), ...Object.entries(sessionStorage)]
      const leaks = /"(team|count|dates?|from|to|x|y|spot|boxes|early|position|habits)"\s*:|\d{4}-\d\d-\d\d|roof-drill/i
      return {
        ticket: entries.some(([key]) => key === 'duck-live-coach'),
        leaks: entries.filter(entry => {
          const text = entry.join(' ')
          return leaks.test(text) || text.includes(code) || text.includes(fingerprint)
        }).length,
      }
    }, [code, createHash('sha256').update(code).digest('hex')] as const)
    expect(storage).toEqual({ ticket: true, leaks: 0 })
    const links = await judge.page.locator('.doors a').evaluateAll(all => all.map(a => (a as HTMLAnchorElement).href))
    expect(links.join()).not.toContain(code)

    // Five phones and a big screen that never had the link.
    const phones = await Promise.all([320, 390, 390, 390, 768].map(visitor))
    const big = await visitor(1366)
    for (const [i, { page }] of phones.entries()) {
      await page.goto(links[i]!)
      await expect(page.getByRole('heading', { name: `You are seat ${i + 1}` })).toBeVisible()
    }
    await big.page.goto(links[5]!)
    await sayIt(judge.page, words)
    for (const { page } of [...phones, big]) await expect(page.locator('svg.map, svg.drawing').first()).toHaveAttribute('aria-label', /Sky door/)
    for (const { page } of phones) {
      await expect(page.locator('main .source-tag').first()).toHaveText('Counted in matches')
      // The device is metres away from the name. Somebody who cannot draw can still take a drone to it.
      const seat3 = page === phones[2]!.page
      await pick(page, seat3 ? 'Where they set up' : 'Sky door')
      await expect(page.locator('svg.drawing [data-arrow]')).toHaveCount(1)
      if (seat3) await page.getByLabel(/Use an ability/).selectOption('Drone')
      await fits(page)
      await enter(lock(page))
    }
    // A phone that loses its page gets the floor again.
    await phones[0]!.page.reload()
    await expect(phones[0]!.page.locator('main .source-tag').first()).toHaveText('Counted in matches')
    await expect(phones[0]!.page.locator('footer')).toContainText('Match data: GRID')
    await press(judge.page, 'Show all five')
    await press(phones[1]!.page, 'Show it on this phone')
    for (const { page } of [judge, phones[1]!, big]) await expect(page.locator('.reveal-map [data-arrow]')).toHaveCount(5)
    await expect(judge.page.locator('main')).toContainText('Seat 3 has the job.')
    await expect(judge.page.locator('main')).toContainText('First attacker about')
    const revealed = await phones[1]!.page.locator('main h1').textContent()
    await press(judge.page, /Write the last line|Finish with these words/)
    await finish(judge.page)
    // The last view of a room names no round. A phone and a big screen that load again still show how it ended.
    for (const { page } of [phones[1]!, big]) {
      // The last view may still be on its way. Until it lands, the heading is about the arrows.
      await expect(page.locator('main h1')).not.toHaveText(revealed!)
      const end = await page.locator('main h1').textContent()
      await page.reload()
      await expect(page.locator('main h1')).toHaveText(end!)
      await expect(page.getByText('Change seasons')).toHaveCount(0)
    }
    await press(judge.page, 'Save for someone new')
    const saved = judge.page.getByRole('region', { name: 'Save for someone new' }).getByRole('link')
    const guest = await visitor(390)
    await guest.page.goto((await saved.getAttribute('href'))!)
    await press(guest.page, 'Seat 3')
    await pick(guest.page, 'Sky door')
    await enter(lock(guest.page))
    await expect(guest.page.getByText(/Seat 3 ends at Sky door/).first()).toBeVisible()
    for (const { asked } of [...phones, big, guest]) {
      const files = asked.filter(line => !line.includes('/solo/now'))
      expect(files.length).toBeGreaterThan(0)
      for (const line of files) expect(line).toMatch(/^200 \/solo\/(room|saved)-[\w-]{22}\/(world|maps)\.json$/)
    }

    // The page where you try to peek knows its round by heart, so it gets a made-up room, also from a judge.
    await judge.page.goto('/peek')
    await press(judge.page, 'Open a practice room')
    await expect(judge.page.getByText('5 of 5 locked')).toBeVisible()
    await expect(judge.page.getByRole('alert')).toHaveCount(0)

    // The way back, and a link that was taken away.
    await judge.page.goto('/coach')
    await expect(judge.page.locator('.doors a')).toHaveCount(6)
    const privateRoom = judge.page.url()
    await judge.page.goto('/judges')
    await judge.page.getByRole('link', { name: 'Go back to made-up rounds' }).click()
    await expect(judge.page).toHaveURL('/')
    await expect(judge.page.locator('main .source-tag').first()).toHaveText('Counted in made-up rounds')
    await judge.page.goto(privateRoom)
    await expect(judge.page.getByText('Open the room in the browser that made it.')).toBeVisible()
    await judge.page.goto('/coach')
    await expect(team(judge.page).first()).toHaveText('Counted in made-up rounds')
    await judge.page.goto('/judges#' + code)
    await expect(judge.page.locator('main .source-tag').first()).toHaveText('Counted in matches')
    database(set('JUDGE_LINK', createHash('sha256').update('another').digest('hex')), '--local')
    // Nobody loads the page again. Somebody comes back to it, and it finds out by itself. It asks three times in about 20 seconds first.
    await judge.page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
    await expect(judge.page.locator('main .source-tag').first()).toHaveText('Counted in made-up rounds', { timeout: 30_000 })
    expect(faults).toEqual([])
  } finally {
    putBack(original, version)
    for (const context of browser.contexts()) await context.close()
  }
})
