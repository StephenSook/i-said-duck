import { readFileSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'

const book = readFileSync(new URL('../docs/DESIGN.md', import.meta.url), 'utf8')
const colours = [...new Set(book.match(/#[\da-f]{6}/gi))]
const tokens = new Map(
  [...book.matchAll(/^\| ([^|]+) \| .(#[a-f0-9]{6}). \|/gm)].map((m) => [
    m[1]!.split(',')[0]!.toLowerCase().replaceAll(' ', '-'),
    m[2]!,
  ]),
)
const numbers = (s: string) => (s.match(/\d+(?:\.\d+)?/g) ?? []).map(Number)
const spaces = [0, ...numbers(book.match(/Spacing is .+/)![0])]
const radii = [...numbers(book.match(/Corners mean .+/)![0]), 999]
const minimum = numbers(book.match(/Smallest .+/)![0])[0]!
const times = new Map(
  [...book.matchAll(/^\| `(\w+)` \| ([\d.]+ .*?) \|/gm)].map((m) => [
    m[1]!,
    numbers(m[2]!.split(', to')[0]!).map((n) => n * 1000),
  ]),
)
const reveal = numbers(book.match(/The reveal: .+/)![0])
const marks = new Map(['dots', 'arrows', 'drawn', 'spot', 'words', 'next'].map((key, i) => [key, reveal[i]!]))
const hex = (s: string) =>
  s.length === 4 ? '#' + [...s.toLowerCase().slice(1)].map((c) => c + c).join('') : s.toLowerCase()
const rgb = (s: string) => [1, 3, 5].map((i) => parseInt(hex(s).slice(i, i + 2), 16))
function closest(s: string) {
  const distance = (c: string) => rgb(c).reduce((d, v, i) => d + (v - rgb(s)[i]!) ** 2, 0)
  return colours.toSorted((a, b) => distance(a) - distance(b))[0]!
}

export function inspect(path: string, source: string) {
  const errors: string[] = []
  const css = path.endsWith('.css')
  const clean = source
    .replace(/^\s*\/\/.*$/gm, (m) => (css ? m : m.replace(/[^\n]/g, ' ')))
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
  function report(pos: number, rule: string, value: string, wanted: string) {
    errors.push(path + ':' + clean.slice(0, pos).split('\n').length + ' ' + rule + ' ' + value + ', use ' + wanted)
  }
  function check(pos: number, rule: string, n: number, allowed: number[], unit = 'px') {
    if (allowed.includes(n)) return
    const near = allowed.reduce((a, b) => (Math.abs(n - a) <= Math.abs(n - b) ? a : b))
    report(pos, rule, n + unit, near + unit)
  }
  for (const m of clean.matchAll(/#[\da-f]{3,8}\b/gi)) {
    if (!colours.includes(hex(m[0]))) report(m.index, 'colour', m[0], closest(m[0]))
  }
  for (const m of clean.matchAll(/\b(?:rgba?|hsla?|oklch|oklab|hwb|lab|lch|color)\([^)]*\)/gi)) {
    const values = numbers(m[0])
    const colour =
      /^rgb/i.test(m[0]) && values.length >= 3
        ? '#' +
          values
            .slice(0, 3)
            .map((n) => Math.round(n).toString(16).padStart(2, '0'))
            .join('')
        : ''
    if (!colours.includes(colour) || (values[3] !== undefined && values[3] !== 1))
      report(m.index, 'colour', m[0], colour ? closest(colour) : 'a palette token')
  }
  for (const m of clean.matchAll(/--color-([\w-]+)\s*:\s*([^;}]+)/g)) {
    const expected = tokens.get(m[1]!)
    if (expected && expected !== hex(m[2]!.trim())) report(m.index, 'token', m[0], expected)
  }
  for (const m of clean.matchAll(
    /(?:\b(?:color|background(?:-color)?|fill|stroke|borderColor|backgroundColor)|--color-[\w-]+)\s*[:=]\s*['"]?([a-z]+)\b/gi,
  )) {
    if (
      !/^(rgba?|hsla?|oklch|oklab|hwb|lab|lch|color|inherit|initial|unset|none|white|currentcolor|transparent|url|var|no|linear|radial|conic)$/i.test(
        m[1]!,
      )
    )
      report(m.index, 'colour', m[1]!, 'a palette token')
  }
  for (const [rule, re] of [
    ['gradient', /[\w-]*gradient\(|bg-(?:gradient|linear|radial|conic)-/gi],
    ['blur', /\bblur(?:\(|-[\w[]+)|feGaussianBlur/g],
    ['shadow', /\b(?:drop-)?shadow-(?!none)[\w[]+/g],
  ] as const)
    for (const m of clean.matchAll(re)) report(m.index, rule, m[0], 'none')
  for (const m of clean.matchAll(/(?:box-?shadow|text-?shadow|drop-shadow)\s*[:(]\s*([^;}]+)/gi)) {
    for (const layer of m[1]!.split(/,(?![^(]*\))/)) {
      const sizes = numbers(layer.replace(/#[\da-f]+|(?:rgba?|var)\([^)]*\)/gi, ''))
      if (sizes[2]) report(m.index, 'shadow', layer, '0px blur')
    }
  }
  function dimension(pos: number, prop: string, n: number) {
    if (/font/i.test(prop)) {
      if (n < minimum) report(pos, 'body text', n + 'px', minimum + 'px')
    } else if (/radius|rounded/i.test(prop)) check(pos, 'radius', n, radii)
    else check(pos, 'spacing', n, spaces)
  }
  for (const m of clean.matchAll(
    /\b((?:padding|margin|gap|rowGap|columnGap|row-gap|column-gap|border[\w-]*radius|font-?size|font\b)[\w-]*)\s*:\s*([^;},]+)/gi,
  )) {
    const value = m[2]!
    for (const d of value.matchAll(/([\d.]+)(px|rem)\b/g))
      dimension(m.index, m[1]!, Number(d[1]) * (d[2] === 'rem' ? 16 : 1))
    if (/font/i.test(m[1]!)) {
      for (const d of value.matchAll(/([\d.]+)(em\b|%)/g))
        dimension(m.index, m[1]!, Number(d[1]) * (d[2] === 'em' ? 16 : 0.16))
    }
    if (!css && /^\s*\d+(\.\d+)?\s*$/.test(value)) dimension(m.index, m[1]!, Number(value))
  }
  if (!css) {
    for (const m of clean.matchAll(/\b(?:duration|delay)\s*:\s*([\d.]+)\b(?!ms|s)/gi))
      check(m.index, 'motion', Number(m[1]) * (Number(m[1]) < 10 ? 1000 : 1), [...times.values()].flat(), 'ms')
    for (const m of clean.matchAll(/\b(?:shadow|blur|rounded)(?=[\s"']|$)/g))
      if (m[0] === 'rounded') dimension(m.index, 'radius', 4)
      else report(m.index, m[0], m[0], 'none')
    for (const m of clean.matchAll(
      /(?<![\w-])(?:[mp][trblxyse]?|gap(?:-[xy])?|space-[xy])-(?:([\d.]+)|\[(\d+(?:\.\d+)?)(px|rem)\]|(px))(?=[^\w.]|$)/g,
    ))
      dimension(m.index, 'spacing', m[3] ? Number(m[2]) * (m[3] === 'rem' ? 16 : 1) : m[4] ? 1 : Number(m[1]) * 4)
    for (const m of clean.matchAll(/\brounded(?:-(?:[trbl]|tl|br|bl|tr))?-(\w+|\[[\d.]+px\])/g)) {
      const scale: Record<string, number> = {
        none: 0,
        xs: 2,
        sm: 4,
        md: 6,
        lg: 8,
        xl: 12,
        '2xl': 16,
        '3xl': 24,
        '4xl': 32,
        full: 999,
      }
      dimension(m.index, 'rounded', scale[m[1]!] ?? numbers(m[1]!)[0]!)
    }
    for (const m of clean.matchAll(/\btext-(xs|\[([\d.]+)(px|rem)\])/g))
      dimension(m.index, 'font', m[1] === 'xs' ? 12 : Number(m[2]) * (m[3] === 'rem' ? 16 : 1))
    for (const m of clean.matchAll(/\b(?:bg|text|fill|stroke|border|ring)-([a-z][\w-]*)/g)) {
      const name = m[1]!
      if (
        !tokens.has(name) &&
        !/^(?:left|right|center|base|sm|xs|lg|xl|inherit|transparent|current|none|balance|wrap|nowrap)$/.test(name)
      )
        report(m.index, 'colour', name, 'a palette token')
    }
    for (const block of clean.matchAll(/\bAT\s*=\s*\{([^}]+)\}/g))
      for (const m of block[1]!.matchAll(/(\w+):\s*([\d.]+)/g))
        if (marks.has(m[1]!)) check(block.index + m.index, 'motion ' + m[1], Number(m[2]), [marks.get(m[1]!)!], 's')
  }
  for (const m of clean.matchAll(
    /(?:animation|transition|duration|--[\w-]+)[\w-]*\s*:\s*([^;}]+)|\bduration-(\d+)/gi,
  )) {
    const context = clean.slice(0, m.index).split(/[{}]/).at(-2)?.trim() ?? ''
    const move = m[0].replaceAll(/var\([^)]+\)/g, '') + ' ' + (context.endsWith('.button') ? 'press' : context)
    const name = [...times.keys()].find((k) => new RegExp('\\b' + k + '\\b').test(move))
    const allowed = name ? times.get(name)! : [...times.values()].flat()
    const values = m[2]
      ? [Number(m[2])]
      : [...m[0].matchAll(/([\d.]+)(ms|s)\b/g)].map((t) => Number(t[1]) * (t[2] === 'ms' ? 1 : 1000))
    for (const n of values)
      if (n && !(n >= 4000 && n <= 8000 && (!name || name === 'idle'))) check(m.index, 'motion', n, allowed, 'ms')
  }
  return errors
}

export function unexpected(actual: string[], known: { issue: string; reason: string }[]) {
  const left = [...actual]
  for (const { issue, reason } of known) {
    const i = left.indexOf(issue)
    if (i < 0 || !reason.trim()) left.push('stale or unexplained exception ' + issue)
    else left.splice(i, 1)
  }
  return left
}

if (resolve(process.argv[1] ?? '') === import.meta.filename) {
  const files = readdirSync('web/src', { recursive: true, encoding: 'utf8' }).filter((p) => /\.(css|tsx?)$/.test(p))
  const issues = files.flatMap((p) => inspect('web/src/' + p, readFileSync('web/src/' + p, 'utf8')))
  const styles = files
    .filter((p) => p.endsWith('.css'))
    .map((p) => readFileSync('web/src/' + p, 'utf8'))
    .join('\n')
  for (const [name, colour] of tokens)
    if (name !== 'white' && !styles.includes('--color-' + name + ':'))
      issues.push('web/src/style.css:1 missing token --color-' + name + ', use ' + colour)
  const known = JSON.parse(readFileSync('scripts/look-known.json', 'utf8'))
  const errors = unexpected(issues, known.source)
  const config = readFileSync('web/playwright.config.ts', 'utf8')
  for (const project of Object.keys(known.browser))
    if (!config.includes("name: '" + project + "'")) errors.push('stale browser exceptions for ' + project)
  if (!files.length || errors.length) throw Error('Look check failed\n' + errors.join('\n'))
  console.log('Checked ' + files.length + ' source files, ' + issues.length + ' known issues')
}
