// Fails when README.md, JUDGES.md or AI_SHOWCASE.md says something docs/facts.json cannot back up.
// It checks that each number, tool and quote is on the list and that its proof is still there.
// It cannot tell if a sentence is true, and it does not look at the word "one" or at figures inside a name.
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path/posix'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { readerReport } from './count_reader.ts'

export type Proof = {
  /** The file that holds the proof. Every number we say must be in `find`, or be the count in `is`. */
  file?: string
  find?: string
  /** A test with this exact name in `file`. */
  test?: string
  /** How many lines of `file` (or of all files in that folder whose name starts with `named`) match `lines`. */
  named?: string
  lines?: string
  is?: number
  /** A command a reader can run, such as "pnpm spec". Its script must exist. */
  command?: string
  /** For words of the organisers. A person has to open the page, this check cannot. */
  url?: string
  read?: string
}
export type Fact = { id: string; kind: 'number' | 'tool' | 'promise' | 'quote' | 'link'; say: string; proof: Proof[] }
export type Facts = { facts: Fact[]; missing: { id: string; say: string }[] }
export type Repo = { read: (path: string) => string | null; list: (folder: string) => string[] }

export const PAGES = ['README.md', 'JUDGES.md', 'AI_SHOWCASE.md']
const START = '<!-- not-there-yet:start -->'
const END = '<!-- not-there-yet:end -->'
const TOOLS = ['JetBrains Air', 'Air', 'Junie', 'WebStorm', 'PyCharm', 'DataGrip', 'RustRover', 'IntelliJ IDEA', 'Qodana', 'AI Assistant', 'Claude Code', 'Codex Cloud', 'Codex', 'Gemini', 'Grok', 'Greptile', 'GRID',
  'TLA+', 'Stan', 'Rust', 'DuckDB', 'Cloudflare', 'Playwright', 'Vitest', 'fast-check', 'Kotlin', 'Compose', 'SwiftUI', 'Swift', 'React', 'Three.js', 'TypeScript', 'Python', 'SQL', 'D1', 'TestFlight', 'Bluetooth']
const WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty']
const BIG = ['thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety', 'hundred', 'hundreds', 'thousand', 'thousands', 'million', 'dozen', 'dozens', 'twice', 'half']
const NUMBER = new RegExp(`(?<![A-Za-z0-9_]|\\d[.,])\\d+(?:[.,]\\d+)*|\\b(?:${[...WORDS.filter((word) => word !== 'one'), ...BIG].join('|')})\\b`, 'gi')

const flat = (text: string) => text.replace(/\s+/g, ' ')
const safe = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const whole = (say: string) => new RegExp(`(?<![\\w])${safe(flat(say))}(?![\\w])`, 'g')
const plain = (n: string) => { const at = WORDS.indexOf(n.toLowerCase()); return at < 0 ? n.toLowerCase().replaceAll(',', '') : String(at) }
export const numbers = (text: string) => (text.match(NUMBER) ?? []).map(plain)

/** Each page has to carry its own result. A match in another page or a proof is not enough. */
export function readerFaults(read: Repo['read'], { text, guesses }: ReturnType<typeof readerReport>) {
  const match = /agreed with (\d+) out of (\d+) made-up drawings marked by an AI agent on (.+?)\. We aimed for (\d+) and missed it\./.exec(text)
  if (!match) return ['Check the score, date and target in pnpm reader:count']
  const [, hits, total, date, target] = match
  const score = `It agreed in ${hits} of ${total}. Our bar was ${target}, so it missed`
  const judges = `It agreed with the marker in ${hits} of ${total} cases, and we wanted ${target}`
  const method = `${hits} agree out of ${total}. We wanted ${target}, so the reader missed its bar`
  const dated = `drawn, marked and scored on ${date}`
  const methodDate = `Drawn, marked and scored on ${date}`
  const faults: string[] = []
  for (const file of [...PAGES, 'docs/METHOD.md']) {
    const source = flat((read(file) ?? '').replace(/<!--[\s\S]*?-->/g, ''))
    const result = file === 'docs/METHOD.md' ? method : file === 'JUDGES.md' ? judges : score
    for (const line of [result, guesses, file === 'docs/METHOD.md' ? methodDate : dated]) {
      if (!whole(line).test(source)) faults.push(`${file} does not match pnpm reader:count: ${line}`)
    }
    if (file === 'README.md' && !source.includes('The same AI agent drew and marked the made-up cases. No person has checked the marks.')) {
      faults.push('README.md must say who drew and marked the cases')
    }
  }
  const { facts } = JSON.parse(read('docs/facts.json') ?? '{"facts":[]}') as Facts
  for (const [id, say, find] of [
    ['score', score, method], ['score-judges', judges, method],
    ['reader-guesses', guesses, guesses], ['scored-on', dated, methodDate],
  ]) {
    const fact = facts.find(f => f.id === id)
    if (fact?.say !== say || !fact?.proof.some(p => p.file === 'docs/METHOD.md' && p.find === find)) {
      faults.push(`docs/facts.json: ${id} does not match pnpm reader:count`)
    }
  }
  return faults
}

