import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { gzipSync } from 'node:zlib'
import ts from 'typescript'

const book = readFileSync(new URL('../docs/DESIGN.md', import.meta.url), 'utf8')
function limit(label: string, unit: string) {
  const row = book.split('\n').find(line => line.startsWith('| ' + label + ' |'))
  const value = Number(row?.split('|')[2]?.trim().split(' ')[0])
  if (!value || !row?.includes(' ' + unit)) throw Error('Missing limit for ' + label)
  return value * 1000
}
export const budgets = {
  critical: limit('Sent before the first button works', 'KB'),
  scripts: limit('All scripts on first load', 'KB'),
  fonts: limit('Fonts', 'KB'),
  total: limit('Everything on first load', 'KB'),
}
export const phoneLimit = limit('First button, slow phone', 's')

export function measure(dir: string) {
  const bytes = { critical: 0, scripts: 0, fonts: 0, total: 0 }
  const seen = new Set<string>()
  function visit(url: string, parent = '/index.html') {
    if (/^(data:|#|blob:)/.test(url)) return
    const ref = new URL(url, 'https://build.invalid' + parent)
    if (ref.origin !== 'https://build.invalid') throw Error('Unmeasured external asset ' + url)
    const path = decodeURIComponent(ref.pathname)
    if (seen.has(path)) return
    seen.add(path)
    const data = readFileSync(join(dir, path))
    const script = /\.m?js$/i.test(path)
    const font = /\.(woff2?|ttf|otf)$/i.test(path)
    const blocking = script || /\.(css|html)$/i.test(path)
    const size = blocking || /\.svg$/.test(path) ? gzipSync(data).length : data.length
    bytes.total += size
    if (blocking) bytes.critical += size
    if (script) bytes.scripts += size
    if (font) bytes.fonts += size
    const follow = (link: string) => visit(link, path)
    const source = data.toString()
    function imports(code: string) {
      const file = ts.createSourceFile(path, code, ts.ScriptTarget.Latest, false, ts.ScriptKind.JS)
      for (const item of file.statements) {
        if (ts.isExportDeclaration(item) || ts.isImportDeclaration(item)) {
          const name = item.moduleSpecifier
          if (name && ts.isStringLiteral(name)) follow(name.text)
        }
      }
      // Vite emits public image paths as string literals in the initial component.
      for (const m of code.matchAll(/["'\x60]((?:\/|\.\.?\/)[^"'\x60\s]+?\.(?:webp|avif|png|jpe?g|gif|svg))["'\x60]/gi)) follow(m[1]!)
    }
    if (script) imports(source)
    if (path.endsWith('.html')) {
      for (const [tag] of source.replace(/<!--[\s\S]*?-->/g, '').matchAll(/<(?:script|img|link|video|audio|source)\b[^>]*>/gi)) {
        if (/^<link/i.test(tag) && !/\b(stylesheet|modulepreload|preload|icon)\b/i.test(tag)) continue
        if (/loading=["']lazy/.test(tag)) continue
        for (const m of tag.matchAll(/\s(?:src|href|poster)\s*=\s*["']?([^"'\s>]+)/gi)) follow(m[1]!)
      }
      for (const m of source.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)) imports(m[1]!)
    }
    if (/\.(css|html)$/.test(path)) {
      for (const m of source.matchAll(/(?:url\(\s*|@import\s+)["']?([^"')\s]+)/gi)) follow(m[1]!)
    }
  }
  visit('/index.html')
  return bytes
}

export function excess(bytes: typeof budgets) {
  return (Object.keys(budgets) as (keyof typeof budgets)[])
    .filter(k => bytes[k] > budgets[k]).map(k => k + ' ' + bytes[k] + ' bytes exceeds ' + budgets[k])
}

if (resolve(process.argv[1] ?? '') === import.meta.filename) {
  const bytes = measure('web/dist')
  console.log('First load in bytes', bytes)
  const errors = excess(bytes)
  if (errors.length) throw Error(errors.join('\n'))
}
