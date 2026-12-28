// Holds the source of the website to the numbers in docs/DESIGN.md: colours, spacing, corners, text size and time.
// The rules are read from that file, so there is one rulebook and not two. What is left out on purpose is in
// look-known.json, with a reason for each. A reason for something that is gone is a fault too.
import { readFileSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'

const book = readFileSync(new URL('../docs/DESIGN.md', import.meta.url), 'utf8')
// Skin and hair have tones of their own. They are for the printed drawings, and a page may not use them.
const toneLine = book.match(/^- Skin, hair and cloth tones only .+$/m)![0]
export const tones = [...new Set(toneLine.match(/#[\da-f]{6}/gi))]
export const colours = [...new Set(book.replace(toneLine, '').match(/#[\da-f]{6}/gi))]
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
const hex = (raw: string) => {
  const s = raw.toLowerCase().replace('%23', '#')
  return s.length === 4 ? '#' + [...s.slice(1)].map((c) => c + c).join('') : s
}
// Names a browser knows as a colour. A word after "color:" in a script is often a type or a variable.
const NAMED = new Set(
  (
    'aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue blueviolet brown burlywood cadetblue chartreuse chocolate coral cornflowerblue cornsilk crimson cyan darkblue darkcyan darkgoldenrod darkgray darkgreen darkgrey darkkhaki darkmagenta darkolivegreen darkorange darkorchid darkred darksalmon darkseagreen darkslateblue darkslategray darkslategrey darkturquoise darkviolet deeppink deepskyblue dimgray dimgrey dodgerblue firebrick floralwhite forestgreen fuchsia gainsboro ghostwhite gold goldenrod gray green greenyellow grey honeydew hotpink indianred indigo ivory khaki lavender lavenderblush lawngreen lemonchiffon lightblue lightcoral lightcyan lightgoldenrodyellow lightgray lightgreen lightgrey lightpink lightsalmon lightseagreen lightskyblue lightslategray lightslategrey lightsteelblue lightyellow lime limegreen linen magenta maroon mediumaquamarine mediumblue mediumorchid mediumpurple mediumseagreen mediumslateblue mediumspringgreen mediumturquoise mediumvioletred midnightblue mintcream mistyrose moccasin navajowhite navy oldlace olive olivedrab orange orangered orchid palegoldenrod palegreen paleturquoise palevioletred papayawhip peachpuff peru pink plum powderblue purple rebeccapurple red rosybrown royalblue saddlebrown salmon sandybrown seagreen seashell sienna silver skyblue slateblue slategray slategrey snow springgreen steelblue tan teal thistle tomato turquoise violet wheat whitesmoke yellow yellowgreen'
  ).split(' '),
)
const rgb = (s: string) => [1, 3, 5].map((i) => parseInt(hex(s).slice(i, i + 2), 16))
function closest(s: string) {
  const distance = (c: string) => rgb(c).reduce((d, v, i) => d + (v - rgb(s)[i]!) ** 2, 0)
  return colours.toSorted((a, b) => distance(a) - distance(b))[0]!
}

/** Classes that begin like a colour and set something else. Any other word after the dash is a colour, or a class that does nothing. */
const plain: Record<string, RegExp> = {
  bg: /^(?:auto|cover|contain|fixed|local|scroll|(?:no-)?repeat(?:-[xy]|-round|-space)?|center|(?:top|bottom)(?:-left|-right)?|left|right|clip-(?:border|padding|content|text)|origin-(?:border|padding|content))$/,
  text: /^(?:left|right|center|justify|start|end|xs|sm|base|lg|xl|wrap|nowrap|balance|pretty|ellipsis|clip)$/,
  border: /^(?:solid|dashed|dotted|double|hidden|collapse|separate)$/,
  ring: /^inset$/,
  fill: /^$/,
  stroke: /^$/,
}

export type Looked = { colours: number; sizes: number; times: number }
export function inspect(path: string, source: string, looked: Looked = { colours: 0, sizes: 0, times: 0 }) {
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
  for (const m of clean.matchAll(/(?:#|%23)[\da-f]{3,8}\b/gi)) {
    looked.colours++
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
    looked.colours++
    if (NAMED.has(m[1]!.toLowerCase())) report(m.index, 'colour', m[1]!, 'a palette token')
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
    looked.sizes++
    if (/font/i.test(prop)) {
      if (n < minimum) report(pos, 'body text', n + 'px', minimum + 'px')
    } else if (/radius|rounded/i.test(prop)) check(pos, 'radius', n, radii)
    else check(pos, 'spacing', n, spaces)
  }
  function lengths(pos: number, prop: string, value: string) {
    const before = errors.length
    for (const d of value.matchAll(/([\d.]+)(px|rem|em)\b/g)) {
      dimension(pos, prop, Number(d[1]) * (d[2] === 'px' ? 1 : 16))
    }
    // In a clamp with a bad endpoint, report the endpoint first.
    if (before !== errors.length || /font|radius/i.test(prop)) return
    for (const [unit] of value.matchAll(/[\d.]+(?:[sld]?v(?:w|h|min|max)|cq[whib]|%|ch)/g)) {
      looked.sizes++
      report(pos, 'spacing', unit, 'a spacing step')
    }
  }
  // A quoted inline style can contain commas. A bare number in React is in pixels.
  const sized = css
    ? /\b((?:padding|margin|gap|row-gap|column-gap|border[\w-]*radius|font-size|font\b)[\w-]*)\s*:\s*([^;}]+)/gi
    : /\b((?:padding|margin|gap|rowGap|columnGap|border[\w-]*radius|font-?size|font\b)[\w-]*)['"]?\s*:\s*("[^"]*"|'[^']*'|`[^`]*`|[^;},]+)/gi
  const gutters = new Set<string>()
  for (const m of clean.matchAll(sized)) {
    const value = m[2]!
    lengths(m.index, m[1]!, value)
    if (/font/i.test(m[1]!)) {
      for (const d of value.matchAll(/([\d.]+)%/g)) dimension(m.index, m[1]!, Number(d[1]) * 0.16)
    } else if (css && !/radius/i.test(m[1]!)) {
      for (const [, name] of value.matchAll(/var\(\s*(--[\w-]+)/g)) {
        if (value.includes('calc(') && /^--(disc|figure|fig|xl)$/.test(name!)) continue // Centre the drawing by a fraction of its size.
        gutters.add(name!)
      }
    }
    if (!css && /^\s*-?[\d.]+\s*$/.test(value)) dimension(m.index, m[1]!, Math.abs(Number(value)))
  }
  for (const m of clean.matchAll(/(--[\w-]+)\s*:\s*([^;}]+)/g))
    if (gutters.has(m[1]!)) lengths(m.index, 'spacing', m[2]!)
  // Tailwind also accepts negative margins and several values inside one pair of brackets.
  for (const m of clean.matchAll(
    /(?<![\w-])-?(?:[mp][trblxyse]?|gap(?:-[xy])?|space-[xy])-(?:([\d.]+)|\[([^\]]+)\]|(px))(?=[^\w.]|$)/g,
  )) {
    if (m[2]) lengths(m.index, 'spacing', m[2].replaceAll('_', ' '))
    else dimension(m.index, 'spacing', m[3] ? 1 : Number(m[1]) * 4)
  }
  if (!css) {
    for (const m of clean.matchAll(/\bduration\s*:\s*([\d.]+)\b(?!ms|s)/gi)) {
      looked.times++
      check(m.index, 'motion', Number(m[1]) * (Number(m[1]) < 10 ? 1000 : 1), [...times.values()].flat(), 'ms')
    }
    for (const m of clean.matchAll(/(?<!EventListener\(')\b(?:shadow|blur|rounded)(?=[\s"']|$)/g))
      if (m[0] === 'rounded') dimension(m.index, 'radius', 4)
      else report(m.index, m[0], m[0], 'none')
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
    for (const m of clean.matchAll(/\b(bg|text|fill|stroke|border|ring)-([a-z][\w-]*)/g)) {
      const kind = m[1]!
      // border-t-ink colours one side, and border-t-2 makes it thick.
      const name = kind === 'border' ? m[2]!.replace(/^[xytrblse](?:-|$)/, '') : m[2]!
      if (name && !/^\d+$/.test(name) && !tokens.has(name) && !plain[kind]!.test(name) && !/^(?:inherit|transparent|current|none)$/.test(name))
        report(m.index, 'colour', name, 'a palette token')
    }
    for (const block of clean.matchAll(/\bAT\s*=\s*\{([^}]+)\}/g))
      for (const m of block[1]!.matchAll(/(\w+):\s*([\d.]+)/g))
        if (marks.has(m[1]!)) check(block.index + m.index, 'motion ' + m[1], Number(m[2]), [marks.get(m[1]!)!], 's')
  }
  // The table says how long a move takes. How long it waits first is not a move, so a delay is left out.
  for (const m of clean.matchAll(
    /(?:animation|transition|duration|--[\w-]+)[\w-]*\s*:\s*([^;}]+)|\bduration-(\d+)/gi,
  )) {
    if (/^[\w-]*delay/i.test(m[0])) continue
    const context = (clean.slice(0, m.index).split(/[{}]/).at(-2)?.trim() ?? '').replace(/\[[^\]]*\]/g, '')
    const move = m[0].replaceAll(/var\([^)]+\)/g, '') + ' ' + (context.endsWith('.button') ? 'press' : context)
    const name = [...times.keys()].find((k) => new RegExp('\\b' + k + '\\b').test(move))
    const allowed = name ? times.get(name)! : [...times.values()].flat()
    const values = m[2]
      ? [Number(m[2])]
      : m[1]!.split(',').flatMap((layer) => {
          const first = /(?<![\w.])([\d.]+)(ms|s)\b/.exec(layer)
          return first ? [Number(first[1]) * (first[2] === 'ms' ? 1 : 1000)] : []
        })
    looked.times += values.length
    for (const n of values)
      if (n && !(n >= 4000 && n <= 8000 && (!name || name === 'idle'))) check(m.index, 'motion', n, allowed, 'ms')
  }
  return errors
}

export type Known = { issue: string; reason: string; times?: number }
/** What is left after the known issues, each used as often as it says. A known issue that is not there any more is left over too. */
export function unexpected(actual: string[], known: Known[]) {
  const left = [...actual]
  for (const { issue, reason, times = 1 } of known) {
    if (!reason.trim()) left.push('unexplained exception ' + issue)
    for (let n = 0; n < times; n++) {
      // A line number changes with every edit above it, so an exception names the file and the value only.
      const i = left.findIndex((found) => found.replace(/^(\S+?):\d+ /, '$1 ') === issue)
      if (i < 0) left.push('stale exception ' + issue)
      else left.splice(i, 1)
    }
  }
  return left
}
/** A printed drawing is shapes only. `pnpm check:art` proves it matches its source, so here only its colours are checked. */
export function drawing(path: string, source: string, looked: Looked = { colours: 0, sizes: 0, times: 0 }) {
  const allowed = new Set([...colours, ...tones])
  return source.split('\n').flatMap((line, i) => [
    ...[...line.matchAll(/#[\da-f]{3,8}\b/gi)].flatMap(([raw]) => {
      looked.colours++
      return allowed.has(hex(raw)) ? [] : [`${path}:${i + 1} colour ${raw}, use a colour or tone from docs/DESIGN.md`]
    }),
    ...[...line.matchAll(/<(linearGradient|radialGradient|filter)\b/g)].map((m) => `${path}:${i + 1} drawing ${m[1]}, use a flat shape`),
  ])
}
const printed = (path: string) => /^web\/src\/art\/(drawn\/.+\.ts|scenes\/.+\.svg)$/.test(path)
/** A check that looked at nothing says "no faults" in the same words as one that looked at everything. */
export function blind(looked: Looked) {
  return (Object.keys(looked) as (keyof Looked)[]).filter((kind) => !looked[kind]).map((kind) => 'looked at no ' + kind)
}

if (resolve(process.argv[1] ?? '') === import.meta.filename) {
  const looked = { colours: 0, sizes: 0, times: 0 }
  // Tests are not part of the site.
  const files = readdirSync('web/src', { recursive: true, encoding: 'utf8' })
    .filter((p) => /\.(css|tsx?|svg)$/.test(p) && !/\.test\.tsx?$/.test(p))
    .map((p) => 'web/src/' + p.replaceAll('\\', '/'))
  const issues = files.flatMap((p) => (printed(p) ? drawing : inspect)(p, readFileSync(p, 'utf8'), looked))
  const styles = files
    .filter((p) => p.endsWith('.css'))
    .map((p) => readFileSync(p, 'utf8'))
    .join('\n')
  for (const [name, colour] of tokens)
    if (name !== 'white' && !styles.includes('--color-' + name + ':'))
      issues.push('web/src/style.css:1 missing token --color-' + name + ', use ' + colour)
  const known = JSON.parse(readFileSync('scripts/look-known.json', 'utf8')) as { source: Known[] }
  const errors = [...unexpected(issues, known.source), ...blind(looked)]
  if (errors.length) throw Error('Look check failed\n' + errors.join('\n'))
  console.log(
    `look ok: ${files.length} files, ${looked.colours} colours, ${looked.sizes} sizes and ${looked.times} times, ${issues.length} on the list of exceptions`,
  )
}