function proofFaults(fact: Fact, repo: Repo, scripts: string[]): string[] {
  const faults: string[] = []
  const seen: string[] = []
  const bad = (text: string) => faults.push(`facts.json, ${fact.id}: ${text}`)
  if (!fact.proof.length) bad('has no proof')
  for (const p of fact.proof) {
    if (p.url) {
      if (!/^https:\/\//.test(p.url) || !/^\d{4}-\d\d-\d\d$/.test(p.read ?? '')) bad('a page needs its address and the day we read it')
      if (fact.kind !== 'quote' && fact.kind !== 'link') bad('only a quote or a link may rest on a page we cannot check here')
      seen.push(...numbers(fact.say))
      continue
    }
    if (p.command) {
      const script = /^pnpm ([\w:]+)/.exec(p.command)?.[1]
      if (script && !scripts.includes(script)) bad(`there is no command ${p.command}`)
    }
    if (!p.file) { bad('names no file'); continue }
    const inside = repo.list(p.file).filter((name) => name.startsWith(p.named ?? ''))
    const text = inside.length ? inside.map((name) => repo.read(join(p.file!, name)) ?? '').join('\n') : repo.read(p.file)
    if (!text) { bad(`${p.file} is missing or empty`); continue }
    if (p.find === undefined && p.test === undefined && p.lines === undefined) bad(`says nothing about where in ${p.file} to look`)
    if (p.find !== undefined) {
      if (!flat(text).includes(flat(p.find))) bad(`${p.file} does not say "${p.find}"`)
      seen.push(...numbers(p.find))
    }
    if (p.test !== undefined && ![`'${p.test}'`, `"${p.test}"`, `\`${p.test}\``, `def ${p.test}(`].some((t) => text.includes(t))) bad(`${p.file} has no test "${p.test}"`)
    if (p.lines !== undefined) {
      const n = text.split('\n').filter((line) => new RegExp(p.lines!).test(line)).length
      if (n !== p.is) bad(`we say ${p.is}, but ${n} lines of ${p.file} match ${p.lines}. Change the pages and the list`)
      seen.push(String(p.is))
    }
  }
  for (const n of numbers(fact.say)) if (!seen.includes(n)) bad(`the number ${n} is not in its proof`)
  return faults
}

function pageFaults(page: string, source: string, facts: Fact[], repo: Repo, scripts: string[]): string[] {
  const faults: string[] = []
  const bad = (text: string) => faults.push(`${page}: ${text}`)
  const exists = (path: string) => repo.read(path) !== null || repo.list(path).length > 0

  for (const [, script] of source.matchAll(/\bpnpm ([a-z][\w:]*)/g)) if (!['install', 'exec'].includes(script!) && !scripts.includes(script!)) bad(`there is no command pnpm ${script}`)
  for (const [, target] of source.matchAll(/(?:\]\(|src=")([^)"]+)/g)) if (!/^(https:|#)/.test(target!) && !exists(target!.split('#')[0]!)) bad(`links to ${target}, which is not here`)
  const records = repo.list('docs/agent-tasks').map((name) => repo.read(`docs/agent-tasks/${name}`) ?? '').join('\n')
  for (const [, code] of source.matchAll(/`([^`\n]+)`/g)) {
    if (/^[0-9a-f]{7,40}$/.test(code!)) { if (!records.includes(code!)) bad(`commit ${code} is in no agent record`) }
    else if (/^[\w./-]+$/.test(code!) && /\/|\.(ts|tsx|json|md|py|tla|http)$/.test(code!) && !code!.startsWith('/') && !exists(code!)) bad(`names ${code}, which is not here`)
  }

  const said = facts.map((f) => f.say)
  for (const [, quote] of flat(source).matchAll(/(?<!=)"([^"]+)"/g)) if (quote!.split(' ').length >= 5 && !said.includes(quote!)) bad(`quotes "${quote}", which is not on the list`)

  let rest = flat(source
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/\]\([^)]*\)/g, '] ')
    .replace(/(src|width)="[^"]*"/g, ' ')
    .replace(/https:\/\/[^\s)]+/g, ' ')
    .replace(/`[0-9a-f]{7,40}`/g, ' ')
    .replace(/`[\w./-]+\/[\w./-]+`/g, ' ')
    .replace(/^\s*\d+\. /gm, ' '))
  const tools = facts.filter((f) => f.kind === 'tool').map((f) => f.say)
  for (const tool of TOOLS) if (new RegExp(`(?<![\\w])${safe(tool)}(?![\\w])`).test(rest) && !tools.includes(tool)) bad(`names ${tool}, which is not on the list`)
  for (const say of [...said].sort((a, b) => b.length - a.length)) rest = rest.replace(whole(say), ' * ')
  for (const m of rest.matchAll(NUMBER)) bad(`the number ${m[0]} is not on the list: "${rest.slice(Math.max(0, m.index - 40), m.index + 40).trim()}"`)
  return faults
}

function missingFaults(judges: string, { facts, missing }: Facts, pages: string, final: boolean): string[] {
  const faults: string[] = []
  const [from, to] = [judges.indexOf(START), judges.indexOf(END)]
  const block = from >= 0 && to > from ? judges.slice(from + START.length, to) : null
  if (missing.length && !block) faults.push('JUDGES.md: the block of things that are not there yet is gone, but the list still has them')
  if (block !== null) {
    const shown = [...block.matchAll(/^- \*\*(.+?)\*\*/gm)].map((m) => m[1]!)
    for (const say of shown) if (!missing.some((m) => m.say === say)) faults.push(`JUDGES.md: "${say}" is marked as not there yet, but not in facts.json`)
    for (const m of missing) if (!shown.includes(m.say)) faults.push(`JUDGES.md: "${m.say}" is not there yet, and the page does not say so`)
  }
  if (final) {
    for (const m of missing) faults.push(`final: ${m.say} is still not there`)
    if (block !== null) faults.push('final: the block of things that are not there yet is still in JUDGES.md')
    for (const id of ['site', 'film']) if (!facts.some((f) => f.id === id && f.kind === 'link' && /^https:\/\//.test(f.say))) faults.push(`final: facts.json has no link for the ${id}`)
    for (const [words] of pages.matchAll(/first draft of this page|not there yet|work in progress/gi)) faults.push(`final: a page still says "${words}"`)
  }
  return faults
}

export function check(facts: Facts, repo: Repo, final = false): string[] {
  const scripts = Object.keys((JSON.parse(repo.read('package.json') ?? '{}') as { scripts?: object }).scripts ?? {})
  const pages = PAGES.map((page) => ({ page, text: repo.read(page) ?? '' }))
  const all = pages.map((p) => p.text).join('\n')
  const faults = pages.filter((p) => p.text.length < 200).map((p) => `${p.page} is missing or nearly empty`)
  const ids = facts.facts.map((f) => f.id)
  for (const id of new Set(ids.filter((id, i) => ids.indexOf(id) !== i))) faults.push(`facts.json, ${id}: this id is used more than once`)
  for (const fact of facts.facts) {
    if (!/[A-Za-z]{2}/.test(fact.say)) faults.push(`facts.json, ${fact.id}: "${fact.say}" is a bare number and would let every other one through`)
    if (!whole(fact.say).test(flat(all))) faults.push(`facts.json, ${fact.id}: no page says "${fact.say}"`)
    faults.push(...proofFaults(fact, repo, scripts))
  }
  for (const { page, text } of pages) faults.push(...pageFaults(page, text, facts.facts, repo, scripts))
  const judges = pages[1]!.text
  const start = judges.slice(judges.indexOf('## Start here')).split(/\n## /)[0]!
  const links = [...start.matchAll(/\]\(/g)].length
  if (!judges.includes('## Start here') || links < 1 || links > 6) faults.push(`JUDGES.md: "Start here" has ${links} links, and the limit is 6`)
  faults.push(...missingFaults(judges, facts, all, final))
  return faults
}

export const here: Repo = {
  read: (path) => existsSync(path) && statSync(path).isFile() ? readFileSync(path).toString('utf8') : null,
  list: (path) => existsSync(path) && statSync(path).isDirectory() ? readdirSync(path).filter((name) => statSync(join(path, name)).isFile()).sort() : [],
}

export function checkPublishedResults() {
  const read = (file: string) => here.read(fileURLToPath(new URL('../' + file, import.meta.url)))
  const faults = readerFaults(read, readerReport())
  if (faults.length) throw Error(faults.join('\n'))
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const final = process.argv.includes('--final')
  const facts = JSON.parse(readFileSync('docs/facts.json', 'utf8')) as Facts
  const faults = check(facts, here, final)
  faults.push(...readerFaults(here.read, readerReport()))
  if (facts.facts.length < 20) faults.push(`only ${facts.facts.length} facts on the list, so this check proves nothing`)
  const quotes = facts.facts.filter((f) => f.proof.some((p) => p.url)).length
  console.log(faults.length ? faults.join('\n') : `facts ok, ${facts.facts.length} on the list. ${quotes} rest on a web page, which only a person can compare. ${facts.missing.length} things are not there yet`)
  process.exit(faults.length ? 1 : 0)
}
