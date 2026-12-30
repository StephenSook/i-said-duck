import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { namePattern, privateNames } from './leak_scan.ts'

const PERSONAL_PATH = /(?:\/(?:Users|home)\/[^/\\\s"'`]+|[A-Za-z]:[\\/](?:Users|Documents and Settings)[\\/][^/\\\s"'`]+)/i
type Fault = { commit: string; file: string; line: number }

function setting(key: string): string | undefined {
  const found = spawnSync('git', ['config', '--get-regexp', `^${key.toLowerCase()}$`], { encoding: 'utf8' })
  if (found.error) throw found.error
  if (found.status === 1) return undefined
  if (found.status !== 0) throw new Error('could not read git setting')
  const value = spawnSync('git', ['config', '--get', key], { encoding: 'utf8' })
  if (value.error) throw value.error
  if (value.status !== 0) return ''
  return value.stdout.replace(/\r?\n$/, '')
}

function allowedWords(file: string | undefined): Set<string> | string {
  if (file === undefined) return new Set()
  if (!file || !existsSync(file)) return 'allowed words file is missing'
  const words = readFileSync(file, 'utf8').split(/\r?\n/).map(word => word.trim()).filter(Boolean)
  return new Set(words.map(word => word.toLowerCase()))
}

function gitText(args: string[]): string {
  return execFileSync('git', args, { encoding: 'utf8', maxBuffer: 50 * 1024 * 1024 })
}

// The bytes of a picture, a font or a built program hold every short word by chance. There only a longer name means something.
const BYTES = /\.(png|webp|jpe?g|ico|woff2|ttf|pdf|wasm|so|jar)$/i
// Such a file can also hold plain lines, such as the author of a PDF. Those are read like any text.
// eslint-disable-next-line no-control-regex -- control characters are how we know that a line is not text
const CONTROL = /[\ufffd\0-\x08\x0e-\x1a]/
const LONG = 7
const open = (text: string) => text.replace(/[_/\\-]/g, ' ')

/** Reads a text as it is, with its zero bytes out, and with the joins of a file or branch name open. */
function finder(names: string[]) {
  const pattern = (some: string[]) => some.length ? namePattern([...new Set(some.flatMap(name => [name, open(name)]))]) : undefined
  const all = pattern(names)
  const long = pattern(names.filter(name => name.length >= LONG))
  return (text: string, bytes = false) => {
    const known = bytes ? long : all
    return [text, text.replaceAll('\0', ''), text.replaceAll('\0', ' ')]
      .some(form => PERSONAL_PATH.test(form) || known?.test(form) || known?.test(form.replace(/[_/\\]/g, ' ')) || known?.test(open(form)))
  }
}

function scanPatch(commit: string, patch: string, holds: (text: string, bytes?: boolean) => boolean): Fault[] {
  const faults: Fault[] = []
  let file: string | undefined
  let checkFile = false
  let lineNumber = 0
  let inHunk = false
  let added: { line: number; text: string }[] = []
  const add = (name: string, line: number) => faults.push({ commit, file: name, line })
  const flush = () => {
    if (file === undefined) return
    if (checkFile && holds(`/${file}`)) add(file, 1)
    for (const item of added)
      if (holds(item.text, BYTES.test(file) && CONTROL.test(item.text))) add(file, item.line)
    file = undefined
    checkFile = false
    added = []
  }

  for (const raw of patch.split('\n')) {
    if (raw.startsWith('diff --git ')) {
      flush()
      const header = raw.slice(11)
      const split = header.indexOf(' b/')
      if (header.startsWith('"') || split < 0) throw new Error('quoted file path')
      file = header.slice(split + 3)
      inHunk = false
      continue
    }
    if (!inHunk && raw.startsWith('+++ ')) {
      const path = raw.slice(4)
      if (path === '/dev/null') { file = undefined; continue }
      if (path.startsWith('"')) throw new Error('quoted file path')
      file = path.startsWith('b/') ? path.slice(2) : path
      checkFile = true
      continue
    }
    // An empty new file has no lines, only a name.
    if (!inHunk && raw.startsWith('new file mode ')) checkFile = true
    const hunk = raw.match(/^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/)
    if (hunk) {
      lineNumber = Number(hunk[1])
      inHunk = true
      continue
    }
    if (file === undefined) continue
    if (inHunk && raw.startsWith('+')) {
      added.push({ line: lineNumber++, text: raw.slice(1) })
    } else if (raw.startsWith(' ')) {
      lineNumber++
    }
  }
  flush()
  return faults
}

function scanCommit(commit: string, holds: (text: string, bytes?: boolean) => boolean): Fault[] {
  const shown = gitText([
    'show', '--format=%H%x00%B%x00', '--patch', '--unified=0', '--text', '--no-textconv', '--no-ext-diff', '--no-renames', '--no-color', '--diff-merges=first-parent', commit,
  ])
  const start = shown.indexOf('\0')
  const end = shown.indexOf('\0', start + 1)
  if (start < 0 || end < 0) throw new Error('bad commit output')
  const message = shown.slice(start + 1, end)
  const faults = scanPatch(commit, shown.slice(end + 1), holds)
  message.split('\n').forEach((line, index) => {
    if (holds(line))
      faults.push({ commit, file: 'commit message', line: index + 1 })
  })
  return faults
}

function run(): number {
  const namesFile = setting('duck.privateNames')
  if (namesFile === undefined) {
    console.log('private check did not run')
    return 0
  }
  const names = privateNames(namesFile)
  if (typeof names === 'string') {
    console.log(`private check stopped: ${names}`)
    return 1
  }
  const allowed = allowedWords(setting('duck.allowedWords'))
  if (typeof allowed === 'string') {
    console.log(`private check stopped: ${allowed}`)
    return 1
  }
  const checkedNames = names.filter(name => !allowed.has(name.toLowerCase()))
  const holds = finder(checkedNames)

  const commits = new Set<string>()
  const faults: Fault[] = []
  const server = process.argv[2] ?? ''
  const updates = readFileSync(0, 'utf8').split(/\r?\n/).filter(Boolean)
  for (const update of updates) {
    const [, local, ref, remote, more] = update.trim().split(/\s+/).concat('') as [string, string, string, string, string]
    if (more || !/^[a-f\d]{40,64}$/i.test(local) || !/^[a-f\d]{40,64}$/i.test(remote ?? '')) throw new Error('bad push update')
    if (/^0+$/.test(local)) continue
    // The name of a branch or a tag is public too, and so is what a tag says.
    if (holds(ref)) faults.push({ commit: local, file: 'branch or tag name', line: 1 })
    for (let object = local; gitText(['cat-file', '-t', object]).trim() === 'tag';) {
      const tag = gitText(['cat-file', 'tag', object])
      if (holds(tag)) faults.push({ commit: object, file: 'tag message', line: 1 })
      object = /^object (\S+)/.exec(tag)![1]!
    }
    // Only what the place we push to already has is let through. An address without a name has no list, so all of it is read.
    const args = ['rev-list', local, '--not']
    if (/^\w[\w.-]*$/.test(server)) args.push(`--remotes=${server}`)
    if (!/^0+$/.test(remote)) args.push(remote)
    for (const commit of gitText(args).split(/\r?\n/).filter(Boolean)) commits.add(commit)
  }

  faults.push(...[...commits].flatMap(commit => scanCommit(commit, holds)))
  const seen = new Set<string>()
  for (const fault of faults) {
    const file = holds(`/${fault.file}`) ? '***' : fault.file
    const key = `${fault.commit}:${file}:${fault.line}`
    if (seen.has(key)) continue
    seen.add(key)
    console.log(`private check stopped: ${fault.commit} ${file}:${fault.line}`)
  }
  if (faults.length) return 1
  console.log(`private check ok, ${commits.size} commits checked`)
  return 0
}

try {
  if (process.argv[1]?.replaceAll('\\', '/').endsWith('scripts/check_private_push.ts')) process.exitCode = run()
} catch {
  console.log('private check stopped: could not read push history')
  process.exitCode = 1
}