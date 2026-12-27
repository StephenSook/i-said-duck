import { expect, it } from 'vitest'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { blind, drawing, inspect, unexpected } from './check_look.ts'
import { budgets, excess, laptopLimit, measure, phoneLimit } from './check_size.ts'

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
  ['colour', 'color: tomato'],
  ['colour', "url(data:image/svg+xml,stroke='%23ff0000')"],
  ['motion', 'transition: scale 330ms linear 200ms'],
]
it.each(plants)('rejects %s in %s', (rule, value) => {
  expect(inspect('plant.tsx', '\n' + value).join('\n')).toContain('plant.tsx:2 ' + rule + ' ')
})
it.each(['border-solid', 'border-dashed', 'border-dotted', 'border-t-2', 'border-b', 'border-collapse', 'text-ellipsis', 'text-clip', 'text-pretty', 'text-start', 'text-justify', 'bg-cover', 'bg-no-repeat', 'bg-center', 'ring-inset', 'border-ink', 'border-t-ink', 'bg-pale-sun', 'text-white'])('knows that %s is no wrong colour', (name) => {
  expect(inspect('ok.tsx', `className="${name}"`)).toEqual([])
})
it.each(['border-red-500', 'border-t-red-500', 'border-tomato', 'text-gray-400', 'text-dashed', 'bg-solid', 'ring-blue-500', 'fill-slate-900', 'stroke-red-500', 'bg-brand'])('still rejects %s', (name) => {
  expect(inspect('plant.tsx', `className="${name}"`)).toEqual([expect.stringMatching(/^plant.tsx:1 colour /)])
})
it('knows the event a window sends when it loses the focus from the class with the same name', () => {
  expect(inspect('ok.tsx', "window.addEventListener('blur', stop); window.removeEventListener('blur', stop)")).toEqual([])
  expect(inspect('plant.tsx', `className="blur"`)).toEqual([expect.stringMatching(/ blur /)])
})
it('reads both time limits from the rule book', () => expect([phoneLimit, laptopLimit]).toEqual([2500, 1000]))
it('reads every part of a value in a style sheet', () => {
  expect(inspect('plant.css', 'padding: clamp(8px, 2vw, 13px)')).toEqual(['plant.css:1 spacing 13px, use 12px'])
})
it('leaves a wait before a move, a type and a variable alone', () => {
  expect(inspect('ok.css', 'transition: scale 200ms linear 130ms; animation-delay: 2.4s')).toEqual([])
  expect(inspect('ok.ts', 'const paint = (color: string) => ({ fill: color, stroke: faded })')).toEqual([])
})
it('rejects stale exceptions, unexplained ones and new faults, wherever the line has moved to', () => {
  const entry = { issue: 'a.css spacing 13px, use 12px', reason: 'a reason' }
  const at = (line: number) => `a.css:${line} spacing 13px, use 12px`
  expect(unexpected([at(7)], [entry])).toEqual([])
  expect(unexpected([], [entry])).toEqual(['stale exception ' + entry.issue])
  expect(unexpected([at(7), at(9)], [entry])).toEqual([at(9)])
  expect(unexpected([at(7), at(9)], [{ ...entry, times: 2 }])).toEqual([])
  expect(unexpected([at(7)], [{ ...entry, reason: ' ' }])).toEqual(['unexplained exception ' + entry.issue])
})
it('fails when it looked at nothing', () => {
  const looked = { colours: 0, sizes: 0, times: 0 }
  inspect('empty.css', '', looked)
  expect(blind(looked)).toEqual(['looked at no colours', 'looked at no sizes', 'looked at no times'])
  inspect('a.css', 'color: #fff; padding: 4px; transition: scale 120ms', looked)
  expect(blind(looked)).toEqual([])
})
it('allows the full pill, hard edge, shorthand white and legal motion', () => {
  expect(inspect('ok.css', 'border-radius:999px; box-shadow: inset 0 0 0 3px #fff; animation: open .9s')).toEqual([])
})
it.each(Object.keys(budgets) as (keyof typeof budgets)[])('rejects excess %s', (key) => {
  expect(excess({ ...budgets, [key]: budgets[key] + 1 })).toEqual([expect.stringContaining(key + ' ')])
  expect(excess(budgets)).toEqual([])
})

function built(files: Record<string, string>) {
  const dir = mkdtempSync(join(tmpdir(), 'look-'))
  try {
    for (const [name, value] of Object.entries(files)) writeFileSync(join(dir, name), value)
    return measure(dir)
  } finally {
    rmSync(dir, { recursive: true })
  }
}
const FACE = '@font-face{src:url(font.woff2);font-display:swap}'
const FILES = {
  'index.html': '<link rel="stylesheet" href="a.css"><script src="/a.js"></script><link rel="modulepreload" href="hint.js">',
  'a.css': '@import "b.css";',
  'b.css': 'body{background:url(img.png)}' + FACE,
  'a.js': 'const __vite__mapDeps=(i,m=__vite__mapDeps,d=(m.f||(m.f=["first.js","first.css","other.js"])))=>i.map(i=>d[i]);import"./b.js";const p={"/":q(()=>w(()=>import(`./first.js`),__vite__mapDeps([0,1]))),"/other":q(()=>import(`./other.js`))}',
  'b.js': 'export * from "./c.js"',
  'c.js': 'import "./a.js"',
  'first.js': 'import "./c.js"',
  'first.css': 'p{margin:0}',
  'other.js': 'export const other = "another page"',
  'hint.js': 'export const hint = "nothing needs this"',
  'font.woff2': '12345',
  'img.png': '123',
}
it('counts the entry, its imports and the first page with its styles, once, and no other page', () => {
  const needed = ['index.html', 'a.css', 'b.css', 'a.js', 'b.js', 'c.js', 'first.js', 'first.css'] as const
  const result = built(FILES)
  expect(result.faults).toEqual([])
  expect(result.critical).toBe(needed.reduce((sum, name) => sum + gzipSync(FILES[name]).length, 0))
  expect(result.fonts).toBe(5)
  expect(result.files.toSorted()).toEqual([...needed, 'font.woff2'].map((name) => '/' + name).toSorted())
})
it('fails when it cannot find the first page, so a small number is never a wrong number', () => {
  expect(built({ ...FILES, 'a.js': 'import"./b.js"' }).faults).toEqual([expect.stringContaining('first page was not found')])
})
it('fails when a font could hold the words or the button back', () => {
  expect(built({ ...FILES, 'b.css': FACE.replace('swap', 'block') }).faults).toEqual([expect.stringContaining('hides its words')])
  const early = '<link rel="preload" as="font" href="/font.woff2" crossorigin>'
  expect(built({ ...FILES, 'index.html': early + FILES['index.html'] }).faults).toEqual([expect.stringContaining('asked for before the button')])
})

it('lets a drawing use skin tones and keeps a page from them', () => {
  expect(drawing('art/drawn/one.ts', "fill='#d08a55' stroke='#fff'")).toEqual([])
  expect(inspect('page.css', 'a { color: #d08a55 }').join()).toContain('colour #d08a55')
  expect(drawing('art/drawn/one.ts', "fill='#d08a56'").join()).toContain('colour #d08a56')
  expect(drawing('art/scenes/one.svg', '<radialGradient id="a"/>').join()).toContain('drawing radialGradient')
})
