// Fails when product text uses a dash or curly quote we banned, or a word that claims too much.
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'

const DASHES = /[\u2013\u2014\u2018\u2019\u201c\u201d]/
const CLAIMS = /\b(scouting tool|proved|was wrong|wasted|landed)\b/i

// Only files that belong to the repo, new ones included. Installed packages are not ours to check.
const files = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { encoding: 'utf8' })
  .split('\0').filter((path) => path && existsSync(path))

const faults: string[] = []
let read = 0
for (const path of files) {
  if (!/\.(md|tsx?|json|html|css|svg)$/.test(path) || path.includes('pnpm-lock') || path.includes('check_words')) continue
  read++
  const product = /^(web\/src|content)\//.test(path) && !/\.test\./.test(path)
  readFileSync(path, 'utf8').split('\n').forEach((line, i) => {
    if (DASHES.test(line)) faults.push(`${path}:${i + 1} banned dash or curly quote`)
    if (product && CLAIMS.test(line)) faults.push(`${path}:${i + 1} claims too much: ${line.trim().slice(0, 80)}`)
  })
}
if (read < 10) faults.push(`only ${read} files read, so this check proves nothing`)
console.log(faults.length ? faults.join('\n') : `words ok, ${read} files read`)
process.exit(faults.length ? 1 : 0)
