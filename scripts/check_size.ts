// How much the first page sends before its button works, in compressed bytes, read from the built site.
// The page itself is a file of its own, asked for by the entry script. Counting the entry alone would leave it out.
// web/e2e/look-rules.spec.ts opens the same build in a browser and checks that this list is the real one.
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { gzipSync } from 'node:zlib'
import ts from 'typescript'

const book = readFileSync(new URL('../docs/DESIGN.md', import.meta.url), 'utf8')
function limit(label: string, unit: string) {
  const row = book.split('\n').find((line) => line.startsWith('| ' + label))
  const value = Number(row?.split('|')[2]?.trim().split(' ')[0])
  if (!value || !row?.includes(' ' + unit)) throw Error('Missing limit for ' + label)
  return unit === 'ms' ? value : unit === '%' ? value / 100 : value * 1000
}
export const budgets = {
  critical: limit('Sent before the first button works', 'KB'),
  fonts: limit('Fonts', 'KB'),
  scripts: limit('All scripts on first load', 'KB'),
  total: limit('Everything on first load', 'KB'),
}
export const phoneLimit = limit('First button, slow phone', 's')
export const laptopLimit = limit('First button, laptop', 's')
export const lcpLimit = limit('Largest picture or text, slow phone', 's')
export const frameLimit = limit('Animation frame limit', 'ms')
export const frameShareLimit = limit('Frames above animation frame limit', '%')
export const longestFrameLimit = limit('Longest animation frame', 'ms')

const isScript = (path: string) => /\.m?js$/i.test(path)
const isText = (path: string) => /\.(m?js|css|html)$/i.test(path)
const isFont = (path: string) => /\.(woff2?|ttf|otf)$/i.test(path)

/** The bytes of one built file as they travel. Fonts and photos are compressed already. */
export function weigh(dir: string, path: string) {
  const data = readFileSync(join(dir, path))
  return isText(path) || /\.(svg|json)$/i.test(path) ? gzipSync(data).length : data.length
}
export function add(dir: string, paths: Iterable<string>) {
  const bytes = { critical: 0, fonts: 0, scripts: 0, total: 0 }
  for (const path of new Set(paths)) {
    const size = weigh(dir, path)
    bytes.total += size
    if (isText(path)) bytes.critical += size
    if (isScript(path)) bytes.scripts += size
    if (isFont(path)) bytes.fonts += size
  }
  return bytes
}

/** The files the page at "/" cannot start without: everything imported at once, and the page's own file. */
function pageFiles(file: ts.SourceFile, code: string, drawing: boolean): string[] {
  const found: string[] = []
  const list = /m\.f=\[([^\]]*)\]/.exec(code)?.[1]
  const preloads = list ? (JSON.parse('[' + list + ']') as string[]) : []
  const inside = (node: ts.Node): void => {
    if (ts.isCallExpression(node)) {
      const [first] = node.arguments
      if (node.expression.kind === ts.SyntaxKind.ImportKeyword && first && ts.isStringLiteralLike(first)) found.push(first.text)
      if (node.expression.getText(file) === '__vite__mapDeps' && first && ts.isArrayLiteralExpression(first))
        for (const at of first.elements) found.push('/' + preloads[Number(at.getText(file))]!)
    }
    ts.forEachChild(node, inside)
  }
  const look = (node: ts.Node): void => {
    if (ts.isPropertyAssignment(node) && ts.isStringLiteralLike(node.name) && node.name.text === '/') inside(node.initializer)
    // Vite lists the scripts and styles for each dynamic import, starting with the requested script.
    if (drawing && ts.isCallExpression(node) && node.expression.getText(file) === '__vite__mapDeps') {
      const indices = node.arguments[0]
      const first = indices && ts.isArrayLiteralExpression(indices) && indices.elements[0]
      if (first && /\/Steps-.*\.js$/.test(preloads[Number(first.getText(file))] ?? '')) inside(node)
    }
    ts.forEachChild(node, look)
  }
  look(file)
  return found
}

