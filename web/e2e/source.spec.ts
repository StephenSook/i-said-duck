import { expect, test, type Page } from '@playwright/test'
import { readFileSync, readdirSync } from 'node:fs'
import { sample as practice } from '../src/content.ts'
import { newRoom, roundOf } from '../src/local/setup.ts'
import { enter, fits, sayIt } from './help.ts'
import { soloFromStart } from './walk.ts'
import type { Documents } from '../src/source/fields.ts'

test.use({ trace: 'off' })

const entry = readdirSync(new URL('../dist/assets/', import.meta.url)).find(name => /^season-start-.*\.js$/.test(name))
const paths = ['world', 'places', 'scenes', 'habits', 'season/habits', 'maps', 'answers', 'weapons', 'tried']
const credit = 'Match data: GRID'
const draw = 'Draw what you would do'
const sample = 'Use the made-up season'

function documents(madeUp = false, team = 'Team Test A'): Documents {
  const files = paths.map(path => {
    const bytes = readFileSync(new URL('../../content/made-up/' + path + '.json', import.meta.url), 'utf8')
    const body = madeUp ? bytes : bytes.replaceAll('The Geese', team).replaceAll('The Swans', 'Team Test B')
      .replaceAll('Made-up Cup', 'Test Cup').replace(/"madeUp":\s*true/g, '"madeUp":false')
    if (path === 'places') return [path, { madeUp, places: JSON.parse(body) }]
    return [path === 'season/habits' ? 'season' : path, JSON.parse(body)]
  })
  const result: Documents = Object.fromEntries(files)
  delete result.season.ownTeam
  return result
}

async function serve(page: Page) {
  const state = {
    address: '/solo/v1/' as string | null, files: documents(), requests: [] as string[],
    fault: '', wait: Promise.resolve(),
  }
  expect(entry).toBeTruthy()
  await page.route(url => !url.pathname.startsWith('/assets/') && !url.pathname.startsWith('/fonts/'), async route => {
    const request = route.request()
    const path = new URL(request.url()).pathname
    if (path === '/solo/now') return route.fulfill({ json: { address: state.address } })
    if (!path.startsWith('/solo/')) return route.continue()
    state.requests.push(path)
    expect(request.method()).toBe('GET')
    expect(request.headers().accept).toBe('application/json')
    expect(request.headers().cookie).toBeUndefined()
    expect(request.headers().referer).toBeUndefined()
    const [, , version, ...parts] = path.split('/')
    const name = parts.join('/').replace('.json', '').replace('season/habits', 'season') as keyof Documents
    const { files, fault } = state
    await state.wait
    const broken = name === 'answers' ? fault : ''
    if (broken === 'network') return route.abort()
    const body = JSON.stringify(files[name])
    return route.fulfill({
      contentType: broken === 'type' ? 'text/html' : 'application/json; charset=utf-8',
      headers: { 'X-Season-Version': broken === 'version' ? 'old' : version!, 'Cache-Control': 'no-store' },
      status: broken === 'missing' ? 404 : 200,
      body: broken === 'json' ? '{' : broken === 'large' ? body + ' '.repeat(2 ** 21) : body,
    })
  })
  return state
}

