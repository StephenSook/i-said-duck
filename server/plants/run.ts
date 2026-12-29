// node server/plants/run.ts [ids...]   Plants each leak of list.ts in a copy of the last commit and runs the checks of `pnpm check` that could see it.
// Caught means that a test failed for another reason than time, or that lint or the leak scan named a fault. A check that breaks in
// any other way stops the count. A copy with nothing planted goes first and must pass, or the count means nothing.
import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { findings } from './findings.ts'
import { PLANTS, type Plant } from './list.ts'

// More copies at once make tests run out of time, and a slow test must not count as a catch.
const COPIES = 2
type Check = [name: string, command: string]
const SERVER: Check[] = [['server tests', 'pnpm --filter server exec vitest run --testTimeout=30000 --reporter=json --outputFile=coverage/plants.json'], ['room rules', 'pnpm exec vitest run spec --reporter=json --outputFile=coverage/plants.json']]
const SITE: Check[] = [['lint', 'pnpm exec eslint web/src/main.tsx'], ['leak scan', 'pnpm build && pnpm leaks']]
const UPLOAD: Check[] = [['upload tests', 'pnpm exec vitest run scripts/pack_season.test.ts scripts/match_switch.test.ts --reporter=json --outputFile=coverage/upload.json']]
const WALLS: Check[] = [['wall tests', 'pnpm exec vitest run scripts/wall_rule.test.ts contracts/src/walls.test.ts web/src/local/session.test.ts --reporter=json --outputFile=coverage/walls.json']]
const TYPES: Check = ['types', 'pnpm typecheck']

const run = (command: string, cwd: string) => new Promise<{ ok: boolean; text: string }>((done) => {
  const child = spawn(command, { cwd, shell: true, stdio: ['ignore', 'pipe', 'pipe'] })
  let text = ''
  child.stdout.on('data', (d) => { text += d })
  child.stderr.on('data', (d) => { text += d })
  child.on('close', (code) => done({ ok: code === 0, text }))
})
// Git ignores this folder, so the leak scan beside the tests does not read a half-written report.
const REPORTS: Record<string, string> = { 'server tests': 'server/coverage/plants.json', 'room rules': 'coverage/plants.json', 'upload tests': 'coverage/upload.json', 'wall tests': 'coverage/walls.json' }

/** Waits for all of them, also when one fails, so nothing still works in a folder that is about to go. */
async function all(work: Promise<void>[]) {
  for (const one of await Promise.allSettled(work)) if (one.status === 'rejected') throw one.reason
}

function plant(dir: string, { id, edits = [], add }: Plant) {
  for (const [file, find, put] of edits) {
    const text = readFileSync(join(dir, file), 'utf8').replaceAll('\r\n', '\n')
    if (text.split(find).length !== 2) throw new Error(`${id} does not fit ${file} any more`)
    writeFileSync(join(dir, file), text.replace(find, () => put))
  }
  if (add) writeFileSync(join(dir, add[0]), add[1]())
}

async function look(dir: string, planted: Plant | null) {
  await run('git reset --hard && git clean -fdq', dir)
  for (const file of Object.values(REPORTS)) rmSync(join(dir, file), { force: true })
  if (planted) plant(dir, planted)
  const site = planted?.where === 'public files'
  const who = planted?.id ?? 'the clean copy'
  const by: string[] = []
  // A plant that does not compile would fail every test and count as caught, so that stops the run.
  await all((planted ? site ? [TYPES, ...SITE] : [TYPES, ...SERVER, ...(planted.where === 'match files' ? UPLOAD : planted.where === 'walls' ? WALLS : [])] : [TYPES, ...SERVER, ...UPLOAD, ...WALLS, ...SITE]).map(async ([name, command]) => {
    const { ok, text } = await run(command, dir)
    if (ok) return
    if (name === 'types' || /Build failed|error during build/i.test(text)) throw new Error(`${who} does not compile\n${text}`)
    const file = REPORTS[name] && join(dir, REPORTS[name])
    const names = findings(name, text, file && existsSync(file) ? readFileSync(file, 'utf8') : null)
    if (!planted) throw new Error(`the clean copy fails, so a count would mean nothing: ${name} ${names.join('. ')}\n${text.slice(-1500)}`)
    if (!names.length) throw new Error(`${who}: ${name} broke or ran out of time, which says nothing about the leak\n${text.slice(-1500)}`)
    by.push(names[0] ? `${name}: ${names[0]}${names.length > 1 ? ` and ${names.length - 1} more` : ''}` : name)
  }))
  return by
}

const wanted = process.argv.slice(2)
const queue = PLANTS.filter((p) => !wanted.length || wanted.includes(p.id))
const root = mkdtempSync(join(tmpdir(), 'plants-'))
const found = new Map<string, string[]>()
const dirs = Array.from({ length: Math.min(COPIES, queue.length) }, (_, i) => join(root, String(i)))
try {
  for (const dir of dirs) {
    const made = await run(`git worktree add --detach "${dir}" HEAD`, '.')
    if (!made.ok) throw new Error(made.text)
  }
  await all(dirs.map(async (dir) => {
    try {
      const made = await run('pnpm install --frozen-lockfile --prefer-offline', dir)
      if (!made.ok) throw new Error(made.text)
      await look(dir, null)
      for (let next = queue.shift(); next; next = queue.shift()) {
        found.set(next.id, await look(dir, next))
        console.error(`${next.id} ${found.get(next.id)!.length ? 'caught' : 'MISSED'}`)
      }
    } catch (error) {
      queue.length = 0 // the other copy finishes its plant and stops
      throw error
    }
  }))
} finally {
  for (const dir of dirs) await run(`git worktree remove --force "${dir}"`, '.')
  // Windows may hold a file a moment longer. That must not hide what went wrong before.
  try { rmSync(root, { recursive: true, force: true, maxRetries: 5 }) } catch { console.error(`please remove ${root}`) }
}

const count = (list: Plant[]) => `${list.filter((p) => found.get(p.id)!.length).length} of ${list.length}`
const ran = PLANTS.filter((p) => found.has(p.id))
console.log('Plant | What it does | Caught by\n---|---|---')
for (const p of ran) console.log(`${p.id} | ${p.what} | ${found.get(p.id)!.join('. ') || '**missed**'}`)
console.log(`\nLeaks outside viewFor: ${count(ran.filter((p) => p.where !== 'viewFor'))} caught. Ways to break viewFor: ${count(ran.filter((p) => p.where === 'viewFor'))} caught.`)
