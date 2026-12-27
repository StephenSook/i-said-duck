import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'

it('keeps the motion times together and releases the menu on close', () => {
  const css = readFileSync(new URL('./frame.css', import.meta.url), 'utf8')
  const times = { open: 900, 'sheet-in': 400, 'sheet-out': 200, pop: 800, press: 120, hover: 400,
    'swing-in': 500, 'swing-out': 200, turn: 1000, throw: 1000, frame: 800, sweep: 700 }
  for (const [name, ms] of Object.entries(times)) expect(css.includes('--' + name + ': ' + ms + 'ms'), name).toBe(true)
  expect(css).toMatch(/\.menu:not\(\[open\]\)[^{]*\{[^}]*pointer-events: none/)
  const style = readFileSync(new URL('../style.css', import.meta.url), 'utf8')
  expect(style).toMatch(/\.reveal-part\[data-on="true"\][^{]*\{[^}]*var\(--sheet-in\)/)
  expect(style).not.toMatch(/scroll-behavior:\s*smooth/)
})
