import type { Locator, Page } from '@playwright/test'
import { setTimeout as wait } from 'node:timers/promises'
import { checkText, stroke, type Point } from './timing.ts'

// Keep the pointer out of the app's root, tab order, hit testing and layout.
export async function hand(page: Page) {
  const cdp = await page.context().newCDPSession(page)
  const touch = await page.evaluate(() => navigator.maxTouchPoints > 0)
  const pointer = await page.evaluateHandle(() => {
    const dot = document.createElement('div')
    dot.dataset.testid = 'film-pointer'
    dot.setAttribute('aria-hidden', 'true')
    dot.style.cssText = 'position:fixed;left:-10px;top:-10px;width:20px;height:20px;box-sizing:border-box;pointer-events:none;z-index:2147483647;border-radius:50%;border:3px solid white;background:#ff5a36aa;box-shadow:0 0 0 2px #0a1a33;transform:translate(32px,32px)'
    document.body.append(dot)
    addEventListener('pointermove', e => { dot.style.transform = `translate(${e.clientX}px,${e.clientY}px)` }, true)
    addEventListener('pointerdown', () => { dot.style.borderWidth = '6px' }, true)
    addEventListener('pointerup', () => { dot.style.borderWidth = '3px' }, true)
    return dot
  })

  function glide(point: Point) {
    return pointer.evaluate((dot, p) => {
      const animation = dot.animate([{ transform: getComputedStyle(dot).transform },
        { transform: `translate(${p.x}px,${p.y}px)` }], { duration: 360, easing: 'ease-in-out', fill: 'forwards' })
      return animation.finished.then(() => { animation.commitStyles(); animation.cancel() })
    }, point)
  }

  async function aim(target: Locator) {
    await target.scrollIntoViewIfNeeded()
    const box = await target.boundingBox()
    if (!box) throw Error('Cannot see ' + target)
    await glide({ x: box.x + box.width / 2, y: box.y + box.height / 2 })
  }

  async function press(target: Locator) {
    await aim(target)
    if (touch) await target.tap()
    else await target.click({ delay: 100 })
  }

  async function draw(seat: number, again: boolean) {
    const map = page.getByRole('img', { name: /Drag from your dot/i })
    await map.scrollIntoViewIfNeeded()
    const you = map.getByText('You', { exact: true })
    // A displaced label has a short line back to the actual starting dot.
    const start = await you.evaluate(e => {
      const label = e as unknown as SVGTextElement
      const marker = label.parentElement!.querySelector('circle')
      const x = marker?.cx.baseVal.value ?? label.x.baseVal.getItem(0).value
      const y = marker?.cy.baseVal.value ?? label.y.baseVal.getItem(0).value - parseFloat(getComputedStyle(label).fontSize) * 0.36
      const m = label.getScreenCTM()!
      const p = new DOMPoint(x, y).matrixTransform(m)
      return { x: p.x, y: p.y, scale: m.a }
    })
    const path = stroke(start, seat, again)
    await glide(start)
    const finger = (type: 'touchStart' | 'touchMove' | 'touchEnd', p?: Point) =>
      cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p.x, y: p.y, id: 1 }] : [] })
    if (touch) await finger('touchStart', start)
    else { await page.mouse.move(start.x, start.y); await page.mouse.down() }
    const began = performance.now()
    for (const point of path.slice(1)) {
      await wait(Math.max(0, began + point.ms - performance.now()))
      if (touch) await finger('touchMove', point)
      else await page.mouse.move(point.x, point.y)
    }
    if (touch) await finger('touchEnd')
    else await page.mouse.up()
  }
  return { page, cdp, press, aim, draw, park: () => glide({ x: 32, y: 32 }) }
}
export type Hand = Awaited<ReturnType<typeof hand>>

export async function snapshot(page: Page) {
  const frame = await page.evaluate(() => {
    const at = Date.now()
    const words: string[] = []
    const visible = (r: DOMRect) => r.width > 1 && r.height > 1 && r.right > 0 && r.bottom > 0 && r.left < innerWidth && r.top < innerHeight
    const nodes = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT)
    const range = new Range()
    for (let node = nodes.nextNode(); node; node = nodes.nextNode()) {
      const field = node instanceof HTMLTextAreaElement || node instanceof HTMLSelectElement || node instanceof HTMLInputElement ? node : null
      const el = field ?? node.parentElement
      if (!el || (!field && (!node.nodeValue?.trim() || el.closest('textarea,select,script,style,title,desc')))) continue
      if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) || !visible(el.getBoundingClientRect())) continue
      if (field) {
        if (field instanceof HTMLSelectElement) words.push(field.selectedOptions[0]?.text ?? '')
        else if (field.type === 'text' || field.type === 'textarea') words.push(field.value || field.placeholder)
      } else {
        range.selectNodeContents(node)
        if ([...range.getClientRects()].some(visible)) words.push(node.nodeValue!.trim())
      }
    }
    const text = document.body.innerText
    return { at, words: words.join(' ').replace(/\s+/g, ' ').trim(), madeUp: /made[- ]up/i.test(text), text }
  })
  checkText(frame.text)
  checkText(frame.words)
  return frame
}

/** Scrolls at one slow speed, to the end of the page or for as many pixels as asked. */
export async function scrollDown(page: Page, far = Infinity) {
  await page.evaluate(async far => {
    const start = performance.now()
    const from = scrollY
    const end = document.documentElement.scrollHeight - innerHeight
    const bottom = Math.min(end, from + (far ?? Infinity))
    if (bottom <= from) throw Error('Nothing to scroll')
    await new Promise<void>(resolve => {
      function scroll(now: number) {
        const top = Math.min(bottom, from + (now - start) * 0.22)
        scrollTo({ top, behavior: 'instant' })
        if (top < bottom) requestAnimationFrame(scroll)
        else resolve()
      }
      requestAnimationFrame(scroll)
    })
    if (scrollY < bottom - 1) throw Error('The scroll stopped early')
  }, Number.isFinite(far) ? far : null)
}
