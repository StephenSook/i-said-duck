// pnpm build && pnpm gallery
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium, expect, type Browser, type Locator, type Page } from '@playwright/test'
import { draw, lock, pick, press } from './help.ts'
import { both, settings, walk } from './shots.ts'
import { capture, checkSheet } from './gallery-check.ts'
import { pictures, type Screen } from './gallery-plan.ts'

const web = fileURLToPath(new URL('../', import.meta.url))
const deviceScaleFactor = 3
const original = 'Somebody clear the alarm box before we go in.'
const rewrite = 'Seat 2, clear the alarm box before we go in.'

async function table(page: Page, place: string) {
  const rows = page.locator('.plans tbody tr')
  await expect(rows).toHaveCount(5)
  const seat = rows.filter({ has: page.getByRole('rowheader', { name: '2', exact: true }) })
  await expect(seat).toContainText(place)
  if (place === 'The corner') await expect(seat).toContainText('Drone at spot')
  return capture(page.locator('table.plans'))
}

async function screens(page: Page) {
  const resize = (width: number) => page.setViewportSize({ width, height: 1200 })
  await resize(320)
  const pair = await both(page)
  await expect(page.locator('dialog[open]')).toHaveAttribute('data-made-up', 'true')
  const rounds = pair.locator('.example-round')
  await expect(rounds.locator('.sentence')).toHaveText(['"' + original + '"', '"' + rewrite + '"'])
  await expect(rounds.locator('.big-words')).toHaveText(['Nobody has the job.', 'Seat 2 has the job.'])
  for (const part of await rounds.all()) await expect(part.locator('[data-arrow] [data-head]')).toHaveCount(5)
  const before = await capture(rounds.first())
  const after = await capture(rounds.last())

  await page.keyboard.press('Escape')
  await expect(page.locator('.map-tag')).toContainText('made-up round')
  await expect(page.locator('.start-say .sentence')).toContainText(original)
  await page.setViewportSize({ width: 390, height: 844 })
  let pad: Awaited<ReturnType<typeof capture>> | undefined
  await walk(page, async (name, card) => {
    if (name !== 'alone') return
    await expect(page.locator('footer')).toContainText('made-up map')
    // The walk picks the example route again before locking this seat.
    await draw(page, 16, 0)
    await expect(lock(page)).toBeEnabled()
    // The hint "Set when" goes away once this player has set a time.
    await page.getByRole('slider').first().press('ArrowRight')
    await expect(card.getByText('Set when', { exact: true })).toHaveCount(0)
    await expect(card.locator('.pad [data-arrow] [data-head]')).toHaveCount(1)
    pad = await capture(card.locator('.pad'))
  })
  if (!pad) throw Error('Missing screen: draw')
  await resize(336)
  const first = await table(page, 'Top stairs')
  await resize(320)
  await press(page, 'Change the words')
  await page.getByLabel('New sentence').fill(rewrite)
  const marked = page.locator('p.typed:has([data-diff])')
  await expect(marked.locator('del')).toContainText('Somebody')
  await expect(marked.locator('ins')).toContainText('Seat 2')
  const change = await capture(marked)
  await press(page, 'Try it on a similar round')
  await resize(336)
  for (const [i, place] of ['Middle gap', 'The corner', 'Back yard', 'Far shed', 'Home wall'].entries()) {
    await expect(page.getByRole('heading', { name: 'Seat ' + (i + 1) + ' of 5' })).toBeVisible()
    await pick(page, place)
    if (i === 1) await page.getByLabel(/Use an ability/).selectOption('Drone')
    await lock(page).click()
  }
  await press(page, /^Skip$/)
  await expect(page.locator('.reveal h1')).toHaveAccessibleName('Seat 2 has the job.')
  const second = await table(page, 'The corner')
  return { before, after, draw: pad, first, second, change }
}

const steps = ["The coach's sentence", 'Five locked arrows', 'One arrow reader', 'The result', 'New words']

