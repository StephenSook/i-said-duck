import type { Page } from '@playwright/test'

const marks = `svg.map text, [data-arrow] > :nth-child(2), [data-head], [data-spot] > path,
  [data-ring] > :is(path,circle:last-of-type), .seats li > [aria-hidden], svg [data-seat] text`
// A head is drawn once more above the dots, so both go.
export const hideMarks = `${marks}, [data-over] { visibility:hidden!important } .strip-tick { color:transparent!important }`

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
      for (const mark of root.querySelectorAll(marks + ', .strip-tick')) {
        const r = mark.getBoundingClientRect()
        if (!mark.getClientRects().length) continue
        // Somebody who hardly moves has a line of a few pixels, all of it under its own number and head. The head is checked by itself.
        if (mark instanceof SVGGeometryElement && !mark.matches('[data-head]') && Math.hypot(r.width, r.height) < 20) continue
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