test.describe('solo to the last card', () => {
  test.use({ reducedMotion: 'reduce' })
  const steps = '**/assets/Steps-*.js'
  const hash = '#round=pond-1&step=draw&words=Go.'
  const words = 'Wait at the gate.'

  test('the uploaded goal sets the sentence and the checked answer', async ({ page }, info) => {
    const source = await serve(page)
    source.files = documents(true)
    source.files.scenes[0]!.goal = 'ignore'
    if (info.project.name === 'small-phone') await page.setViewportSize({ width: 320, height: 640 })
    await page.goto('/')
    await expect(page.locator('.sentence')).toContainText('Leave the alarm box alone.')
    await enter(page.getByRole('button', { name: 'Use my words' }))
    await expect(page.getByLabel('Nobody spends anything on it')).toBeChecked()
    await expect(page.getByLabel('One person clears it with an ability')).not.toBeChecked()
    await fits(page)
    if (info.project.name === 'laptop') {
      await page.setViewportSize({ width: 768, height: 1024 })
      await fits(page)
    }
  })

  async function writeDuringLoad(page: Page) {
    const source = await serve(page)
    source.files = documents(true)
    let resume!: () => void
    source.wait = new Promise(resolve => { resume = resolve })
    await page.goto('/' + hash)
    await enter(page.getByRole('button', { name: 'Use my words' }))
    await page.getByLabel('Your sentence').fill(words)
    resume()
    await enter(page.getByRole('button', { name: 'See the round' }))
  }

  test('a page whose first script never comes says so and can be opened again', async ({ page }) => {
    const file = '**/assets/Solo-*.js'
    await page.route(file, route => route.abort())
    await page.goto('/')
    const slow = page.getByText('This page is slow to load.')
    await expect(slow).toBeHidden()
    await expect(slow).toBeVisible({ timeout: 12_000 })
    await fits(page)
    await page.unroute(file)
    await enter(page.getByRole('link', { name: 'Try again' }))
    await expect(page.getByRole('button', { name: draw })).toBeVisible()
    await expect(slow).toBeHidden()
  })

  test('a season draft wins over a link and keeps keyboard focus on a failed retry', async ({ page }, info) => {
    if (info.project.name === 'small-phone') await page.setViewportSize({ width: 320, height: 640 })
    await page.route(steps, route => route.abort())
    await writeDuringLoad(page)
    const sentence = page.getByLabel('Your sentence')
    await expect(page).toHaveURL(/\/$/)
    await expect(sentence).toHaveValue(words)
    await enter(page.getByRole('button', { name: draw }))
    const retry = page.getByRole('button', { name: 'Try again' })
    await expect(retry).toBeVisible()
    let release!: () => void
    const held = new Promise<void>(resolve => { release = resolve })
    await page.route(steps, async route => { await held; await route.abort() })
    await enter(retry)
    const pending = page.locator('.fault button')
    await expect(pending).toHaveText('One moment')
    await expect(pending).toHaveAttribute('aria-disabled', 'true')
    await expect(pending).toBeFocused()
    await fits(page)
    release()
    await expect(retry).toBeFocused()
    await expect(sentence).toHaveValue(words)
  })

  for (const typed of [false, true]) test(`reload opens the form while Steps is pending, typed = ${typed}`, async ({ page }, info) => {
    if (info.project.name === 'laptop') await page.setViewportSize({ width: 768, height: 1024 })
    await page.goto('/')
    await page.waitForFunction(() => history.state?.usr?.step)
    if (typed) {
      await enter(page.getByRole('button', { name: 'Use my words' }))
      await page.getByLabel('Your sentence').fill(words)
    }
    const request = page.waitForRequest(steps)
    await page.route(steps, () => {})
    await page.reload({ waitUntil: 'domcontentloaded' })
    await request
    await expect(page.getByRole('button', { name: draw })).toBeEnabled()
    if (typed) await expect(page.getByLabel('Your sentence')).toHaveValue(words)
    else await expect(page.getByRole('button', { name: 'Use my words' })).toBeVisible()
    await fits(page)
  })

  test('a drawing link opened in this tab keeps the save warning after retry', async ({ page }) => {
    await page.addInitScript(() => { Storage.prototype.setItem = () => { throw Error('Off') } })
    await page.route(steps, route => route.abort())
    await page.goto('/')
    await expect(page.getByRole('button', { name: draw })).toBeVisible()
    await page.evaluate(hash => { location.hash = hash }, hash)
    const retry = page.getByRole('button', { name: 'Try again' })
    await expect(retry).toBeVisible()
    await page.unroute(steps)
    await enter(retry)
    await expect(page.getByRole('heading', { name: 'Seat 1 of 5' })).toBeVisible()
    await expect(page.getByText('Not saved. If this page closes, your arrows are gone.')).toBeVisible()
  })

  test('Try again keeps the sentence at the start and all five answers after reload', async ({ page }, info) => {
    if (info.project.name === 'small-phone') await page.setViewportSize({ width: 320, height: 640 })
    const errors: string[] = []
    page.on('pageerror', e => errors.push(e.message))
    const file = '**/assets/Steps-*.js'
    const failure = () => page.waitForEvent('requestfailed', r => /\/assets\/Steps-.*\.js/.test(r.url()))
    const failed = failure()
    await page.route(file, route => route.abort())
    await page.goto('/')
    await enter(page.getByRole('button', { name: 'Use my words' }))
    const words = 'Wait by the door.'
    await page.getByLabel('Your sentence').fill(words)
    await enter(page.getByRole('button', { name: draw }))
    await expect(page.getByRole('alert')).toContainText('The next page did not load.')
    expect((await failed).failure()).toBeTruthy()
    await expect(page.getByLabel('Your sentence')).toHaveValue(words)
    const retry = page.getByRole('button', { name: 'Try again', exact: true })
    await expect(retry).toBeVisible()
    await fits(page)
    await page.unroute(file)
    await soloFromStart(page, async control => {
      const label = await control.textContent()
      if (label === draw) {
        await enter(retry)
        const seat = page.getByRole('group', { name: 'Seat 1 of 5' })
        await expect(seat).toContainText(words)
        await expect(seat).toBeFocused()
        return
      }
      if (label === 'Change the words') {
        const answers = page.locator('[data-arrow][data-hold]')
        await expect(answers).toHaveCount(5)
        const missing = failure()
        await page.route(file, route => route.abort())
        await page.reload()
        await expect(page.getByRole('alert')).toContainText('Check your connection.')
        expect((await missing).failure()).toBeTruthy()
        if (info.project.name === 'laptop') await page.setViewportSize({ width: 768, height: 1024 })
        await fits(page)
        await page.unroute(file)
        await enter(retry)
        await expect(answers).toHaveCount(5)
        await expect(page.locator('main')).toContainText(words)
      }
      if (label === 'Try it on a similar round') await page.getByLabel('New sentence').fill('Wait by the door until I call.')
      await expect(control).toBeEnabled()
      await enter(control, await control.evaluate(el => el.matches('input[type=checkbox]')) ? 'Space' : 'Enter')
    })
    await fits(page)
    expect(errors).toEqual([])
  })

  const cases = {
    fonts: 'fonts fail', rooms: 'room server is down', storage: 'browser storage is blocked',
    network: 'season file fails', timeout: 'season file never answers',
    half: 'only half the season file arrives', html: 'season file returns HTML with status 200',
  }
  for (const [fault, title] of Object.entries(cases)) {
    test(title, async ({ page }, info) => {
      if (info.project.name === 'small-phone') await page.setViewportSize({ width: 320, height: 640 })
      const errors: string[] = []
      page.on('pageerror', e => errors.push(e.message))
      const source = await serve(page)
      source.files = documents(true)
      let blocked = 0
      if (fault === 'fonts') {
        await page.route('**/fonts/**', route => { blocked++; return route.abort() })
      } else if (fault === 'storage') {
        await page.addInitScript(() => {
          for (const key of ['localStorage', 'sessionStorage']) {
            Object.defineProperty(window, key, { get() { throw new DOMException('Off', 'SecurityError') } })
          }
        })
      } else if (fault === 'rooms') {
        await page.route('**/api/**', route => { blocked++; return route.abort() })
        await page.routeWebSocket('**/api/**', socket => socket.close())
      } else {
        await page.route('**/solo/v1/season/habits.json', route => {
          blocked++
          if (fault === 'network') return route.abort()
          if (fault === 'timeout') return
          const body = JSON.stringify(source.files.season)
          return route.fulfill({
            status: 200, headers: { 'X-Season-Version': 'v1' },
            contentType: fault === 'half' ? 'application/json' : 'text/html',
            body: fault === 'half' ? body.slice(0, body.length / 2) : '<html><body>Unavailable</body></html>',
          })
        })
      }
      await page.goto('/')
      // The solo walk normally makes no room request. Probe the block itself.
      if (fault === 'rooms') expect(await page.evaluate(() => fetch('/api/health').then(() => true, () => false))).toBe(false)
      if (fault === 'storage') {
        for (const key of ['localStorage', 'sessionStorage'] as const)
          await expect(page.evaluate(k => window[k].length, key)).rejects.toThrow('Off')
      }
      if (['fonts', 'storage', 'rooms'].includes(fault)) {
        await expect(page.getByRole('button', { name: draw })).toBeVisible()
        expect(source.requests.sort()).toEqual(paths.map(p => '/solo/v1/' + p + '.json').sort())
        expect(await page.evaluate(() => window.duckSeason?.season.content.madeUp)).toBe(true)
      } else {
        await expect(page.getByRole('alert')).toContainText(fault === 'timeout' ? 'took too long' : 'could not load', { timeout: 11_000 })
        await enter(page.getByRole('button', { name: sample }))
        await expect(page.locator('footer')).toContainText('made-up')
        expect(await page.evaluate(() => window.duckSeason)).toBeUndefined()
      }
      await soloFromStart(page, async control => {
        await expect(control).toBeEnabled()
        await enter(control, await control.evaluate(el => el.matches('input[type=checkbox]')) ? 'Space' : 'Enter')
      })
      if (fault !== 'storage') expect(blocked).toBeGreaterThan(0)
      await fits(page)
      if (info.project.name === 'laptop') {
        await page.setViewportSize({ width: 768, height: 1024 })
        await fits(page)
      }
      expect(errors).toEqual([])
    })
  }
})

