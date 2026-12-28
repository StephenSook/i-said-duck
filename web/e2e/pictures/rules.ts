import type { Page } from '@playwright/test'
import { colours, tones } from '../../../scripts/check_look.ts'
import known from '../../../scripts/look-known.json' with { type: 'json' }
import { layout } from '../layout.ts'
import { audit } from '../robot/audit.ts'

// pnpm look checks each exception against its file and number of uses.
const palette = [...colours, ...known.source.flatMap(({ issue }) =>
  issue.match(/ colour (#[a-f0-9]{6})/)?.[1] ?? [])]

export async function problems(page: Page, maps: number) {
  const faults = await audit(page, [], maps > 0)
  // WebGL can clear its drawing buffer after painting. Read the visible table without its SVG labels.
  for (const canvas of await page.locator('main canvas:visible').all()) {
    const png = await canvas.screenshot({ style: 'svg { visibility: hidden !important }' })
    const blank = await page.evaluate(async data => {
      const image = new Image()
      image.src = 'data:image/png;base64,' + data
      await image.decode()
      const pen = document.createElement('canvas').getContext('2d')!
      pen.drawImage(image, 0, 0, 64, 64)
      const pixels = new Uint32Array(pen.getImageData(0, 0, 64, 64).data.buffer)
      return pixels.every(pixel => pixel === pixels[0])
    }, png.toString('base64'))
    if (blank) faults.push('empty table')
  }
  // Waiting, notices and print can have words alone.
  faults.push(...(await layout(page)).filter(issue => issue !== 'no controls'))
  const width = page.viewportSize()!.width
  const more = await page.evaluate(({ palette, tones, width, maps }) => {
    const errors = new Set<string>()
    const root = document.querySelector(':modal') ?? document.body
    const visible = (e: Element) => e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && e.getClientRects().length
    if (document.documentElement.scrollWidth > width) errors.add('overflow')
    const count = [...root.querySelectorAll('svg.map')].filter(visible).length
    if (count < maps) errors.add('missing map, saw ' + count + ' of ' + maps)

    // Inspect paint values before the browser blends the edges of letters and shapes.
    function check(e: Element, value: string) {
      if (value === 'none' || value.startsWith('url(') || value === 'rgba(0, 0, 0, 0)') return
      const rgb = value.match(/^rgba?\((\d+), (\d+), (\d+)/)
      const hex = rgb ? '#' + rgb.slice(1).map(n => Number(n).toString(16).padStart(2, '0')).join('') : value
      if (palette.includes(hex) || (tones.includes(hex) && e.closest('svg[aria-hidden=true]'))) return
      errors.add('colour ' + hex + ' on ' + e.localName)
    }
    for (const e of [root, ...root.querySelectorAll('*')]) {
      if (!visible(e)) continue
      const s = getComputedStyle(e)
      check(e, s.backgroundColor)
      if (e instanceof SVGGeometryElement || e instanceof SVGTextElement) {
        if (e.closest('[fill]') || e instanceof SVGTextElement) check(e, s.fill)
        check(e, s.stroke)
      } else if (e instanceof HTMLElement) {
        if (e.matches('input, textarea, select') || [...e.childNodes].some(n => n.nodeType === 3 && n.textContent?.trim())) check(e, s.color)
        for (const side of ['top', 'bottom', 'left', 'right']) {
          if (parseFloat(s.getPropertyValue('border-' + side + '-width'))) check(e, s.getPropertyValue('border-' + side + '-color'))
        }
        if (e.matches(':placeholder-shown')) check(e, getComputedStyle(e, '::placeholder').color)
      }
    }

    return [...errors]
  }, { palette, tones, width, maps })
  return [...new Set([...faults, ...more])]
}
