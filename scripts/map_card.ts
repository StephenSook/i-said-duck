// Draws the printed map card: the made-up map at a true scale, inside a busy border a phone camera can hold on to.
// Run: pnpm exec tsx scripts/map_card.ts   It writes print/map-card.pdf (US Letter), print/map-card-a4.pdf, print/card.png and print/card.json.
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { random } from '@duck/reader'

/** Every size is in millimetres. The apps read these from print/card.json, so the paper and the phone agree. */
export const CARD = {
  madeUp: true, map: 'Pondside',
  widthMm: 250, heightMm: 184,
  mmPerMetre: 2.5,
  mapLeftMm: 30, mapTopMm: 27, mapWidthMm: 190, mapHeightMm: 130,
  pixelsPerMm: 6,
}
export const PAPERS = {
  letter: { file: 'map-card.pdf', name: 'US Letter', widthMm: 279.4, heightMm: 215.9 },
  a4: { file: 'map-card-a4.pdf', name: 'A4', widthMm: 297, heightMm: 210 },
}

const INK = '#0a1a33', PAPER = '#f4f1e6', WHITE = '#ffffff', SUN = '#ffc93c', PALE_SUN = '#fff1bf', SKY = '#00aeef', DEEP_SKY = '#0067b8'
const PALE_SKY = '#d3f1ff', CORAL = '#ff5a36', NIGHT = '#2b2a7c', MINT = '#2fc48d', DEEP_MINT = '#0b6b4c'
const BORDER = [SUN, SKY, NIGHT, PALE_SUN, CORAL, PALE_SKY, DEEP_SKY, MINT, WHITE, SUN, INK]
const HEDGE = [NIGHT, DEEP_SKY, DEEP_MINT, INK, MINT, SKY, DEEP_MINT, NIGHT, SUN, CORAL]
const GROUND = ['#f4f1e6', '#fdfcf7', '#ebe5d0', '#ddd4b5', '#f1ecdc', '#e4ddc6']

type Spot = [x: number, y: number]
const f = (n: number) => String(Number(n.toFixed(2)))
const poly = (points: Spot[], fill: string, more = '') => `<path d="M${points.map(([x, y]) => `${f(x)} ${f(y)}`).join('L')}Z" fill="${fill}"${more}/>`

/** Cuts a length into uneven pieces, about `size` each. */
function cuts(from: number, to: number, size: number, next: () => number): number[] {
  const out = [from]
  while (to - out[out.length - 1]! > size * 1.5) out.push(out[out.length - 1]! + size * (0.65 + next() * 0.7))
  return [...out, to]
}

/** Uneven blocks. Every corner is moved by its own amount, so no two blocks are alike and nothing repeats. */
function blocks(box: { x: number; y: number; w: number; h: number }, size: number, seed: number, colours: string[], halves = 0.45): string {
  const next = random(seed)
  const xs = cuts(box.x, box.x + box.w, size, next)
  const ys = cuts(box.y, box.y + box.h, size * 0.92, next)
  const move = size * 0.85
  const corner = xs.map((x, i) => ys.map((y, j): Spot => [
    i === 0 || i === xs.length - 1 ? x : x + (next() - 0.5) * move,
    j === 0 || j === ys.length - 1 ? y : y + (next() - 0.5) * move,
  ]))
  const used: string[][] = []
  const out: string[] = []
  for (let i = 0; i < xs.length - 1; i++) {
    used.push([])
    for (let j = 0; j < ys.length - 1; j++) {
      const near = [used[i - 1]?.[j], used[i]![j - 1], used[i - 1]?.[j - 1], used[i - 1]?.[j + 1]]
      const free = colours.filter((c) => !near.includes(c))
      if (!free.length) throw new Error('too few colours to keep neighbours apart')
      const pick = () => free[Math.floor(next() * free.length)]!
      const [a, b, c, d] = [corner[i]![j]!, corner[i + 1]![j]!, corner[i + 1]![j + 1]!, corner[i]![j + 1]!]
      const first = pick()
      used[i]!.push(first)
      out.push(poly([a, b, c, d], first, ` stroke="${first}" stroke-width="0.3"`))
      const cut = next()
      if (cut < halves) out.push(poly(cut < halves / 2 ? [a, b, c] : [b, c, d], pick()))
    }
  }
  return out.join('')
}

