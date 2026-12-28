import { expect, test, type Browser } from '@playwright/test'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { floor } from '../robot/audit.ts'
import { contactSheets, list, missing } from './list.ts'
import { counts, doors, pages, samples, saved, table, waiting } from './pages.ts'
import { problems } from './rules.ts'
import { alone, room, together, type Take } from './steps.ts'

test.use({ reducedMotion: 'reduce', timezoneId: 'UTC', trace: 'off' })

async function sheets(browser: Browser, folder: string, width: number, seen: Set<string>) {
  const html = contactSheets(width, seen)
  const index = join(folder, 'index.html')
  writeFileSync(index, `<!doctype html><html lang="en"><meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1"><title>Pictures at ${width} px</title>
    <style>
    body{margin:0;color:#0a1a33;font: bold 16px system-ui}
    section{display:grid;grid-template-columns:repeat(${width < 768 ? 6 : 3},1fr);gap:12px;padding:16px;background:#f4f1e6;break-after:page}
    h2{grid-column:1/-1;margin:0;font-size:18px}
    figure{margin:0;text-align:center;background:white}
    img,strong{display:block;width:100%;height:${width < 768 ? 720 : 400}px;object-fit:contain;object-position:top}
    figcaption{padding:4px}
    @media(max-width:768px){section{grid-template-columns:repeat(2,1fr)}}
    @media(max-width:389px){section{grid-template-columns:1fr}}
    </style>${html.join('')}</html>`)
  const viewer = await browser.newPage({ viewport: { width: 1800, height: 900 } })
  try {
    await viewer.goto(pathToFileURL(index).href)
    const widths = await viewer.evaluate(async () => Promise.all([...document.images].map(async img => {
      await img.decode()
      return img.naturalWidth
    })))
    expect(widths).toEqual(Array(seen.size).fill(width))
    for (const [i, section] of (await viewer.locator('section').all()).entries()) {
      await section.screenshot({ path: join(folder, 'sheet-' + String(i + 1).padStart(2, '0') + '.png') })
    }
    console.log(seen.size + ' pictures on ' + html.length + ' sheets in ' + index)
  } finally { await viewer.close() }
}

test('each route and state has a picture', async ({ browser, context }, info) => {
  test.setTimeout(240_000)
  context.setDefaultTimeout(9000)
  const time = Date.UTC(2031, 0, 2, 12)
  await context.clock.setFixedTime(time)
  // Practice rooms use a monotonic clock for their countdown.
  await context.addInitScript(now => Object.defineProperty(performance, 'timeOrigin', { get: () => now - performance.now() }), time)
  const width = info.project.use.viewport!.width
  const folder = join(info.project.outputDir, String(width))
  mkdirSync(folder, { recursive: true })
  const seen = new Set<string>()
  const routes = new Set<string>()
  const errors: string[] = []

  const take: Take = async (p, name, sign, maps = 0) => {
    await sign.first().waitFor()
    const path = new URL(p.url()).pathname
    expect(list[path], path).toContain(name)
    expect(seen.has(name), 'Repeated ' + name).toBe(false)
    const faults = await problems(p, maps)
    errors.push(...faults.map(issue => name + ' / ' + issue))
    const modal = await p.evaluate(async () => {
      scrollTo({ top: 0, behavior: 'instant' })
      const dialog = document.querySelector(':modal')
      if (dialog) for (const e of [dialog, ...dialog.querySelectorAll('*')]) e.scrollTop = 0
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
      return !!dialog
    })
    await expect(sign.first()).toBeVisible()
    await p.screenshot({
      path: join(folder, name + '.png'), fullPage: !modal, scale: 'css', animations: 'disabled',
      style: '.lock-bar, .retry { position: static !important }',
    })
    seen.add(name)
    routes.add(path)
  }

  // Keep the other pictures and a marked gap even if one walk gets stuck.
  for (const walk of [alone, together, room, doors, waiting, counts, samples, saved, table, pages]) {
    try { await test.step(walk.name, async () => walk(await context.newPage(), take)) }
    catch (error) { errors.push(walk.name + ' / ' + error) }
    finally { await Promise.all(context.pages().map(p => p.close())) }
  }
  await sheets(browser, folder, width, seen)
  expect([...errors, ...floor(routes), ...missing(seen).map(name => 'Missing ' + name)]).toEqual([])
})
