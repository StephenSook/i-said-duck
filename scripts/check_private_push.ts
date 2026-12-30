import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { hide, namePattern, privateNames } from './leak_scan.ts'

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
  if (words.some(word => /\s/.test(word))) return 'allowed words file must have one word per line'
  return new Set(words.map(word => word.toLowerCase()))
}

function gitText(args: string[]): string {
  return execFileSync('git', args, { encoding: 'utf8', maxBuffer: 50 * 1024 * 1024 })
}

function scanPatch(commit: string, patch: string, matcher?: RegExp): Fault[] {
  const faults: Fault[] = []
  let file: string | undefined
  let checkFile = false
  let lineNumber = 0
  let inHunk = false
  let added: { line: number; text: string }[] = []
  const add = (name: string, line: number) => faults.push({ commit, file: name, line })
  const flush = () => {
    if (file === undefined) return
    const path = file.replace(/[_/\\]/g, ' ')
    if (checkFile && ((matcher?.test(path) ?? false) || PERSONAL_PATH.test(`/${file}`))) add(file, 1)
    for (const item of added)
      if ((matcher?.test(item.text) ?? false) || PERSONAL_PATH.test(item.text)) add(file, item.line)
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
    if (file !== undefined && raw.startsWith('Binary files ')) checkFile = true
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

function scanCommit(commit: string, matcher?: RegExp): Fault[] {
  const shown = gitText([
    'show', '--format=%H%x00%B%x00', '--patch', '--unified=0', '--no-ext-diff', '--no-renames', '--no-color', '--diff-merges=first-parent', commit,
  ])
  const start = shown.indexOf('\0')
  const end = shown.indexOf('\0', start + 1)
  if (start < 0 || end < 0) throw new Error('bad commit output')
  const message = shown.slice(start + 1, end)
  const faults = scanPatch(commit, shown.slice(end + 1), matcher)
  message.split('\n').forEach((line, index) => {
    if ((matcher?.test(line) ?? false) || PERSONAL_PATH.test(line))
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
  const matcher = checkedNames.length ? namePattern(checkedNames) : undefined

  const commits = new Set<string>()
  const updates = readFileSync(0, 'utf8').split(/\r?\n/).filter(Boolean)
  for (const update of updates) {
    const fields = update.trim().split(/\s+/)
    if (fields.length !== 4 || !/^[a-f\d]{40,64}$/i.test(fields[1]) || !/^[a-f\d]{40,64}$/i.test(fields[3]))
      throw new Error('bad push update')
    const [local, remote] = [fields[1], fields[3]]
    if (/^0+$/.test(local)) continue
    // What the server already has is public. Only the rest can still be stopped.
    const args = ['rev-list', local, '--not', '--remotes']
    if (!/^0+$/.test(remote)) args.push(remote)
    for (const commit of gitText(args).split(/\r?\n/).filter(Boolean)) commits.add(commit)
  }

  const faults = [...commits].flatMap(commit => scanCommit(commit, matcher))
  const seen = new Set<string>()
  for (const fault of faults) {
    const file = `/${hide(fault.file, names)}`.replace(PERSONAL_PATH, '***').slice(1)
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