const DUCK = '<path d="M4 20c0-3 3-6 8-6 1 0 2-1 1-3-2-6 2-10 8-10s9 4 8 9c-1 3 1 4 4 3l5-3c2-1 3 1 2 4-2 11-8 19-20 19C10 33 4 28 4 20z" fill="BODY" stroke="#0a1a33" stroke-width="2.2"/><path d="M17 21c4 5 11 4 14-2" fill="none" stroke="#0a1a33" stroke-width="2.2" stroke-linecap="round"/><path d="M13 7L5 8.5C4 10 7 12 13 11z" fill="#ff5a36" stroke="#0a1a33" stroke-width="1.8"/><circle cx="19" cy="7" r="2" fill="#0a1a33"/>'
const duck = (x: number, y: number, size: number, turn: number, body: string, flip = false) =>
  `<g transform="translate(${x} ${y}) rotate(${turn}) scale(${flip ? -size : size} ${size}) translate(-21 -17)">${DUCK.replace('BODY', body)}</g>`

const cloud = (puffs: [x: number, y: number, r: number][], fill = WHITE) => {
  const all = (grow: number, colour: string) => puffs.map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${f(r + grow)}" fill="${colour}"/>`).join('')
  return all(0.8, INK) + all(0, fill)
}
const cable = (d: string, colour: string, wide = 2.6) =>
  `<path d="${d}" fill="none" stroke="${INK}" stroke-width="${f(wide + 1.6)}" stroke-linecap="round" stroke-linejoin="round"/><path d="${d}" fill="none" stroke="${colour}" stroke-width="${wide}" stroke-linecap="round" stroke-linejoin="round"/>`
const plug = (x: number, y: number, turn: number, size: number, fill: string) =>
  `<g transform="translate(${x} ${y}) rotate(${turn}) scale(${size})"><path d="M4-2.6H8M4 2.6H8" stroke="${INK}" stroke-width="1.4"/><path d="M-3-2L0-4.500H4.500V4.500H0L-3 2z" fill="${fill}" stroke="${INK}" stroke-width="1"/></g>`

