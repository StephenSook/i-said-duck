// The three screens on the story page are pictures of the running site, taken by this walk through a made-up round.
//   pnpm build && pnpm shots         takes them again and writes web/src/story/shots
// story.spec.ts walks the same way and fails when the site shows something else than the picture on file.
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { mkdirSync, writeFileSync } from 'node:fs'
import { chromium, expect, type Browser, type Locator, type Page } from '@playwright/test'
import { answerAllFive, lock, pick, press } from './help.ts'

export type Shot = { name: string; says: string; print: string; width: number; height: number; bytes: number; sha256: string }
export type Shots = { madeUp: true; shots: Shot[] }
export const SIZE = { width: 448, height: 464 }
/** The hands on the edge of a card stay out of the picture. */
const EDGE = 12
const PLACES = ['Back yard', 'Far shed', 'Low road', 'Garden', 'Middle gap']

/**
 * What a screen says and draws, without its pixels. Letters look a little different on each kind of computer. This does not.
 * The last digit of a long number can differ too, so numbers count to a thousandth of a metre.
 */
export async function print(part: Locator) {
  const seen = await part.evaluate((el) => {
    // A place name moves sideways to fit, and letters are a little wider on some computers. So its x does not count.
    const drawn = [...el.querySelectorAll('svg.map *')].map((e) => [e.localName, ...['class', 'd', e.localName === 'text' && /[a-z]{2}/i.test(e.textContent ?? '') ? '' : 'x', 'y', 'cx', 'cy', 'r', 'width', 'height', 'transform', 'points', 'fill', 'stroke'].map((a) => e.getAttribute(a)?.replace(/-?\d+\.\d+/g, (n) => String(+(+n).toFixed(3))) ?? null)])
    return JSON.stringify([(el as HTMLElement).innerText.replace(/\s+/g, ' ').trim(), getComputedStyle(el).backgroundColor, drawn])
  })
  if (!seen.includes('"path"')) throw new Error('No map in this picture, so it proves nothing')
  return createHash('sha256').update(seen).digest('hex')
}

export const settings = { viewport: { width: 480, height: 1200 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, reducedMotion: 'reduce' } as const

/** The coach's first sentence, five arrows, new words and five arrows again. Calls `take` at the three screens we show. */
export async function walk(page: Page, take: (name: string, part: Locator, says: string, top: Locator) => Promise<void>) {
  await page.goto('/')
  await press(page, 'Draw what you would do')
  await expect(page.getByRole('heading', { name: 'Seat 1 of 5' })).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  await pick(page, PLACES[0]!)
  await expect(lock(page)).toBeEnabled()
  await take('alone', page.locator('main .card').first(), 'You draw one arrow past Long gate. Leave at 0 s, there at 8 s.', page.locator('svg.map').first())
  await answerAllFive(page, PLACES)
  const title = page.getByRole('heading', { name: '5 arrows, 5 plans.', exact: true })
  await expect(title).toBeVisible()
  await take('together', page.locator('.reveal-card').first(), 'Five arrows on one map. All five are you. 5 arrows, 5 plans. Too close to call.', page.locator('.reveal-card').first())
  await press(page, 'Change the words')
  await press(page, 'Try it on a similar round')
  await answerAllFive(page, PLACES)
  await press(page, 'Put both side by side')
  const card = page.locator('.card', { has: page.getByRole('heading', { name: 'New words' }) }).last()
  await take('again', card, 'New words replace "Somebody" with "Seat 2" in "Seat 2, clear the alarm box before we go in." Five arrows. 5 arrows, 5 plans. Too close to call.', card)
}

async function main(browser: Browser, baseURL: string) {
  const folder = fileURLToPath(new URL('../src/story/shots/', import.meta.url))
  mkdirSync(folder, { recursive: true })
  const page = await browser.newPage({ ...settings, baseURL })
  const shots: Shot[] = []
  await walk(page, async (name, part, says, top) => {
    const box = await top.evaluate((e, EDGE) => { const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + scrollY + EDGE } }, EDGE)
    const png = await page.screenshot({ fullPage: true, clip: { x: box.x - SIZE.width / 2, y: box.y, ...SIZE } })
    // A browser writes the small file, so this needs no other program.
    const tool = await browser.newPage()
    const webp = Buffer.from(await tool.evaluate(async (data) => {
      const img = new Image()
      img.src = `data:image/png;base64,${data}`
      await img.decode()
      const canvas = document.createElement('canvas')
      canvas.width = img.width; canvas.height = img.height
      canvas.getContext('2d')!.drawImage(img, 0, 0)
      return canvas.toDataURL('image/webp', 0.9).split(',')[1]!
    }, png.toString('base64')), 'base64')
    await tool.close()
    writeFileSync(`${folder}${name}.webp`, webp)
    shots.push({ name, says, print: await print(part), width: SIZE.width * 2, height: SIZE.height * 2, bytes: webp.length, sha256: createHash('sha256').update(webp).digest('hex') })
    console.log(name, says, webp.length)
  })
  writeFileSync(`${folder}shots.json`, JSON.stringify({ madeUp: true, shots } satisfies Shots, null, 2) + '\n')
}

if (process.argv[1]?.endsWith('shots.ts')) {
  const { preview } = await import('vite')
  const site = await preview({ root: fileURLToPath(new URL('..', import.meta.url)), preview: { port: 0, host: '127.0.0.1' } })
  const browser = await chromium.launch()
  try {
    const at = site.httpServer.address()
    if (!at || typeof at === 'string') throw new Error('The site did not start')
    await main(browser, `http://127.0.0.1:${at.port}`)
  } finally {
    await browser.close()
    await site.close()
  }
}