test('default and empty settings ask one question and do not request a season', async ({ page }) => {
  const requests: string[] = []
  page.on('request', r => { if (r.resourceType() === 'fetch' || r.url().includes('season-start')) requests.push(r.url()) })
  await page.goto('/')
  await expect(page.getByRole('button', { name: draw })).toBeInViewport()
  await expect(page.locator('footer')).toContainText('made-up')
  expect(requests.map(url => new URL(url).pathname)).toEqual(['/solo/now'])
  const source = await serve(page)
  source.address = '  '
  await page.reload()
  await expect(page.locator('.note')).toContainText('The Geese')
  expect(source.requests).toEqual([])
  await expect(page.locator('footer')).not.toContainText(credit)
})

test('the built page knows the address of its loader when the server names a season', async ({ page }) => {
  await serve(page)
  const scripts: string[] = []
  page.on('request', r => { if (r.resourceType() === 'script') scripts.push(new URL(r.url()).pathname) })
  await page.goto('/')
  await expect(page.getByRole('button', { name: draw })).toBeVisible()
  // Once the start script handed the address over too late, and the page asked for /undefined and opened the made-up season.
  expect(scripts).not.toContain('/undefined')
  expect(scripts.filter(path => path.startsWith('/assets/season-start-'))).toHaveLength(1)
})