/** Placed by hand. Each prop is used at its own size, angle and colour. */
const props = () => [
  cable('M-4 41C9 34 22 45 14 55S-2 63 8 74s19 1 15 14-20 6-17 19 17 4 14 19', CORAL, 2.8), plug(20.500, 128, 82, 0.9, SUN),
  cable('M66 -3C63 9 78 14 88 8s9-9 18-3 2 17 14 15 11-15 24-16', SUN, 2.4), plug(146, 4, -8, 0.8, WHITE),
  cable('M254 101c-13-3-22 4-15 12s14 7 11 18-23 3-20 15 12 9 9 20', SKY, 3), plug(238, 169, 103, 1, CORAL),
  cable('M71 187c1-12 15-19 23-12s4 13 17 11 9-19 25-18 10 14 22 13', WHITE, 2.2), plug(161, 181, 6, 0.75, MINT),
  cloud([[18, 12, 7], [27, 9, 9.500], [37, 13, 6.500], [28, 16, 6]]), cloud([[171, 18, 5], [178, 14, 7.500], [187, 17, 5.500]], PALE_SKY),
  cloud([[232, 61, 6], [240, 57, 7], [246, 63, 5]]), cloud([[8, 143, 5], [14, 138, 6.500], [22, 142, 5.500]], PALE_SUN),
  cloud([[191, 172, 6], [200, 168, 8], [210, 173, 6.500], [201, 176, 5.500]]), cloud([[44, 169, 4.500], [50, 166, 6], [57, 170, 4.500]], PALE_SKY),
  duck(53, 13, 0.62, -9, SUN), duck(208, 13, 0.72, 13, SUN, true), duck(14, 88, 0.44, 24, WHITE), duck(236, 88, 0.55, -17, SUN),
  duck(22, 168, 0.7, 8, SUN, true), duck(120, 171, 0.5, -21, CORAL), duck(175, 171, 0.42, 16, SUN),
  poly([[100, 14], [107, 11], [105, 17], [113, 19], [104, 24], [99, 21], [94, 24]], MINT, ` stroke="${INK}" stroke-width="0.9"`),
  poly([[155, 9], [163, 14], [160, 24], [152, 20], [148, 25], [147, 15]], CORAL, ` stroke="${INK}" stroke-width="0.9"`),
  poly([[229, 5], [246, 3], [243, 12], [249, 20], [236, 17], [226, 22]], NIGHT, ` stroke="${WHITE}" stroke-width="1.1"`),
  poly([[4, 57], [9, 48], [5, 66], [1, 68]], DEEP_MINT), poly([[225, 34], [234, 29], [230, 38], [247, 41], [227, 47]], SUN, ` stroke="${INK}" stroke-width="0.9"`),
  poly([[224, 72], [230, 76], [226, 84], [222, 80]], CORAL, ` stroke="${INK}" stroke-width="0.8"`),
  poly([[3, 112], [10, 116], [4, 126], [8, 130], [1, 133]], SKY, ` stroke="${INK}" stroke-width="0.8"`),
  poly([[64, 161], [73, 164], [68, 170], [75, 178], [62, 175]], SUN, ` stroke="${INK}" stroke-width="0.9"`),
  poly([[138, 161], [150, 163], [147, 167], [153, 172], [141, 169]], NIGHT, ` stroke="${WHITE}" stroke-width="0.9"`),
  poly([[219, 161], [226, 159], [230, 178], [221, 181], [224, 171], [216, 169]], MINT, ` stroke="${INK}" stroke-width="0.9"`),
].join('')

/**
 * The card itself: border, uneven ink frame, then the map. The walls and names are read out of map.svg, never redrawn.
 * On the card the walls are full of colour and the ground has faint stones, because a camera needs detail in the middle too.
 */
export function cardSvg(map: string): string {
  const { widthMm: w, heightMm: h, mapLeftMm: x, mapTopMm: y, mapWidthMm: mw, mapHeightMm: mh, mmPerMetre } = CARD
  const walls = map.match(/<g id="walls">([\s\S]*?)<\/g>/)?.[1]
  const names = map.match(/<g id="names"[\s\S]*?<\/g>/)?.[0]
  if (!walls || !names) throw new Error('map.svg has no walls or no names')
  const [r, b] = [x + mw, y + mh]
  const world = { x: 0, y: 0, w: mw / mmPerMetre, h: mh / mmPerMetre }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}mm" height="${h}mm">`
    + `<clipPath id="edge"><rect width="${w}" height="${h}"/></clipPath><clipPath id="hedge">${walls}</clipPath>`
    + `<g clip-path="url(#edge)">${blocks({ x: 0, y: 0, w, h }, 13, 20261229, BORDER)}${props()}`
    + poly([[x - 2.6, y - 1.4], [x + 71, y - 2.8], [r + 1.3, y - 1.6], [r + 2.9, y + 62], [r + 1.5, b + 2.4], [x + 118, b + 1.3], [x - 1.4, b + 2.9], [x - 2.2, y + 88]], INK)
    + `<svg x="${x}" y="${y}" width="${mw}" height="${mh}" viewBox="0 0 ${world.w} ${world.h}">${blocks(world, 5, 41, GROUND)}`
    + `<g clip-path="url(#hedge)">${blocks(world, 3.2, 77, HEDGE, 0.5)}</g><g fill="none" stroke="${INK}" stroke-width="0.5">${walls.replaceAll(/ fill="[^"]*"/g, '')}</g>`
    + `<g class="names">${names}</g></svg></g></svg>`
}

