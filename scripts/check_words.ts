// Fails when product text uses a dash or curly quote we banned, or a word that claims too much.
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import ts from 'typescript'

const DASHES = /[\u2013\u2014\u2018\u2019\u201c\u201d]/
const CLAIMS = /\b(heard|landed|proved|scouting\s+tool|wasted|wrong)\b/gi

// Only files that belong to the repo, new ones included. Installed packages are not ours to check.
const files = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { encoding: 'utf8' })
  .split('\0').filter((path) => path && existsSync(path))

const faults: string[] = []
let read = 0
for (const path of files) {
  if (!/\.(md|[jt]sx?|json|html|css|svg|webmanifest)$/.test(path)) continue
  read++
  const product = /^(web\/(src\/|public\/|index\.html$|site\.json$)|content\/)/.test(path) && !/\.test\./.test(path)
  const source = readFileSync(path, 'utf8')
  source.split('\n').forEach((line, i) => {
    if (DASHES.test(line)) faults.push(`${path}:${i + 1} banned dash or curly quote`)
  })
  if (!product) continue
  const check = (text: string, start = 0) => {
    for (const match of text.matchAll(CLAIMS)) {
      const line = source.slice(0, start + match.index).split('\n').length
      faults.push(`${path}:${line} claims too much: ${match[0]}`)
    }
  }
  if (!/\.[jt]sx?$/.test(path)) check(source)
  else {
    // A callback named heard is code. Its message and the words in JSX are copy.
    const file = ts.createSourceFile(path, source, ts.ScriptTarget.Latest)
    const visit = (node: ts.Node) => {
      if (ts.isJsxText(node) || ts.isStringLiteralLike(node) || ts.isTemplateLiteralToken(node)) {
        check(node.text, ts.isJsxText(node) ? node.pos : node.getStart(file))
      }
      ts.forEachChild(node, visit)
    }
    visit(file)
  }
}
if (read < 10) faults.push(`only ${read} files read, so this check proves nothing`)
console.log(faults.length ? faults.join('\n') : `words ok, ${read} files read`)
process.exit(faults.length ? 1 : 0)