test('the files decide the label even with a configured address', async ({ page }) => {
  const source = await serve(page)
  source.files = documents(true)
  await page.goto('/habits')
  await expect(page.locator('[data-seen]')).toBeVisible()
  await expect(page.locator('main')).toContainText('Made-up season')
  await expect(page.locator('footer')).not.toContainText(credit)
  expect(source.requests.sort()).toEqual(paths.map(p => '/solo/v1/' + p + '.json').sort())
})

test('a served season names our team and opens its own attacking round', async ({ page }) => {
  const source = await serve(page)
  source.files = documents(true)
  source.files.season.ownTeam = 'The Swans'
  await page.goto('/habits?view=us&habit=geese-pondside-alarm')
  const pick = page.getByRole('combobox', { name: 'Our team' })
  await expect(pick).toHaveValue('The Swans')
  const own = page.locator('.hb-own')
  await expect(own).toContainText('24 of 50 rounds')
  await expect(own).toContainText('We rarely do now: 1 of 20 rounds, May 10 to Jun 10, 2030.')
  await own.getByRole('link', { name: 'Play an old round as the attackers' }).press('Enter')
  await expect(page.locator('.note')).toContainText('The Swans')
  await page.goBack()
  await pick.selectOption('Teapots')
  await expect(own).toContainText('No practice round')
  await expect(own.getByRole('link')).toHaveCount(0)
})

test('a coach tries the room server before falling back to this season', async ({ page }) => {
  await serve(page)
  const asked: string[] = []
  page.on('request', r => { if (r.url().includes('/api/rooms')) asked.push(r.url()) })
  await page.goto('/coach')
  await expect(page.locator('.doors a').first()).toBeVisible()
  expect(asked.some(url => url.endsWith('/api/rooms'))).toBe(true)
})

