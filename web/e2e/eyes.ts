import type { Page, PageScreenshotOptions } from '@playwright/test'

const marks = `svg.map text, [data-line] > :nth-child(2), [data-arrow] > :nth-child(2), [data-head], [data-spot] > path,
  [data-ring] > :is(path,circle:last-of-type), .seats li > [aria-hidden], svg [data-seat] text`
// A head is drawn once more above the dots, so both go.
export const hideMarks = `${marks}, [data-over] { visibility:hidden!important } .strip-tick { color:transparent!important }`

/**
 * The browser can change the window for a moment while it takes a picture of a whole page. A map that measures itself then draws
 * its marks for that window, and the picture shows neither state. On a slow computer that happens on every try. So hold each map
 * at the size it has now, and take the picture again if one still changes. A map that never rests is a fault.
 */
export async function restingPicture(page: Page, options: PageScreenshotOptions) {
  // Three tries were not enough once on a busy computer. More tries let nothing through: only a picture of a map at rest counts.
  for (let i = 0; i < 8; i++) {
    const watch = await page.evaluateHandle(async () => {
      const maps = [...document.querySelectorAll<SVGSVGElement>('svg.map')]
      const held = maps.map(map => ({ map, was: map.getAttribute('style'), width: getComputedStyle(map).width, height: getComputedStyle(map).height }))
      for (const { map, width, height } of held) {
        for (const [name, size] of [['width', width], ['height', height], ['max-width', 'none'], ['max-height', 'none']] as const) map.style.setProperty(name, size, 'important')
      }
      // Rounding the size can move a mark by a hair. Let that pass first.
      await new Promise<void>(done => requestAnimationFrame(() => requestAnimationFrame(() => done())))
      const seen = { redrawn: 0 }
      const observer = new MutationObserver(list => { seen.redrawn += list.length })
      for (const map of maps) observer.observe(map, { subtree: true, childList: true, attributes: true })
      return { stop: () => {
        seen.redrawn += observer.takeRecords().length
        observer.disconnect()
        for (const { map, was } of held) {
          if (was === null) map.removeAttribute('style')
          else map.setAttribute('style', was)
        }
        return seen.redrawn
      } }
    })
    const picture = await page.screenshot(options)
    const redrawn = await watch.evaluate(w => w.stop())
    await watch.dispose()
    if (!redrawn) return picture
  }
  throw Error('A map kept redrawing while its picture was taken')
}

