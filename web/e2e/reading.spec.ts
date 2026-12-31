import { expect, test, type Locator, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { layout } from './layout.ts'
import { hideMarks, paint, restingPicture } from './eyes.ts'
import { answerAllFive, finish, lock, pick, press, sayWhy } from './help.ts'

test.use({ reducedMotion: 'reduce' })

async function selected(group: Locator) {
  const on = group.locator('button[aria-pressed=true]')
  const off = group.locator('button[aria-pressed=false]').first()
  await expect(on).toBeVisible()
  await expect(off).toBeVisible()
  await expect(on).toHaveCSS('text-decoration-line', /underline/)
  await expect(off).not.toHaveCSS('text-decoration-line', /underline/)
}

const modes = ['achromatopsia', 'deuteranopia', 'protanopia', 'tritanopia'] as const
async function read(page: Page, mode?: typeof modes[number] | 'forced' | 'spacing' | 'large') {
  const large = mode === 'large'
  const forced = mode === 'forced'
  const visited = new Set<string>()
  const open = async (url: string) => {
    await page.goto(url)
    if (mode === 'spacing') await page.addStyleTag({ content: '* {line-height:1.5!important;letter-spacing:.12em!important;word-spacing:.16em!important} p {margin-bottom:2em!important}' })
    if (large) {
      await page.addStyleTag({ content: 'html { font-size: 200% !important }' })
      await expect(page.locator('html')).toHaveCSS('font-size', '32px')
    }
    await page.locator('main').waitFor()
  }
  const settle = () => page.evaluate(async () => {
    await document.fonts.ready
    scrollTo(0, 0)
    await new Promise<void>(done => requestAnimationFrame(() => requestAnimationFrame(() => done())))
  })
  const see = async (step: string) => {
    const path = new URL(page.url()).pathname
    visited.add(path === '/missing' ? '*' : path)
    if (forced) {
      expect(await page.evaluate(() => matchMedia('(forced-colors: active)').matches)).toBe(true)
      await page.keyboard.press('Tab')
    }
    await settle()
    if (!mode || large || mode === 'spacing' || forced) expect.soft(await layout(page), step).toEqual([])
    if (!mode || large || mode === 'spacing') return
    if (forced) await settle()
    const shot = { fullPage: true, scale: 'css', animations: 'disabled' } as const
    const body = await restingPicture(page, shot)
    if (forced) {
      const edges = await paint(page, body, 'edges')
      expect.soft(edges.faults, step).toEqual([])
    }
    if (await page.locator('svg.map, .seats, svg [data-seat]').count()) {
      const marks = await paint(page, body, 'marks', await restingPicture(page, { ...shot, style: hideMarks }))
      expect.soft(marks.checked, step).toBeGreaterThan(0)
      expect.soft(marks.faults, step).toEqual([])
    }
    await test.info().attach(mode + '-' + step, { body, contentType: 'image/png' })
  }
  const map = page.locator('svg.map').first()
  const seats = async (names: string[]) => {
    for (const name of names) {
      const text = map.locator('[data-dot="' + name + '"] text')
      await expect(text).toBeVisible()
      await expect(text).toHaveText(name)
    }
  }
  const numbers = ['1', '2', '3', '4', '5']
  await open('/')
  await seats(numbers)
  await expect(map.locator('[data-spot] path')).toBeVisible()
  await expect(map.locator('[data-spot] text')).toHaveText('Alarm box, 30 of 50')
  await expect(map.getByText('E', { exact: true }).first()).toBeVisible()
  await see('first')
  if (large) {
    await expect(page.locator('.start-in .main-button')).toHaveCSS('border-top-left-radius', '24px')
    const filters = page.getByRole('group', { name: 'Round filters' })
    await expect(filters.getByLabel('Opponent')).toBeVisible()
    const change = filters.getByRole('button', { name: 'Change the round' })
    if (await change.isVisible()) await change.click()
    await expect(filters.getByLabel('Map')).toBeVisible()
    await expect(filters.getByLabel('Map').locator('option:checked')).toHaveText('Pondside')
  }
  await press(page, 'Draw what you would do')
  await pick(page, 'The corner')
  await expect(lock(page)).toBeEnabled()
  await see('arrow ready')
  await page.getByText('Edit the route').click()
  await expect(page.getByRole('button', { name: 'Add point' })).toBeVisible()
  await see('route editor')
  await page.getByText('Edit the route').click()
  await lock(page).click()
  await expect(page.getByRole('heading', { name: 'Seat 2 of 5' })).toBeVisible()
  await seats(['1', 'You', '3', '4', '5'])
  await expect(map.locator('[data-spot] text')).toHaveText('They set up here')
  await expect(page.locator('[data-seat=you]')).toHaveCSS('outline-style', 'dashed')
  await expect(page.locator('[data-seat=locked]')).toHaveCSS('border-top-width', '3px')
  await expect(page.locator('[data-seat=empty]').first()).toHaveCSS('border-top-width', '0px')
  await see('drawing')
  for (const [i, place] of ['Long gate', 'Back yard', 'Home wall', 'Middle gap'].entries()) {
    await expect(page.getByRole('heading', { name: 'Seat ' + (i + 2) + ' of 5' })).toBeVisible()
    await pick(page, place)
    await lock(page).click()
  }
  await press(page, /^Skip$/)
  await expect(page.locator('.reveal [data-arrow] [data-head]')).toHaveCount(5)
  await seats(numbers)
  // A displaced number has a line back to its start. Use that end, not the label centre.
  const starts = await map.locator('[data-arrow]').evaluateAll(arrows => arrows.map(arrow => {
    const start = arrow.querySelector('path')!.getPointAtLength(0)
    const dot = arrow.closest('svg')!.querySelector('[data-dot="' + arrow.getAttribute('data-arrow') + '"]')!
    const line = dot.querySelector('line')
    const box = dot.querySelector<SVGGraphicsElement>('rect, circle')!.getBBox()
    const x = line ? line.x1.baseVal.value : box.x + box.width / 2
    const y = line ? line.y1.baseVal.value : box.y + box.height / 2
    return { number: dot.querySelector('text')!.textContent, gap: Math.hypot(x - start.x, y - start.y) }
  }))
  expect(starts.map(s => s.number).sort()).toEqual(numbers)
  const pairs: string[] = []
  for (const [i, start] of starts.entries()) {
    expect(start.gap, 'seat ' + start.number).toBeCloseTo(0, 3)
    for (const other of starts.slice(i + 1)) pairs.push(start.number + ' vs ' + other.number + ' by start number')
  }
  expect(pairs).toHaveLength(10)
  await expect(page.locator('.reveal h1')).toContainText('5 arrows')
  await expect(page.locator('.strip-tick[data-there=true]').first()).toHaveCSS('border-radius', '0px')
  await expect(page.locator('.strip-tick[data-there=false]').first()).toHaveCSS('border-radius', '999px')
  await see('five')
  await press(page, 'Change the words')
  await page.getByLabel('New sentence').fill('Wait here.')
  await see('new-words')
  await press(page, 'Try it on a similar round')
  await answerAllFive(page, Array(5).fill('stay'))
  if (!forced && page.viewportSize()!.width === 1366) {
    const jumper = page.locator('.reveal .five > :nth-child(3) [fill="#2b2a7c"]').first()
    await expect(jumper).toHaveCSS('fill', 'rgb(0, 103, 184)')
  }
  await expect(map.locator('[data-empty-uniform]')).toHaveAttribute('stroke-dasharray', /\d/)
  await expect(map.locator('[data-spot=open] text')).toHaveText('Nobody took this job.')
  await expect(map.locator('[data-ring] path')).toHaveAttribute('fill', /stripes/)
  await press(page, 'Play it back')
  const clock = page.getByRole('slider', { name: /^Second/ })
  await clock.fill('8')
  await expect(map.locator('[data-spot] text')).toHaveText('Open')
  await expect(map.locator('[data-ring] path')).toHaveAttribute('fill', /stripes/)
  const sound = page.getByRole('button', { name: 'Sound' })
  await expect(sound).toHaveText('Sound off')
  await sound.click()
  await expect(sound).toHaveText('Sound on')
  await see('open')
  await clock.press('End')
  await expect(map.locator('[data-spot] text')).toHaveText('After the check')
  await expect(map.locator('[data-ring] path')).not.toHaveAttribute('fill', /stripes/)
  await see('done')
  await press(page, 'Put both side by side')
  await expect(page.getByRole('heading', { name: 'First words' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'New words' })).toBeVisible()
  await expect(page.locator('[data-diff] del').first()).toHaveCSS('text-decoration-line', 'line-through')
  await expect(page.locator('[data-diff] ins').first()).toHaveCSS('text-decoration-line', 'underline')
  await see('compare')
  await press(page, 'Finish with these words')
  await expect(page.getByRole('heading', { name: 'Finish with these words' })).toBeVisible()
  await see('last-line')
  await finish(page)
  await expect(page.locator('.print')).toContainText('Still open')
  await expect(page.locator('.print .counts b')).toHaveText(['Early', 'Later', 'Other teams'])
  for (const line of await page.locator('.print .counts li').all()) {
    await expect(line.locator('span').first()).toHaveText(/\d+ of \d+ rounds/)
    await expect(line.locator('span').last()).toHaveText(/\w+ \d+, \d{4}/)
  }
  await expect(page.locator('.print section li b')).toHaveText(numbers.map(n => 'Seat ' + n + '.'))
  await see('card')

  for (const [habit, state] of [['geese-pondside-alarm', 'Still there.'], ['lanterns-courtyard-defence-trapwire', 'Mostly gone.']] as const) {
    await open('/habits?habit=' + habit + '&later=1')
    await expect(page.locator('[data-state] b')).toHaveText(state)
    for (const part of ['early', 'later']) {
      const rate = page.locator('[data-' + part + ']')
      await expect(rate.getByText(part === 'early' ? 'First' : 'Later', { exact: true })).toBeVisible()
      await expect(rate).toContainText(/\d+ of \d+/)
      await expect(rate.locator('p').last()).toContainText(/\w+ \d+, \d{4}/)
    }
    await selected(page.locator('.hb-view'))
    await selected(page.getByRole('group', { name: 'What the map shows' }))
    if (forced) await expect(page.locator('.hb-all [aria-current=true]')).toHaveCSS('border-style', 'double')
    else await expect(page.locator('.hb-all [aria-current=true]')).toHaveCSS('box-shadow', /inset/)
    await expect(page.locator('.hb-all [aria-current=false]').first()).toHaveCSS('box-shadow', 'none')
    const strike = page.locator('[data-early] s')
    if (state === 'Still there.') {
      await expect(strike).toHaveCount(0)
      const ring = page.locator('.hb-main [data-ring]')
      await expect(ring.locator('circle').first()).toBeVisible()
      await expect(ring.locator('text').first()).toHaveText(/\d+/)
      await expect(page.locator('.hb-box[data-hit=true] span').first()).toHaveCSS('text-decoration-line', 'underline')
      await expect(page.locator('.hb-box[data-hit=false] span').first()).not.toHaveCSS('text-decoration-line', /underline/)
      await page.locator('.hb-box').first().click()
      const picked = page.locator('.hb-box[aria-expanded=true] span')
      if (forced) await expect(picked).toHaveCSS('border-width', '3px')
      else await expect(picked).not.toHaveCSS('box-shadow', 'none')
    } else {
      await expect(strike).toBeVisible()
      expect(await strike.evaluate(e => parseFloat(getComputedStyle(e, '::after').height))).toBeGreaterThan(0)
    }
    await see('habit-' + habit)
  }
  await test.info().attach('visible differences', { body: [...pairs, 'Team number vs E', 'First vs Later'].join('\n'), contentType: 'text/plain' })
  await press(page, /^Us$/)
  await expect(page.locator('.hb-own')).toContainText('Our team, first matches')
  await selected(page.locator('.hb-view'))
  await see('us')
  await open('/how')
  await expect(page.locator('.how h2')).toHaveText(['Who reaches the spot?', 'Can anyone peek early?', 'Is this habit real?', 'What we do not claim'])
  const table = page.locator('.how-tests').first()
  await expect(table.locator('thead')).toHaveCSS('color', await table.evaluate(e => getComputedStyle(e).color))
  await see('how')
  await open('/story')
  await expect(page.locator('.wheel [role=status]')).toHaveText(/^1\. \S/)
  await see('story')
  if (large) {
    const wheel = page.locator('.wheel')
    await expect(wheel.getByRole('button')).toHaveText(['Back', 'Next'])
    for (const scene of [4, 3, 2]) {
      await wheel.press('ArrowLeft')
      await expect(wheel.getByRole('status')).toHaveText(new RegExp('^' + scene + '\\. '))
      await see('story scene ' + scene)
    }
  }
  await open('/together')
  const modes = page.getByRole('group', { name: 'How to play' })
  await expect(modes.locator('.toggle')).toHaveCount(3)
  await selected(modes)
  await see('together-coach')
  await page.getByLabel('One sentence for tomorrow').fill('Please wait')
  await press(page, /Lock the words/)
  await press(page, 'Stay here')
  await lock(page).click()
  await sayWhy(page, 'wait')
  await press(page, 'Take seat 2')
  const phone = page.locator('[data-viewer=phone]')
  await expect(phone.getByRole('button', { name: 'Seat 1 taken' })).toHaveCSS('text-decoration-line', /line-through/)
  await expect(phone.getByRole('button', { name: 'Seat 3' })).not.toHaveCSS('text-decoration-line', /line-through/)
  await selected(phone.locator('div:has(> button[data-done])'))
  await see('together')
  await open('/?habit=teapots-courtyard-defence-turret')
  await page.getByLabel('Pass between five players').check()
  await press(page, 'Draw what you would do')
  await answerAllFive(page, Array(5).fill('stay'))
  await expect(page.getByRole('button', { name: 'Show all five' })).toBeVisible()
  await see('ready')
  await open('/table')
  for (const [i, name] of ['Back yard', 'The corner', 'Low road', 'Middle gap', 'Stay here'].entries())
    await page.locator('[name=place' + (i + 1) + ']').selectOption(name)
  await see('table form')
  await press(page, 'Open table')
  await expect(page.locator('tbody button')).toHaveCount(5)
  await see('table paths')
  for (const path of ['/play', '/screen', '/privacy', '/saved', '/look/kit', '/missing', '/judges', '/peek', '/cheat', '/coach']) {
    await open(path)
    await expect(page.locator('h1').first()).toBeVisible()
    if (path === '/coach') await expect(page.locator('.doors a')).toHaveCount(6)
    await see(path.slice(1))
  }
  await press(page, 'Write the sentence')
  await expect(page.getByLabel('One sentence for tomorrow')).toBeVisible()
  await see('coach writes')
  const routes = readFileSync(new URL('../src/main.tsx', import.meta.url), 'utf8')
  const expected = [...routes.matchAll(/^\s+'([^']+)': page\(/gm)].map(m => m[1]!)
  expect([...visited].sort()).toEqual(expected.sort())
}

for (const mode of [...modes, 'spacing', 'forced'] as const) {
  test(mode + ' keeps the words and shapes', async ({ page, browserName }, info) => {
    test.skip(!['phone', 'laptop'].includes(info.project.name) || browserName !== 'chromium', 'Chromium at 390 and 1366')
    if (mode === 'forced') await page.emulateMedia({ forcedColors: 'active' })
    else if (mode !== 'spacing') {
      const session = await page.context().newCDPSession(page)
      await session.send('Emulation.setEmulatedVisionDeficiency', { type: mode })
    }
    await read(page, mode)
  })
}

for (const scale of [2, 4]) {
  test.describe(scale * 100 + '% zoom', () => {
    test.use({ deviceScaleFactor: scale, viewport: { width: 1280 / scale, height: 720 / scale } })
    test('all steps fit the same window', async ({ page }, info) => {
      test.skip(info.project.name !== 'laptop', 'Desktop window')
      expect(await page.evaluate(() => [innerWidth, innerHeight, devicePixelRatio])).toEqual([1280 / scale, 720 / scale, scale])
      await read(page)
    })
  })
}
for (const width of [320, 390, 768, 1366]) {
  test('double text at ' + width, async ({ page }, info) => {
    test.skip(info.project.name !== 'laptop', 'Set the viewport explicitly')
    await page.setViewportSize({ width, height: 720 })
    await read(page, 'large')
  })
}

test('the layout check catches hidden text, overlap and a blocked button', async ({ page }) => {
  await page.setContent('<style>button{position:absolute;left:10px;top:50px;width:90px;background:white}</style><div style="width:10px;overflow:hidden">Clipped</div><button>Blocked</button><button>Other</button>')
  expect(await layout(page)).toEqual(expect.arrayContaining(['clipped Clipped', 'text overlap Other / Blocked', 'covered Blocked', 'overlap Other / Blocked', 'unreachable Blocked']))
})

test('the layout check asks where the letters have ink', async ({ page }) => {
  const words = (gap: number) => page.setContent('<button style="height:48px">Go</button><style>.a{position:absolute;left:10px;font:100px/1 Arial;color:black}</style><div class="a" style="top:100px">HOME</div><div class="a" style="top:' + (100 + gap) + 'px">HOME</div>')
  // A capital of Arial is about 72 px high here, in a line box of more than 110.
  await words(76)
  expect(await layout(page), 'the boxes overlap, the letters do not').toEqual([])
  await words(68)
  expect(await layout(page), 'four pixels of letters on letters').toEqual(['text overlap HOME / HOME'])
  const cut = (high: number) => page.setContent('<button style="height:48px">Go</button><div style="overflow:hidden;height:' + high + 'px;font:100px/0.8 Arial">HOME</div>')
  await cut(80)
  expect(await layout(page), 'only empty space is cut').toEqual([])
  await cut(60)
  expect(await layout(page), 'the feet of the letters are cut').toEqual(['clipped HOME'])
})

test('the layout check follows a sticky card, and sees a drawing on the words', async ({ page }) => {
  const cards = (second: string) => page.setContent('<style>body{margin:0}section{position:sticky;height:200px;background:white}</style><button style="height:48px">Go</button><div style="height:900px"></div><section style="top:0">First</section><div style="height:900px"></div>' +
    '<section style="' + second + '">Second</section><div style="height:900px"></div>')
  await cards('top:0')
  expect(await layout(page), 'each card can be read on its way').toEqual([])
  await cards('top:0;margin-top:-1100px')
  expect(await layout(page), 'the second card lies on the first for good').toEqual(['text overlap Second / First', 'covered First'])
  await page.setContent('<button style="height:48px">Go</button><p style="position:relative;width:200px">Some words here<svg style="position:absolute;left:60px;top:0;pointer-events:none" width="60" height="30"><rect width="60" height="30" fill="red"/></svg></p>')
  expect(await layout(page)).toEqual(['covered Some words here'])
  const tag = (top: number) => page.setContent('<button style="height:48px">Go</button><div style="position:relative"><svg class="map" width="200" height="60" style="font:20px Arial"><text x="90" y="40">3</text></svg><span style="position:absolute;left:80px;top:' + top + 'px;width:90px;height:30px;background:yellow"></span></div>')
  await tag(80)
  expect(await layout(page)).toEqual([])
  await tag(20)
  expect(await layout(page), 'a tag on a number of the map').toEqual(['covered 3'])
})

test('the layout check sees words that stick out of their pill', async ({ page }) => {
  const label = (width: number) => page.setContent('<button style="height:48px">Go</button><svg class="map" width="300" height="60" style="font:20px Arial"><rect x="50" y="10" width="' + width + '" height="30"/><text x="60" y="32" fill="white">They set up here</text></svg>')
  await label(180)
  expect(await layout(page)).toEqual([])
  await label(120)
  expect(await layout(page)).toEqual(['off its pill They set up here'])
})

test('the edge check looks at what a person sees', async ({ page }) => {
  const edges = async (body: string) => {
    await page.setContent('<style>body{background:#2b2a7c}button{width:120px;height:48px;border:3px solid black;background:white}</style>' + body)
    return paint(page, await page.screenshot({ fullPage: true, scale: 'css' }), 'edges')
  }
  expect(await edges('<button>White on night</button>')).toEqual({ checked: 1, faults: [] })
  expect(await edges('<button style="background:#2b2a7c;color:white">Night on night</button>')).toEqual({ checked: 1, faults: ['edge Night on night'] })
  expect(await edges('<button>One</button><details><summary>More</summary><button style="background:#2b2a7c">Shut</button></details>')).toEqual({ checked: 1, faults: [] })
  expect(await edges('<button>One</button><details open><summary>More</summary><button style="background:#2b2a7c">Open</button></details>')).toEqual({ checked: 2, faults: ['edge Open'] })
})

test('the map check distinguishes a visible number from a white one on white', async ({ page }) => {
  await page.setContent('<svg class="map" style="background:white;font-size:24px"><text x="20" y="40">1</text><text x="80" y="40" fill="white">2</text></svg>')
  const shot = { fullPage: true, scale: 'css' } as const
  const result = await paint(page, await page.screenshot(shot), 'marks', await page.screenshot({ ...shot, style: hideMarks }))
  expect(result).toEqual({ checked: 2, faults: ['missing ink 2'] })
})

test('the map check sees that one arrow lost its line', async ({ page }) => {
  await page.goto('/')
  await press(page, 'Draw what you would do')
  await answerAllFive(page, ['Long gate', 'Back yard', 'Home wall', 'Middle gap', 'The corner'])
  const lines = page.locator('.reveal [data-line]')
  await expect(lines).toHaveCount(5)
  const shot = { fullPage: true, scale: 'css', animations: 'disabled' } as const
  const look = async () => {
    await page.evaluate(() => scrollTo(0, 0))
    return paint(page, await page.screenshot(shot), 'marks', await page.screenshot({ ...shot, style: hideMarks }))
  }
  const whole = await look()
  expect(whole.faults).toEqual([])
  await lines.first().locator('use').last().evaluate(e => e.setAttribute('stroke', 'none'))
  expect(await look()).toEqual({ checked: whole.checked, faults: [expect.stringContaining('missing line <g data-line="1"')] })
})

test('a picture taken while a map redraws is taken again, and a map that never rests is a fault', async ({ page }) => {
  await page.setContent('<body style="margin:0"><svg class="map" width="100" height="100"><rect width="100" height="100" fill="white"/></svg>')
  const shot = { fullPage: true, scale: 'css' } as const
  const white = await restingPicture(page, shot)
  // The window tells the map about a new size while the browser takes the first picture, and the map goes back after it.
  const real = page.screenshot.bind(page)
  let taken = 0
  page.screenshot = async options => {
    const fill = (colour: string) => page.locator('rect').evaluate((e, c) => e.setAttribute('fill', c), colour)
    if (++taken === 1) await fill('black')
    const picture = await real(options)
    if (taken === 1) await fill('white')
    return picture
  }
  expect((await restingPicture(page, shot)).equals(white)).toBe(true)
  expect(taken).toBe(2)
  page.screenshot = real
  await page.evaluate(() => { let i = 0; setInterval(() => document.querySelector('rect')!.setAttribute('x', String(i++ % 2)), 1) })
  await expect(restingPicture(page, shot)).rejects.toThrow('kept redrawing')
})