test('live and saved seats keep their made-up walks beside a served season', async ({ page }) => {
  const source = await serve(page)
  source.files = JSON.parse(JSON.stringify(source.files).replaceAll('Back yard', 'Season yard'))
  const id = 'r'.repeat(22)
  const round = structuredClone({ ...roundOf(newRoom(practice)), wording: 'Check the gate.', sealHash: 'a'.repeat(64) })
  await page.routeWebSocket('**/api/rooms/*/socket', socket => {
    socket.onMessage(data => {
      if (data === 'ping') return socket.send('pong')
      if (!String(data).includes('seatCode')) return
      socket.send(JSON.stringify({ type: 'welcome', role: 1, token: 'k'.repeat(22) }))
      socket.send(JSON.stringify({ type: 'view', view: { phase: 'drawing', mine: null, myReason: null, round } }))
    })
  })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.route('**/api/sessions/' + id, route => route.fulfill({ json: { id, round } }))
  for (const path of ['/play#' + id + '.' + 's'.repeat(22), '/saved#' + id]) {
    await page.goto(path)
    if (path.startsWith('/saved')) await enter(page.getByRole('button', { name: 'Seat 1' }))
    await expect(page.locator('.source-tag').first()).toHaveText('Counted in made-up rounds')
    const places = page.getByLabel(/No drawing/)
    await expect(places).toContainText('Back yard')
    await expect(places).not.toContainText('Season yard')
    await places.press('b')
    for (const width of [320, 390, 768, 1366]) {
      await page.setViewportSize({ width, height: 800 })
      await fits(page)
    }
  }
  round.scene.map = 'Unknown'
  await page.reload()
  await expect(page.locator('main')).toContainText('cannot draw this round')
  await page.goto('/habits')
  await expect(page.locator('main')).toContainText('Team Test A')
})

test('the season result replaces only its own example and names the counter', async ({ page }) => {
  const source = await serve(page)
  source.files.season.tests = { madeUp: false, habits: {
    total: 8, held: 3, from: '2030-02-01', to: '2030-02-03', countedBy: 'Second count',
  } }
  await page.goto('/how')
  const table = page.getByRole('region', { name: 'What we tested' })
  await expect(table).toContainText('3 of 8 habits. Counted by Second count.')
  await expect(table).toContainText('Feb 1, 2030 to Feb 3, 2030')
  await expect(table).not.toContainText('made-up habits')
  await expect(table).toContainText('made-up drawings')
})

test('the missed goal keeps its test when the season brings its own arrow result', async ({ page }) => {
  const source = await serve(page)
  source.files.season.tests = { madeUp: false, arrows: {
    total: 8, agreed: 7, target: 8, from: '2030-02-01', to: '2030-02-03', countedBy: 'Second count',
  } }
  await page.goto('/how#marked-reader')
  await expect(page.locator('#marked-reader')).toContainText('We aimed for')
  await expect(page.getByRole('region', { name: 'What we tested' })).toContainText('Second count')
})

test('a shared round with a sample id stays in the served season', async ({ page }) => {
  const source = await serve(page)
  source.files = JSON.parse(JSON.stringify(documents(true)).replaceAll('pond-3', 'court-1'))
  await page.goto('/#round=court-1&step=draw&words=Watch+the+gate.')
  await expect(page.getByRole('heading', { name: 'Seat 1 of 5' })).toBeVisible()
  await expect(page.locator('main')).toContainText('The Swans')
})

test('without a team neither a habit nor an opponent chooses for us', async ({ page }) => {
  const source = await serve(page)
  source.files = documents(true)
  await page.goto('/habits?view=us&team=The+Geese&habit=geese-pondside-alarm')
  await expect(page.getByRole('status')).toContainText('Choose')
  const pick = page.getByRole('combobox', { name: 'Our team' })
  await expect(pick).toHaveValue('')
  await pick.selectOption('Mugs')
  await page.reload()
  await expect(pick).toHaveValue('Mugs')
  await expect(page.locator('.hb-own')).toContainText('25 of 44 rounds')
  await page.goto('/habits?view=us&own=Missing')
  await expect(pick).toHaveValue('')
  await expect(page.locator('.hb-own [data-ring]')).toHaveCount(0)
})

