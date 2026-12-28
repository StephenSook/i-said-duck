import type { Locator, Page } from '@playwright/test'
import { checkBoxes, type Box, type Screen } from './gallery-plan.ts'

// Measure the real crop before flattening it. Compare each line with the same
// pixels without letters, including the coloured pills inside the SVG map.
export async function capture(part: Locator, screens: readonly Screen[] = []) {
  await part.scrollIntoViewIfNeeded()
  const png = await part.screenshot()
  const blank = await part.screenshot({ style: '* { -webkit-text-fill-color: transparent !important } svg text { fill-opacity: 0 !important }' })
  const result = await part.evaluate(async (root, [normal, hidden]) => {
    const area = root.getBoundingClientRect()
    const pixels = async (src: string) => {
      const img = new Image()
      img.src = 'data:image/png;base64,' + src
      await img.decode()
      const canvas = document.createElement('canvas')
      canvas.width = img.width
      canvas.height = img.height
      const ctx = canvas.getContext('2d')!
      ctx.drawImage(img, 0, 0)
      return ctx.getImageData(0, 0, img.width, img.height)
    }
    const [ink, paper] = await Promise.all([pixels(normal!), pixels(hidden!)])
    const light = (p: Uint8ClampedArray, i: number) => {
      const c = (k: number) => p[i + k]! <= 10 ? p[i + k]! / 3294.6 : ((p[i + k]! / 255 + 0.055) / 1.055) ** 2.4
      return 0.05 + 0.2126 * c(0) + 0.7152 * c(1) + 0.0722 * c(2)
    }
    const scale = devicePixelRatio
    const boxes: Box[] = []
    const faults: string[] = []
    const pen = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!
    const checkClip = (el: Element, box: Box) => {
      for (let a: Element | null = el; a && a !== root; a = a.parentElement) {
        const s = getComputedStyle(a), r = a.getBoundingClientRect()
        const x = box.x + area.x, y = box.y + area.y
        if ((/hidden|clip/.test(s.overflowX) && (x < r.left - 1 || x + box.width > r.right + 1)) ||
            (/hidden|clip/.test(s.overflowY) && (y < r.top - 1 || y + box.height > r.bottom + 1)))
          faults.push('cut off: ' + box.name)
      }
      boxes.push(box)
    }
    let smallest = Infinity
    const visible = (e: Element) => e.checkVisibility({ visibilityProperty: true, opacityProperty: true })
    for (const img of root.querySelectorAll('img')) {
      if (!visible(img) || !img.naturalWidth) continue
      const r = img.getBoundingClientRect()
      const name = img.dataset.screen ?? 'art'
      checkClip(img, { name, screen: !!img.dataset.screen, x: r.x - area.x, y: r.y - area.y, width: r.width, height: r.height })
      if (img.dataset.screen && !(Number(img.dataset.px) * scale * r.width / img.naturalWidth >= 40))
        faults.push('small screen text: ' + name)
    }
    const range = document.createRange()
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const e = n.parentElement!
      const name = n.textContent!.trim()
      if (!name || e.closest('.sr-only, style, script') || !visible(e)) continue
      const zoom = e instanceof SVGTextElement ? e.getScreenCTM()!.a : 1
      const style = getComputedStyle(e)
      pen.fillStyle = e instanceof SVGTextElement ? style.fill : style.color
      pen.fillRect(0, 0, 1, 1)
      const front = light(pen.getImageData(0, 0, 1, 1).data, 0)
      range.setStart(n, n.textContent!.indexOf(name))
      range.setEnd(n, range.startOffset + name.length)
      for (const r of range.getClientRects()) {
        if (!r.width || !r.height) continue
        smallest = Math.min(smallest, parseFloat(style.fontSize) * zoom * scale)
        // A line box includes empty space above and below the ink.
        const x = r.x - area.x, y = r.y - area.y + r.height * 0.15
        const height = r.height * 0.7
        checkClip(e, { name, x, y, width: r.width, height })
        let best = 1, changed = 0, low = 0
        for (let j = Math.max(0, Math.floor(y * scale)); j < Math.min(ink.height, (y + height) * scale); j++) {
          for (let i = Math.max(0, Math.floor(x * scale)); i < Math.min(ink.width, (x + r.width) * scale); i++) {
            const at = (j * ink.width + i) * 4
            const back = light(paper.data, at)
            const ratio = light(ink.data, at) / back
            if (ratio === 1) continue
            changed++
            if (Math.max(front / back, back / front) < 4.5) low++
            best = Math.max(best, ratio, 1 / ratio)
          }
        }
        if (best < 4.5 || low > 0.1 * changed) faults.push('low contrast or hidden: ' + name)
      }
    }
    if (!Number.isFinite(smallest) || smallest < 40) faults.push('missing or small text')
    return { boxes, width: area.width, height: area.height, smallest, faults }
  }, [png.toString('base64'), blank.toString('base64')])
  checkBoxes(result.boxes, result.width, result.height, screens)
  if (result.faults.length) throw Error(result.faults.join(', '))
  return { png, px: result.smallest }
}

export async function checkSheet(page: Page, screens: readonly Screen[]) {
  const { png } = await capture(page.locator('main'), screens)
  if (png.readUInt32BE(16) !== 1800 || png.readUInt32BE(20) !== 1200) throw Error('Expected 1800 x 1200')
  return png
}