// Work at CSS resolution so each probe uses the same coordinates as the browser.
export async function paint(page: Page, picture: Buffer, layer: 'edges' | 'marks', hidden?: Buffer) {
  return page.evaluate(async ({ picture, layer, hidden, marks }) => {
    async function pixels(png: string) {
      const img = new Image()
      img.src = 'data:image/png;base64,' + png
      await img.decode()
      const canvas = document.createElement('canvas')
      canvas.width = img.width
      canvas.height = img.height
      const ctx = canvas.getContext('2d')!
      ctx.drawImage(img, 0, 0)
      const { data, width, height } = ctx.getImageData(0, 0, img.width, img.height)
      const linear = (c: number) => c <= 10 ? c / 3294.6 : ((c / 255 + 0.055) / 1.055) ** 2.4
      return (x: number, y: number) => {
        const i = Math.floor(x), j = Math.floor(y + scrollY)
        if (i < 0 || j < 0 || i >= width || j >= height) return NaN
        const k = (j * width + i) * 4
        return 0.05 + 0.2126 * linear(data[k]!) + 0.7152 * linear(data[k + 1]!) + 0.0722 * linear(data[k + 2]!)
      }
    }
    const light = await pixels(picture)
    const ratio = (a: number, b: number) => Math.max(a / b, b / a)
    const root = document.querySelector(':modal') ?? document.body
    const faults: string[] = []
    let checked = 0
    if (layer === 'edges') {
      for (const e of root.querySelectorAll('button, a.button, a.toggle, input:not([type=hidden]), select, textarea')) {
        // What is inside a closed details still has a box, but nobody sees it.
        if (!e.checkVisibility({ visibilityProperty: true }) || !e.getClientRects().length || e.closest('[inert]')) continue
        // A filter shows its wrapping label over the native select. A round has a 40px face in a 48px button.
        const face = e.closest('.hb-pick') ?? e.querySelector('.hb-box > span') ?? e
        const r = face.getBoundingClientRect()
        const x = r.left + r.width / 2, y = r.top + r.height / 2
        const range = e.matches('input[type=range]')
        // A dark border on a dark page is no edge by itself. The fill just inside it can be one.
        const deep = parseFloat(getComputedStyle(face).borderTopWidth) || 0
        const across = (x: number, y: number, dx: number, dy: number) => {
          const offset = e.matches('input[type=radio],input[type=checkbox],.hb-box[aria-expanded=true]') ? 4 : 2
          const outside = light(x - offset * dx, y - offset * dy)
          return [-1, 0, 1, 2, deep + 1].some(d => ratio(light(x + dx * d, y + dy * d), outside) >= 3)
        }
        // Sliders draw their track through the middle of the input box.
        const sides = range
          ? [0.25, 0.75].map(f => ratio(light(r.left + r.width * f, y), light(r.left + r.width * f, y - 12)) >= 3)
          : [across(r.left, y, 1, 0), across(r.right, y, -1, 0), across(x, r.top, 0, 1), across(x, r.bottom, 0, -1)]
        checked++
        if (sides.some(ok => !ok)) faults.push('edge ' + (e.getAttribute('aria-label') || e.textContent || e.localName).slice(0, 36))
      }
    } else {
      const behind = await pixels(hidden!)
      // A number, its disc and a head sit on the ends of a line, so their ink says nothing about the line.
      const ends = [...root.querySelectorAll('svg.map text, [data-dot] :is(rect,circle), [data-head]')].map(e => e.getBoundingClientRect())
      for (const mark of root.querySelectorAll(marks + ', .strip-tick')) {
        const r = mark.getBoundingClientRect()
        if (!mark.getClientRects().length || !mark.checkVisibility()) continue // a closed section still measures what it hides
        // A line on a map with several arrows is a copy of the path beside its head.
        const line = mark instanceof SVGUseElement ? document.getElementById(mark.getAttribute('href')!.slice(1)) : mark
        // Somebody who hardly moves has a line of a few pixels, all of it under its own number and head. The head is checked by itself.
        if (line instanceof SVGGeometryElement && !mark.matches('[data-head]') && Math.hypot(r.width, r.height) < 20) continue
        if (line instanceof SVGPathElement && mark.matches('[data-line] > *, [data-arrow] > :not([data-head])')) {
          const to = (mark as SVGGraphicsElement).getScreenCTM()!
          const points = Array.from({ length: 41 }, (_, i) => line.getPointAtLength(line.getTotalLength() * i / 40).matrixTransform(to))
            .filter(p => !ends.some(b => p.x > b.left - 2 && p.x < b.right + 2 && p.y > b.top - 2 && p.y < b.bottom + 2))
          if (points.length < 4) continue
          checked++
          // Another arrow may cross it and a label may lie over it, so not every point must be its own.
          if (points.filter(p => ratio(light(p.x, p.y), behind(p.x, p.y)) >= 3).length < points.length / 3) faults.push('missing line ' + mark.parentElement!.outerHTML.slice(0, 48))
          continue
        }
        checked++
        let ink = 0
        // Only count changed pixels on the line itself, not other arrows inside its bounding box.
        const shape = mark instanceof SVGGeometryElement ? mark : null
        const back = shape?.getScreenCTM()!.inverse()
        for (let y = Math.floor(r.top) - 1; y <= r.bottom + 1 && ink < 4; y++) {
          for (let x = Math.floor(r.left) - 1; x <= r.right + 1; x++) {
            if (!(ratio(light(x, y), behind(x, y)) >= 3)) continue
            if (shape) {
              const p = new DOMPoint(x + 0.5, y + 0.5).matrixTransform(back!)
              if (shape.matches('[data-head]') ? !shape.isPointInFill(p) : !shape.isPointInStroke(p)) continue
            }
            ink++
          }
        }
        if (ink < 4) faults.push('missing ink ' + (mark.textContent || mark.parentElement!.outerHTML.slice(0, 48)))
      }
    }
    return { checked, faults }
  }, { picture: picture.toString('base64'), layer, hidden: hidden?.toString('base64'), marks })
}