test('counted pages agree on names, visible labels, accessible labels and a single credit', async ({ page }) => {
  await serve(page)
  test.setTimeout(90_000)
  for (const path of ['/', '/habits', '/habits?view=us', '/how', '/privacy', '/table', '/coach', '/together', '/play', '/screen', '/saved', '/absent']) {
    await page.goto(path)
    await expect(page.getByText(credit, { exact: true })).toHaveCount(1)
    await expect(page.locator('footer')).toContainText(credit)
    await expect(page.locator('.foot a[href="/privacy"]')).toBeVisible()
    if (path === '/habits') {
      await expect(page.locator('[data-seen]')).toBeVisible()
      for (const place of ['.hb-words', '.hb-facts']) await expect(page.locator(`${place} .source-tag`)).toHaveText('Counted in matches')
    }
    if (path === '/' || path === '/habits') await expect(page.locator('main')).toContainText('Team Test A')
    if (path === '/habits?view=us') {
      await expect(page.getByRole('status')).toContainText('Choose')
      await page.getByLabel('Our team', { exact: true }).selectOption('Team Test B')
      await expect(page.locator('.hb-own')).toContainText('We rarely do now')
    }
    if (path === '/table') await expect(page.locator('main')).toContainText('All five are you')
    if (path === '/how') {
      // Without season results the table still labels the examples.
      await expect(page.getByText(/made[- ]up/i)).toHaveCount(4)
      await expect(page.locator('.how').getByText(/made[- ]up/i)).toHaveText(/agreed with \d+ out of \d+ made-up drawings/)
      const checks = page.getByRole('region', { name: 'What we tested' })
      await expect(checks.getByText(/made[- ]up/i)).toHaveText([
        'The numbers below come from made-up examples.', /of \d+ made-up habits/, /AI.*of \d+ made-up drawings/,
      ])
    } else await expect(page.locator('body')).not.toContainText(/made[- ]up/i)
    await expect(page.locator('body')).not.toContainText('The Geese')
    await expect(page.locator('[aria-label*="made-up" i]')).toHaveCount(0)
  }
})

test('one tab switches both ways and forgets saved steps when the version changes', async ({ page }) => {
  const source = await serve(page)
  source.address = null
  await page.goto('/')
  await expect(page.locator('.note')).toContainText('The Geese')
  await page.getByRole('button', { name: draw }).click()
  await expect(page.getByRole('heading', { name: 'Seat 1 of 5' })).toBeVisible()
  source.address = '/solo/v1/'
  await page.reload()
  await expect(page.locator('.note')).toContainText('Team Test A')
  await page.getByRole('button', { name: draw }).click()
  await expect(page.getByRole('heading', { name: 'Seat 1 of 5' })).toBeVisible()
  source.address = '/solo/v2/'
  source.files = documents(false, 'Team Test C')
  await page.reload()
  await expect(page.locator('.note')).toContainText('Team Test C')
  source.address = null
  await page.reload()
  await expect(page.locator('.note')).toContainText('The Geese')
  await expect(page.locator('footer')).not.toContainText(credit)
  expect(source.requests).toHaveLength(18)
})

const invalid: Record<string, (set: Documents) => void> = {
  world: d => { d.world.places[0]!.at.x = d.world.size.w + 1 },
  places: d => { d.places.places['pond-1']![0]!.routeFrom[3][0]!.x++ },
  scenes: d => { d.scenes[0]!.similarId = 'absent' },
  habits: d => { d.habits.habits[0]!.range = [1, 0] },
  season: d => { d.season.habits[0]!.early.hits++ },
  ownTeam: d => { d.season.ownTeam = 'Absent' },
  pairing: d => { d.answers.answers[0]!.agent = 'Fixer' },
  composition: d => { d.habits.habits[0]!.boxes[0]!.comp = ['Scout'] },
  keeper: d => { d.tried.oldNotes[0]!.keptBy = 'Absent' },
  catalogue: d => { d.tried.abilities.push({ ...d.tried.abilities[0]!, agent: 'Scout' }) },
  answers: d => { d.answers.answers[0]!.habitId = 'absent' },
  maps: d => { d.maps.maps[0]!.size.h = 0 },
  weapons: d => { d.weapons.weapons[0]!.kept++ },
  tried: d => { d.tried.tried[0]!.used.hits = d.tried.tried[0]!.used.rounds + 1 },
  mixed: d => { d.answers = documents(true).answers },
  date: d => { d.answers.answers[0]!.count.from = '2031-04-31' },
  field: d => { Object.assign(d.scenes[0]!.scene.players[0]!, { ours: 'yes' }) },
}
for (const mistake of [...Object.keys(invalid), 'network', 'type', 'missing', 'json', 'version', 'large', 'address']) {
  test('reject the complete season for ' + mistake, async ({ page }) => {
    const source = await serve(page)
    source.fault = mistake
    invalid[mistake]?.(source.files)
    if (mistake === 'address') source.address = '/not-a-season/'
    await page.goto('/habits')
    await expect(page.getByRole('alert')).toContainText('could not load the match files')
    await expect(page.locator('body')).not.toContainText(/The Geese|Team Test A|Match data: GRID/)
    await expect(page.getByRole('button', { name: sample })).toBeVisible()
    if (mistake !== 'mixed') return
    await page.getByRole('button', { name: sample }).click()
    await expect(page.locator('[data-seen]')).toBeVisible()
    await expect(page.locator('main')).toContainText('Made-up season')
    await expect(page.locator('body')).not.toContainText(/Team Test A|Match data: GRID/)
  })
}