function compose(index: number, shots: Awaited<ReturnType<typeof screens>>) {
  const { title, art, screens: ids } = pictures[index]!
  const picture = (name: Screen, label = '') => {
    const shot = shots[name]
    if (!shot?.png.length) throw Error('Missing screen: ' + name)
    return `<figure>${label && `<figcaption>${label}</figcaption>`}<img data-screen="${name}" data-px="${shot.px}" src="data:image/png;base64,${shot.png.toString('base64')}"></figure>`
  }
  const svg = readFileSync(join(web, 'src/art/scenes', art + '.svg'))
  const drawing = `<img alt="" src="data:image/svg+xml;base64,${svg.toString('base64')}">`
  const heading = `<header><div class="tag">made-up round</div><h1>${title.split('\n').map(line => `<span>${line}</span>`).join('')}</h1></header>`
  if (index === 5) return `<aside>${heading}<ol>${steps.map((s, i) => `<li>${i + 1}. ${s}</li>`).join('')}</ol></aside><section>${drawing}${picture('before')}</section>`
  if (index === 3 || index === 4) return heading + drawing + ids.map((id, i) => picture(id, index === 4 ? 'Round ' + (i + 1) : '')).join('')
  return `<aside>${heading}${index === 1 ? picture('change') : ''}${drawing}</aside>${picture(ids.at(-1)!)}`
}

async function ready(title: Locator) {
  await title.evaluate(async h => {
    for (const font of ['48px Title', '900 17px Nunito']) {
      if (!(await document.fonts.load(font)).length) throw Error('Missing font: ' + font)
    }
    await Promise.all([...document.images].map(img => img.decode()))
    const line = Math.max(...[...h.children].map(el => el.getBoundingClientRect().width))
    const size = parseFloat(getComputedStyle(h).fontSize)
    h.style.fontSize = Math.min(size, size * (h.clientWidth - 4) / line) + 'px'
  })
}

export async function gallery(browser: Browser, baseURL: string, folder: string, inspect?: (page: Page) => Promise<void>) {
  const phone = await browser.newPage({ ...settings, baseURL, deviceScaleFactor })
  const sheet = await browser.newPage({ baseURL, viewport: { width: 600, height: 400 }, deviceScaleFactor, reducedMotion: 'reduce' })
  try {
    const shots = await screens(phone)
    // Load the build's own type and colours on a separate page. The site screens stay untouched.
    await sheet.goto('/')
    const link = await sheet.locator('link[rel=stylesheet]').first().evaluate(el => el.outerHTML)
    const css = readFileSync(new URL('gallery.css', import.meta.url), 'utf8')
    const files = new Map<string, Buffer>()
    for (const [i, p] of pictures.entries()) {
      await sheet.setContent(`<!doctype html>${link}<style>${css}</style><main data-page="${i + 1}">${compose(i, shots)}</main>`)
      await ready(sheet.locator('h1'))
      files.set(p.file, await checkSheet(sheet, p.screens))
      await inspect?.(sheet)
    }
    mkdirSync(folder, { recursive: true })
    for (const [name, png] of files) writeFileSync(join(folder, name), png)
    const captions = { madeUp: true, pictures: pictures.map(({ file, caption }) => ({ file, caption })) }
    writeFileSync(join(folder, 'captions.json'), JSON.stringify(captions, null, 2) + '\n')
  } finally {
    await Promise.all([phone.close(), sheet.close()])
  }
}

if (process.argv[1] === import.meta.filename) {
  if (!existsSync(join(web, 'dist/index.html'))) throw Error('Run pnpm build before pnpm gallery.')
  const { preview } = await import('vite')
  const site = await preview({ root: web, preview: { host: '127.0.0.1', port: 0 } })
  try {
    const browser = await chromium.launch()
    try {
      await gallery(browser, site.resolvedUrls!.local[0]!, join(web, '../gallery'))
      console.log('Wrote six pictures and gallery/captions.json')
    } finally { await browser.close() }
  } finally { await site.close() }
}