export function measure(dir: string, drawing = false) {
  const seen = new Set<string>()
  const faults: string[] = []
  let pages = 0
  function visit(url: string, parent: string) {
    if (/^(data:|#|blob:)/.test(url)) return
    const ref = new URL(url, 'https://build.invalid' + parent)
    if (ref.origin !== 'https://build.invalid') throw Error('Unmeasured external file ' + url)
    const path = decodeURIComponent(ref.pathname)
    if (seen.has(path) || !(isText(path) || isFont(path))) return
    seen.add(path)
    if (isFont(path)) return
    const source = readFileSync(join(dir, path), 'utf8')
    const follow = (link: string) => visit(link, path)
    if (isScript(path)) {
      const file = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, false, ts.ScriptKind.JS)
      for (const item of file.statements)
        if ((ts.isExportDeclaration(item) || ts.isImportDeclaration(item)) && item.moduleSpecifier && ts.isStringLiteralLike(item.moduleSpecifier))
          follow(item.moduleSpecifier.text)
      const own = pageFiles(file, source, drawing)
      pages += own.length
      own.forEach(follow)
    }
    if (path.endsWith('.html'))
      for (const [tag] of source.replace(/<!--[\s\S]*?-->/g, '').matchAll(/<(?:script|link)\b[^>]*>/gi)) {
        const file = /\s(?:src|href)\s*=\s*["']?([^"'\s>]+)/i.exec(tag)?.[1]
        if (!file) continue
        if (/\bpreload\b/i.test(tag) && isFont(file)) faults.push('a font is asked for before the button: ' + file)
        // A hint alone is not a need. When something needs the file, it is found there.
        if (/^<script/i.test(tag) || /\bstylesheet\b/i.test(tag)) follow(file)
      }
    if (path.endsWith('.css')) {
      for (const [face] of source.matchAll(/@font-face\s*\{[^}]*\}/gi))
        if (!/font-display:\s*(swap|fallback|optional)/i.test(face)) faults.push('a font hides its words until it arrives: ' + face.slice(0, 80))
      for (const m of source.matchAll(/(?:url\(\s*|@import\s+)["']?([^"')\s]+)/gi)) follow(m[1]!)
    }
  }
  visit('/index.html', '/')
  if (!pages) faults.push('the file of the first page was not found, so the count is too small')
  return { ...add(dir, seen), files: [...seen], faults }
}

export function excess(bytes: Partial<typeof budgets>) {
  return (Object.keys(budgets) as (keyof typeof budgets)[])
    .filter((k) => (bytes[k] ?? 0) > budgets[k])
    .map((k) => k + ' ' + bytes[k] + ' bytes exceeds ' + budgets[k])
}

if (resolve(process.argv[1] ?? '') === import.meta.filename) {
  const { critical, fonts, files, faults } = measure('web/dist')
  const errors = [...faults, ...excess({ critical, fonts })]
  if (critical > 140_000) errors.push('Keep the first button within 140000 bytes to leave room for later work.')
  if (!fonts) errors.push('no font was found')
  console.log(`Before the first button: ${critical} of ${budgets.critical} bytes, in ${files.filter(isText).length} files`)
  console.log(`Fonts, which the button does not wait for: ${fonts} of ${budgets.fonts} bytes, in ${files.filter(isFont).length} files`)
  const draw = measure('web/dist', true).files.filter(path => !files.includes(path))
  const bytes = add('web/dist', draw).total
  console.log(`Drawing after the first button: ${bytes} gzip bytes in ${draw.length} files`)
  if (!draw.some(path => /\/Steps-.*\.js$/.test(path))) errors.push('Missing drawing step')
  if (bytes > 19_800) errors.push('Drawing exceeds 19800 bytes')
  for (const path of draw)
    if (/\/(After|Reveal|PlayBack|CoachForms|rooftops|courtyard|Sentences|recorded-answers|pack|replay|history|model)-/.test(path))
      errors.push('Drawing imports ' + path)
  if (errors.length) throw Error(errors.join('\n'))
}