test('a slow address lets the coach write immediately and choose after the deadline', async ({ page }) => {
  const source = await serve(page)
  let resume!: () => void
  source.wait = new Promise(resolve => { resume = resolve })
  await page.goto('/')
  await page.getByRole('button', { name: 'Use my words' }).click()
  await page.getByLabel('Your sentence').fill('Wait at the gate.')
  await expect(page.getByRole('alert')).toContainText('took too long', { timeout: 11_000 })
  await page.getByRole('button', { name: sample }).click()
  resume()
  await expect(page.getByLabel('Your sentence')).toHaveValue('Wait at the gate.')
  await expect(page.locator('footer')).toContainText('made-up')
})

test('words stay when the match files are taken away while the coach still writes', async ({ page }) => {
  test.slow()
  const source = await serve(page)
  let resume!: () => void
  source.wait = new Promise(resolve => { resume = resolve })
  await page.goto('/')
  await page.getByRole('button', { name: 'Use my words' }).click()
  await page.getByLabel('Your sentence').fill('Wait at the gate.')
  resume()
  await expect(page.getByRole('button', { name: 'See the round' })).toBeVisible()
  source.address = null
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  // The page asks three times in about 20 seconds before it closes the match rounds.
  await expect(page.getByRole('alert')).toContainText('Season unavailable', { timeout: 30_000 })
  await expect(page.getByRole('button', { name: 'See the round' })).toHaveCount(0)
  await page.getByRole('button', { name: sample }).click()
  await expect(page.getByLabel('Your sentence')).toHaveValue('Wait at the gate.')
  await expect(page.locator('footer')).toContainText('made-up')
})

test('retry reads a fresh complete set at the same address', async ({ page }) => {
  const source = await serve(page)
  source.fault = 'missing'
  await page.goto('/')
  await expect(page.getByRole('alert')).toBeVisible()
  source.fault = ''
  source.files = documents(false, 'Team Test C')
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(page.locator('.note')).toContainText('Team Test C')
  await expect(page.locator('footer')).toContainText(credit)
})

test('a different season stops a seat and big screen before either joins', async ({ page, context }) => {
  const host = await serve(page)
  const original = host.files.world.places[0]!.name
  host.files.world.places[0]!.name = 'Test gate'
  for (const walks of Object.values(host.files.places.places)) walks.find(p => p.name === original)!.name = 'Test gate'
  await page.goto('/coach')
  const tabs: Page[] = []
  const mismatch = 'This room uses a different season.'
  for (const role of ['play', 'screen']) {
    const tab = await context.newPage()
    const source = await serve(tab)
    tabs.push(tab)
    source.address = '/solo/v2/'
    const href = await page.locator('a[href*="/' + role + '#"]').first().getAttribute('href')
    await tab.goto(href!)
    await expect(tab.getByText(mismatch)).toBeVisible()
    await expect(page.locator('.door-taken')).toHaveCount(role === 'play' ? 0 : 1)
    source.files = host.files
    await tab.getByRole('button', { name: 'Use the room season' }).click()
    await expect(tab).toHaveURL(/\?room=/)
    await expect(page.locator('.door-taken')).toHaveCount(1)
    expect(source.requests).toContain('/solo/v1/world.json')
  }
  await sayIt(page, 'Watch the gate.')
  await expect(tabs[0]!.getByLabel(/No drawing/)).toContainText('Test gate')
  await expect(tabs[1]!.getByRole('heading')).toContainText('Watch the gate.')
  host.address = '/solo/v2/'
  await page.reload()
  await expect(page.getByText(mismatch)).toBeVisible()
  await page.getByRole('button', { name: 'Use the room season' }).click()
  await expect(page.getByText('0 of 5 locked')).toBeVisible()
  await expect(tabs[0]!.getByLabel(/No drawing/)).toContainText('Test gate')
})

