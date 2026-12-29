// Runs our own WebStorm inspection from the command line: pnpm ide:rule
// The rule lives in .idea/inspectionProfiles, so WebStorm also marks the line while you type.
import { execFileSync, spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PLANTS } from './ide_rule_plants.ts'

const ide = process.env.WEBSTORM ?? '/Applications/WebStorm.app/Contents/bin/inspect.sh'
if (!existsSync(ide)) throw Error('WebStorm is not here. Set WEBSTORM to its inspect.sh.')

const work = mkdtempSync(join(tmpdir(), 'duck-ide-'))
const copy = join(work, 'copy')
mkdirSync(copy)
for (const file of execFileSync('git', ['ls-files', '-z', 'web/src', '.idea', 'package.json', 'tsconfig.json'], { encoding: 'utf8' }).split('\0').filter(Boolean)) {
  cpSync(file, join(copy, file), { recursive: true })
}
const planted = join(copy, 'web/src/habits')
for (const [name, lines] of Object.entries(PLANTS)) {
  writeFileSync(join(planted, name), ["import type { Count } from '@duck/contracts'", ...lines.map(([, line]) => line)].join('\n') + '\n')
}

const profile = join(copy, '.idea/inspectionProfiles/Project_Default.xml')
const ours = new Set(Array.from(readFileSync(profile, 'utf8').matchAll(/uuid="([^"]+)"/g), m => m[1]))
const out = join(work, 'out')
const run = spawnSync(ide, [copy, profile, out, '-v1', '-format', 'json', '-d', join(copy, 'web/src')], { encoding: 'utf8' })
if (run.status !== 0 || !existsSync(out)) throw Error('WebStorm did not finish.\n' + (run.stderr || run.stdout).slice(-600))

type Problem = { file: string; line: number; description: string; highlighted_element: string }
const found = readdirSync(out).filter(f => ours.has(f.replace('.json', '')))
  .flatMap(f => (JSON.parse(readFileSync(join(out, f), 'utf8')) as { problems: Problem[] }).problems)
  .map(p => ({ file: p.file.split('/web/src/')[1]!, line: p.line, text: p.highlighted_element }))
const at = (file: string, line: number) => found.some(p => p.file === 'habits/' + file && p.line === line)

const wrong: string[] = []
let caught = 0
for (const [name, lines] of Object.entries(PLANTS)) for (const [i, [kind, line]] of lines.entries()) {
  if (kind === 'bad' && at(name, i + 2)) caught++
  if ((kind === 'bad') !== at(name, i + 2)) wrong.push((kind === 'bad' ? 'Missed: ' : 'Good line marked: ') + line)
}
const real = found.filter(p => !p.file.startsWith('habits/planted'))
for (const p of real) wrong.push(`web/src/${p.file}:${p.line} ${p.text}`)
console.log(`WebStorm caught ${caught} of 6 planted mistakes. It found ${real.length} in our own pages.`)
if (wrong.length) { console.error(wrong.join('\n')); process.exitCode = 1 }