export function cardHtml(map: string, fonts: { title: string; body: string }, paper: keyof typeof PAPERS | 'picture'): string {
  const css = `@font-face{font-family:Nunito;src:url(data:font/woff2;base64,${fonts.body});font-weight:200 1000}`
    + `@font-face{font-family:Title;src:url(data:font/woff2;base64,${fonts.title})}*{box-sizing:border-box}body{margin:0;color:${INK};font:700 9.500pt/1.3 Nunito;-webkit-print-color-adjust:exact}svg{display:block}.names text{fill:${INK};stroke:${PAPER};stroke-width:.7;stroke-linejoin:round;paint-order:stroke}`
  const card = cardSvg(map)
  if (paper === 'picture') return `<!doctype html><meta charset="utf-8"><style>${css}svg{width:${CARD.widthMm * CARD.pixelsPerMm}px;height:${CARD.heightMm * CARD.pixelsPerMm}px}</style>${card}`
  const { widthMm: w, heightMm: h } = PAPERS[paper]
  const left = (w - CARD.widthMm) / 2
  const rule = [0, 25, 50, 75, 100].map((mm) => `<path d="M${mm} 0V3" stroke="${INK}" stroke-width="0.5"/>`).join('')
  return `<!doctype html><html lang="en"><meta charset="utf-8"><title>Pondside map card, made up</title><style>${css}@page{size:${w}mm ${h}mm;margin:0}`
    + `.sheet{position:relative;width:${w}mm;height:${h}mm;overflow:hidden}.sheet>*{position:absolute}.card{left:${f(left)}mm;top:7.500mm}`
    + `.small{left:${f(left)}mm;top:${f(CARD.heightMm + 8.6)}mm;width:${CARD.widthMm}mm;display:flex;justify-content:space-between;gap:8mm}.small p{margin:0}</style>`
    + `<div class="sheet"><div class="card">${card}</div><div class="small"><p>A made-up map called Pondside. The picture is ${CARD.widthMm} mm wide and 1 metre is ${CARD.mmPerMetre} mm.<br>Print at 100% on plain matt paper. Keep it flat.</p>`
    + `<div><svg viewBox="-0.3 0 100.6 3" style="width:100.6mm;height:3mm">${rule}<path d="M0 1.5H100" stroke="${INK}" stroke-width="0.5"/></svg>This line must measure 100 mm.</div></div></div></html>`
}

/** One fingerprint of everything that is drawn, so an old picture or PDF cannot stay in the repo unnoticed. */
export const drawnFrom = ({ map, fonts }: ReturnType<typeof load>) =>
  createHash('sha256').update((['picture', 'letter', 'a4'] as const).map((paper) => cardHtml(map, fonts, paper)).join('')).digest('hex')
export function load() {
  const base64 = (name: string) => readFileSync(`web/public/fonts/${name}.woff2`).toString('base64')
  return { map: readFileSync('content/made-up/map.svg', 'utf8'), fonts: { title: base64('title'), body: base64('nunito') } }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const { chromium } = await import('@playwright/test')
  const { map, fonts } = load()
  const folder = process.argv[2] ?? 'print'
  mkdirSync(folder, { recursive: true })
  const browser = await chromium.launch()
  try {
    const page = await browser.newPage({ viewport: { width: CARD.widthMm * CARD.pixelsPerMm, height: CARD.heightMm * CARD.pixelsPerMm } })
    const show = async (paper: Parameters<typeof cardHtml>[2]) => {
      await page.setContent(cardHtml(map, fonts, paper))
      await page.evaluate('document.fonts.ready')
    }
    await show('picture')
    await page.screenshot({ path: `${folder}/card.png` })
    for (const [paper, { file, widthMm, heightMm }] of Object.entries(PAPERS)) {
      await show(paper as keyof typeof PAPERS)
      await page.pdf({ path: `${folder}/${file}`, width: `${widthMm}mm`, height: `${heightMm}mm`, printBackground: true })
    }
  } finally {
    await browser.close()
  }
  const papers = Object.values(PAPERS).map(({ file, name }) => ({ file, name }))
  writeFileSync(`${folder}/card.json`, JSON.stringify({ ...CARD, picture: 'card.png', papers, drawnFrom: drawnFrom({ map, fonts }) }, null, 2) + '\n')
  console.log(`wrote the card into ${folder}/`)
}
