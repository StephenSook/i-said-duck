import type { Page } from '@playwright/test'

// A page can hide an overrun with overflow:clip. Check the actual lines of
// text against their clipping ancestors, and hit-test controls after scrolling.
export async function layout(page: Page) {
  return page.evaluate(async () => {
    await document.fonts.ready
    const faults = new Set<string>()
    // A bar that sticks to the window lies over whatever scrolls under it. The checks below scroll, and ask if each line and control can be uncovered.
    const bar = (e: Element) => {
      const held = e.closest('.lock-bar, .retry, .bar-end')
      return held && getComputedStyle(held).position === 'sticky' ? held : null
    }
    if (document.documentElement.scrollWidth > innerWidth || scrollX) faults.add('sideways scroll')
    const root = document.querySelector('dialog[open]') ?? document.body
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
    const range = document.createRange()
    const pen = document.createElement('canvas').getContext('2d')!
    type Glyph = { left: number; right: number; top: number; bottom: number; x: number; y: number }
    // The box of a line has empty space above and below the letters. The font says where each letter really has ink.
    const glyphs = (node: Node, e: Element) => {
      const css = getComputedStyle(e)
      pen.font = css.fontWeight + ' 100px ' + css.fontFamily
      const spacing = (parseFloat(css.letterSpacing) || 0) / parseFloat(css.fontSize) * 100
      const out: Glyph[] = []
      const words = node.textContent!
      for (let i = 0; i < words.length; i++) {
        if (!words[i]!.trim()) continue
        range.setStart(node, i)
        range.setEnd(node, i + 1)
        const r = range.getBoundingClientRect()
        const m = pen.measureText(css.textTransform === 'uppercase' ? words[i]!.toUpperCase() : words[i]!)
        const tall = r.height / (m.fontBoundingBoxAscent + m.fontBoundingBoxDescent)
        const wide = r.width / (m.width + spacing)
        const base = r.top + m.fontBoundingBoxAscent * tall
        out.push({ left: r.left - m.actualBoundingBoxLeft * wide, right: r.left + m.actualBoundingBoxRight * wide,
          top: base - m.actualBoundingBoxAscent * tall, bottom: base + m.actualBoundingBoxDescent * tall,
          x: r.left + r.width / 2, y: r.top + r.height / 2 })
      }
      return out
    }
    const lines: { name: string; r: DOMRect; e: Element; again: () => DOMRect; ink: () => Glyph[] }[] = []
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const here = node
      const e = node.parentElement!
      const name = node.textContent!.trim().slice(0, 40)
      if (!name || e.closest('script, style, select, textarea, .sr-only, [inert], svg:not(.map)')) continue
      if (!e.checkVisibility({ visibilityProperty: true, opacityProperty: true })) continue
      const heading = e.closest('thead')
      if (heading && getComputedStyle(heading).clipPath === 'inset(50%)') continue
      let all: Glyph[] | undefined
      range.selectNodeContents(node)
      for (const [i, r] of [...range.getClientRects()].entries()) {
        if (!r.width || !r.height) continue
        if (r.left < -1 || r.right > innerWidth + 1) faults.add('outside ' + name)
        const ink = () => (all ??= glyphs(here, e)).filter(g => g.x > r.left && g.x < r.right && g.y > r.top && g.y < r.bottom)
        const again = () => {
          range.selectNodeContents(here)
          return range.getClientRects()[i]!
        }
        for (const other of lines) {
          if (bar(e) !== bar(other.e)) continue
          const b = other.r
          // Ink can stand a little outside its line box, so look closer whenever the boxes are near.
          const near = Math.max(r.height, b.height) * 0.25
          if (Math.min(r.right, b.right) - Math.max(r.left, b.left) <= -near || Math.min(r.bottom, b.bottom) - Math.max(r.top, b.top) <= -near) continue
          const theirs = other.ink()
          if (ink().some(p => theirs.some(q => Math.min(p.right, q.right) - Math.max(p.left, q.left) > 1 && Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top) > 1)))
            faults.add('text overlap ' + name + ' / ' + other.name)
        }
        lines.push({ name, r, e, again, ink })
        for (let p: Element | null = e; p && p !== document.body; p = p.parentElement) {
          const css = getComputedStyle(p)
          if (css.display === 'inline' || !p.getClientRects().length) continue
          const b = p.getBoundingClientRect()
          if (/auto|scroll/.test(css.overflowX) && p.scrollWidth > p.clientWidth + 1 && !p.closest('svg.map'))
            faults.add('sideways scroll inside ' + name)
          const [cutX, cutY] = [/hidden|clip/.test(css.overflowX), /hidden|clip/.test(css.overflowY)]
          if (((cutX && (r.left < b.left - 1 || r.right > b.right + 1)) || (cutY && (r.top < b.top - 1 || r.bottom > b.bottom + 1))) &&
              ink().some(g => (cutX && (g.left < b.left - 1 || g.right > b.right + 1)) || (cutY && (g.top < b.top - 1 || g.bottom > b.bottom + 1))))
            faults.add('clipped ' + name)
        }
      }
    }
    if (!lines.length) faults.add('no visible words')
    // White words on a dark pill cannot be read where they stick out of it.
    for (const { name, e, ink } of lines) {
      const pill = e.matches('svg.map text') && e.previousElementSibling
      if (!pill || !pill.matches('rect')) continue
      const b = pill.getBoundingClientRect()
      if (ink().some(g => g.left < b.left - 1 || g.right > b.right + 1)) faults.add('off its pill ' + name)
    }
    // A plain panel can hide a line without overlapping it with another word. So can a drawing, even one that lets presses through.
    const top = scrollY
    const solid = document.createElement('style')
    solid.textContent = '* { pointer-events: auto !important }'
    document.head.append(solid)
    for (const { name, r: first, e, again } of lines) {
      // Long help sheets scroll inside the dialog, independently of the page.
      if (e.closest('dialog[open]')) e.scrollIntoView({ block: 'center', behavior: 'instant' })
      const drawing = e.closest('svg')
      const y = top + first.top + first.height / 2
      // A sticky card moves less than the page, and the next card may slide over it later. Words are covered when none of these places on the way shows the whole line.
      const clear = () => {
        const r = again()
        return [0.1, 0.5, 0.9].every(part => {
          for (const cover of document.elementsFromPoint(r.left + r.width * part, r.top + r.height / 2)) {
            if (cover.contains(e)) return true
            // Lines and dots of the same map may cross a name. A tag from outside may not lie on it.
            if (drawing?.contains(cover)) continue
            const css = getComputedStyle(cover)
            const art = cover instanceof SVGGeometryElement && css.fill !== 'none' && !css.fill.startsWith('rgba(')
            if (cover.checkVisibility({ opacityProperty: true }) && (art || css.backgroundColor.startsWith('rgb(') || cover.matches('img, canvas'))) return false
          }
          return false // Nothing of the line is on the screen here.
        })
      }
      const seen = (root !== document.body || (y >= scrollY && y <= scrollY + innerHeight)) && clear()
      if (!seen && ![0.5, 0.3, 0.7, 0.15, 0.85].some(part => {
        scrollTo({ top: y - innerHeight * part, behavior: 'instant' })
        return clear()
      })) faults.add('covered ' + name)
    }
    solid.remove()
    scrollTo({ top, behavior: 'instant' })
    const controls = Array.from(root.querySelectorAll<HTMLElement>('button, a[href], input, select, textarea, summary, [role=button], [tabindex="0"]'))
      .filter(e => !e.closest('[inert]') && e.checkVisibility({ visibilityProperty: true }) && e.getBoundingClientRect().width)
    if (!controls.length) faults.add('no controls')
    const ruler = document.createElement('canvas').getContext('2d')!
    const boxes = controls.map(e => e.getBoundingClientRect())
    const label = (e: HTMLElement) => e.getAttribute('aria-label') || e.innerText.slice(0, 32) || e.tagName
    for (const [i, e] of controls.entries()) {
      const a = boxes[i]!
      if (a.left < -1 || a.right > innerWidth + 1) faults.add('outside ' + label(e))
      if (e.matches('button, a.button, a.toggle, summary, select') && a.height < 47.5) faults.add('short ' + label(e))
      if (e instanceof HTMLSelectElement && !e.checkVisibility({ opacityProperty: true })) {
        const copy = e.previousElementSibling
        if (!copy?.checkVisibility({ opacityProperty: true }) || copy.textContent !== e.selectedOptions[0]?.text)
          faults.add('missing value ' + label(e))
      }
      if (e instanceof HTMLSelectElement && e.checkVisibility({ opacityProperty: true })) {
        const style = getComputedStyle(e)
        const width = e.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)
        const value = e.selectedOptions[0]?.text ?? ''
        ruler.font = style.fontWeight + ' ' + style.fontSize + ' ' + style.fontFamily
        ruler.letterSpacing = style.letterSpacing === 'normal' ? '0px' : style.letterSpacing
        ruler.wordSpacing = style.wordSpacing === 'normal' ? '0px' : style.wordSpacing
        if (ruler.measureText(value).width > width + 1) faults.add('clipped option ' + value)
      }
      for (let j = 0; j < i; j++) {
        if (controls[j]!.contains(e) || e.contains(controls[j]!) || bar(e) !== bar(controls[j]!)) continue
        const b = boxes[j]!
        if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
            Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1)
          faults.add('overlap ' + label(e) + ' / ' + label(controls[j]!))
      }
      if (e.matches(':disabled')) continue
      if (matchMedia('(forced-colors: active)').matches) {
        e.focus({ preventScroll: true })
        const ring = getComputedStyle(e.closest('.hb-pick') ?? e)
        if (e !== document.activeElement || ring.outlineStyle === 'none' || parseFloat(ring.outlineWidth) < 2 ||
            ring.outlineColor === 'rgba(0, 0, 0, 0)' || ring.outlineColor === ring.backgroundColor)
          faults.add('missing focus ' + label(e))
      }
      e.scrollIntoView({ block: 'center', behavior: 'instant' })
      const b = e.getClientRects()[0]!
      if (!e.contains(document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2)))
        faults.add('unreachable ' + label(e))
    }
    return [...faults]
  })
}