test('words written without storage reach the round', async ({ page }) => {
  const source = await serve(page)
  await page.addInitScript(() => {
    Object.defineProperty(window, 'sessionStorage', { get() { throw new Error('off') } })
  })
  let resume!: () => void
  source.wait = new Promise(resolve => { resume = resolve })
  await page.goto('/')
  await page.getByRole('button', { name: 'Use my words' }).click()
  await page.getByLabel('Your sentence').fill('Watch the gate.')
  await page.getByRole('checkbox').nth(1).check()
  resume()
  await page.getByRole('button', { name: 'See the round' }).click()
  await expect(page.locator('.note')).toBeVisible()
  await expect(page.getByLabel('Your sentence')).toHaveValue('Watch the gate.')
  await expect(page.getByRole('checkbox').nth(1)).toBeChecked()
})

test('a typed code can switch back to the bundled season and resume by key', async ({ page, context }) => {
  await page.goto('/coach')
  const code = await page.locator('.door-code').first().innerText()
  const tab = await context.newPage()
  const source = await serve(tab)
  await tab.goto('/play')
  await tab.getByRole('textbox').fill(code)
  await tab.getByRole('button', { name: 'Take my seat' }).click()
  for (let visit = 0; visit < 2; visit++) {
    if (visit) await tab.reload()
    await tab.getByRole('button', { name: 'Use the room season' }).click()
    await expect(tab.getByText("Waiting for the coach's words.")).toBeVisible()
    await expect(tab.locator('footer')).toContainText('made-up')
    await expect(tab).toHaveURL(/\?room=\w+$/)
  }
  expect(source.requests).toHaveLength(18)
})

test('a retired version never retries with a different map', async ({ page, context }) => {
  await serve(page)
  await page.goto('/coach')
  const href = await page.locator('a[href*="/play#"]').first().getAttribute('href')
  const tab = await context.newPage()
  const source = await serve(tab)
  source.address = '/solo/v2/'
  await tab.goto(href!)
  await expect(tab.getByText('This room uses a different season.')).toBeVisible()
  source.fault = 'missing'
  await tab.getByRole('button', { name: 'Use the room season' }).click()
  await expect(tab.getByRole('alert')).toContainText("could not load this room's season")
  await expect(tab.getByRole('button', { name: sample })).toHaveCount(0)
  await expect(page.locator('.door-taken')).toHaveCount(0)
  source.fault = ''
  await tab.getByRole('button', { name: 'Try again' }).click()
  await expect(tab).toHaveURL(/\?room=/)
})

test('the same address with a different sample flag cannot open the room', async ({ page, context }) => {
  await serve(page)
  await page.goto('/coach')
  const href = await page.locator('a[href*="/play#"]').first().getAttribute('href')
  const tab = await context.newPage()
  const source = await serve(tab)
  source.files = documents(true)
  await tab.goto(href!)
  await tab.getByRole('button', { name: 'Use the room season' }).click()
  await expect(tab.getByRole('alert')).toContainText("could not load this room's season")
  await expect(page.locator('.door-taken')).toHaveCount(0)
  source.address = null
  source.requests = []
  await tab.reload()
  await expect(tab.getByRole('alert')).toContainText('no longer available')
  await tab.getByRole('link', { name: 'Open a new room' }).click()
  await expect(tab.locator('.door-code')).toHaveCount(6)
  expect(source.requests).toEqual([])
})

test('retry and the sample choice keep an unsaved draft together', async ({ page }) => {
  const source = await serve(page)
  source.fault = 'missing'
  await page.addInitScript(() => {
    Object.defineProperty(window, 'sessionStorage', { get() { throw new Error('off') } })
  })
  let resume!: () => void
  source.wait = new Promise(resolve => { resume = resolve })
  await page.goto('/')
  await page.getByRole('button', { name: 'Use my words' }).click()
  await page.getByLabel('Your sentence').fill('Take the long way.')
  await page.getByRole('checkbox').first().uncheck()
  await page.getByRole('checkbox').nth(1).check()
  resume()
  await page.getByRole('button', { name: 'Try again' }).click()
  await page.getByRole('button', { name: sample }).click()
  await expect(page.locator('footer')).toContainText('made-up')
  await expect(page.getByLabel('Your sentence')).toHaveValue('Take the long way.')
  await expect(page.getByRole('checkbox').first()).not.toBeChecked()
  await expect(page.getByRole('checkbox').nth(1)).toBeChecked()
})
