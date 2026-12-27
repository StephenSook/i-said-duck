import { expect, it } from 'vitest'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { inspect, unexpected } from './check_look.ts'
import { budgets, excess, measure } from './check_size.ts'

const plants = [
  ['colour', '#ff0000'],
  ['colour', 'background: rgb(10,11,12)'],
  ['motion', 'duration: 0.33'],
  ['motion', '.button { transition: scale 0.4s }'],
  ['spacing', 'style={{ padding: 15 }}'],
  ['radius', 'style={{ borderRadius: 6 }}'],
  ['token', '--color-sun: #ffffff'],
  ['spacing', 'padding: 13px'],
  ['radius', 'border-radius: 9px'],
  ['gradient', 'linear-gradient(red, blue)'],
  ['blur', 'filter: blur(1px)'],
  ['shadow', 'box-shadow: 0 0 5px #fff'],
  ['body text', 'font-size: .8rem'],
  ['motion', 'animation: open 400ms'],
  ['motion', 'const AT = { next: 2.5 }'],
  ['spacing', 'className="p-7"'],
  ['colour', 'className="bg-red-500"'],
  ['radius', 'className="rounded-lg"'],
  ['body text', 'className="text-xs"'],
]
it.each(plants)('rejects %s in %s', (rule, value) => {
  expect(inspect('plant.tsx', '\n' + value).join('\n')).toContain('plant.tsx:2 ' + rule + ' ')
})
it('rejects stale exceptions and new instances', () => {
  const entry = { issue: 'fault', reason: 'existing' }
  expect(unexpected([], [entry])).toEqual(['stale or unexplained exception fault'])
  expect(unexpected(['fault', 'fault'], [entry])).toEqual(['fault'])
})
it('allows the full pill, hard edge, shorthand white and legal motion', () => {
  expect(inspect('ok.css', 'border-radius:999px; box-shadow: inset 0 0 0 3px #fff; animation: open .9s')).toEqual([])
})
it.each(Object.keys(budgets) as (keyof typeof budgets)[])('rejects excess %s', (key) => {
  expect(excess({ ...budgets, [key]: budgets[key] + 1 })).toEqual([expect.stringContaining(key + ' ')])
})
it('counts an independent preload only in first-load scripts and total', () => {
  const dir = mkdtempSync(join(tmpdir(), 'look-'))
  try {
    const html = '<link rel="modulepreload" href="/prefetch.js">'
    writeFileSync(join(dir, 'index.html'), html)
    writeFileSync(join(dir, 'prefetch.js'), 'export const value = 42')
    const result = measure(dir)
    expect(result.critical).toBe(gzipSync(html).length)
    expect(result.scripts).toBeGreaterThan(0)
    expect(result.total).toBe(result.critical + result.scripts)
  } finally {
    rmSync(dir, { recursive: true })
  }
})
it('follows static imports, cycles, preloads and styles once, excluding lazy code', () => {
  const dir = mkdtempSync(join(tmpdir(), 'look-'))
  try {
    const files = {
      'index.html':
        '<link rel="stylesheet" href="a.css"><script src="/a.js"></script><link rel="modulepreload" href="b.js">',
      'a.css': '@import "b.css";',
      'b.css': 'body{background:url(img.png)} @font-face{src:url(font.woff2)}',
      'a.js': 'import"./b.js";import("./lazy.js")',
      'b.js': 'export * from "./c.js"',
      'c.js': 'import "./a.js"',
      'font.woff2': '12345',
      'img.png': '123',
    }
    for (const [name, value] of Object.entries(files)) writeFileSync(join(dir, name), value)
    const size = (...names: (keyof typeof files)[]) => names.reduce((s, k) => s + gzipSync(files[k]).length, 0)
    const scripts = size('a.js', 'b.js', 'c.js')
    const critical = scripts + size('index.html', 'a.css', 'b.css')
    expect(measure(dir)).toEqual({ critical, scripts, fonts: 5, total: critical + 8 })
  } finally {
    rmSync(dir, { recursive: true })
  }
})
