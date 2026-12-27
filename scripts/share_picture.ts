import { readFileSync, writeFileSync } from 'node:fs'
import { chromium } from '@playwright/test'

const web = (path: string) => new URL(`../web/${path}`, import.meta.url)
const source = (path: string, type: string) => `data:${type};base64,${readFileSync(web(path)).toString('base64')}`
const sun = '#ffc93c'
const font = source('public/fonts/title.woff2', 'font/woff2')
const coach = source('src/art/scenes/hero-wire.svg', 'image/svg+xml')
const duck = source('public/duck.svg', 'image/svg+xml')
const icons = [192, 512].map(size => ({ src: `/icon-${size}.png`, sizes: `${size}x${size}`, type: 'image/png' }))
const manifest = { name: 'I Said Duck', theme_color: sun, background_color: sun, icons }

const browser = await chromium.launch()
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, offline: true })
  await page.setContent(`<!doctype html><style>
    @font-face { font-family: Title; src: url(${font}) }
    body { margin: 0; background: ${sun}; color: #0a1a33 }
    main { margin: 64px 0 0 72px; display: flex; align-items: center }
    div { flex: none; width: 496px; font: 150px/126px Title; text-transform: uppercase }
    span { display: block; width: max-content; transform-origin: left center }
    img { width: 560px; height: 504px }
  </style><main><div><span>Same</span><span>words.</span><span>Five</span><span>ways.</span></div><img src="${coach}"></main>`)
  await page.evaluate(async () => {
    await document.images[0]!.decode()
    if (!(await document.fonts.load('150px Title')).length) throw Error('The title font did not load.')
    for (const line of document.querySelectorAll('span')) {
      line.style.transform = `scaleX(${Math.min(1, 488 / line.offsetWidth)})`
    }
  })
  const share = await page.screenshot()
  if (share.length >= 300_000) throw Error('The share picture must be under 300 KB.')
  const pictures = new Map([['share.png', share]])
  for (const size of [180, 192, 512]) {
    await page.setViewportSize({ width: size, height: size })
    await page.setContent(`<!doctype html><body style="margin:0;background:#f4f1e6"><img width="${size}" height="${size}" src="${duck}">`)
    await page.evaluate(() => document.images[0]!.decode())
    pictures.set(size === 180 ? 'apple-touch-icon.png' : `icon-${size}.png`, await page.screenshot())
  }
  for (const [name, bytes] of pictures) writeFileSync(web(`public/${name}`), bytes)
  writeFileSync(web('public/site.webmanifest'), JSON.stringify(manifest, null, 2) + '\n')
} finally {
  await browser.close()
}
