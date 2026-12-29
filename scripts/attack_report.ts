import { readFileSync } from 'node:fs'

type Check = { ok: boolean; lines: string[] }
type TestCase = { name: string; result: 'passed' | 'failed' | 'error' | 'skipped' }

function quotedName(source: string, start: number, quote: string): [string, number] {
  let name = ''
  for (let at = start; at < source.length; at++) {
    const char = source[at]!
    if (char === quote) return [name, at + 1]
    if (char !== '\\') {
      name += char
      continue
    }
    const escaped = source[++at]
    if (escaped === undefined) break
    const simple: Record<string, string> = { n: '\n', r: '\r', t: '\t', b: '\b', f: '\f' }
    name += simple[escaped] ?? escaped
  }
  throw new Error('test name has no closing quote')
}

function namesFromAttack(source: string): string[] {
  const names: string[] = []
  const calls = /client\.test\s*\(/g
  for (let call = calls.exec(source); call; call = calls.exec(source)) {
    let at = calls.lastIndex
    while (/\s/.test(source[at] ?? '')) at++
    const quote = source[at]
    if (quote !== "'" && quote !== '"') throw new Error('client.test needs a quoted test name')
    const [name, end] = quotedName(source, at + 1, quote)
    at = end
    while (/\s/.test(source[at] ?? '')) at++
    if (source[at] !== ',') throw new Error('client.test needs a comma after its test name')
    names.push(name)
  }
  return names
}

function decodeXml(value: string): string {
  let decoded = ''
  for (let at = 0; at < value.length; at++) {
    if (value[at] !== '&') {
      decoded += value[at]
      continue
    }
    const end = value.indexOf(';', at + 1)
    if (end < 0) throw new Error('test name has an unfinished XML entity')
    const entity = value.slice(at + 1, end)
    const named: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }
    if (Object.hasOwn(named, entity)) decoded += named[entity]
    else if (/^#\d+$/.test(entity) || /^#x[0-9a-f]+$/i.test(entity)) {
      const code = /^#x/i.test(entity) ? Number.parseInt(entity.slice(2), 16) : Number(entity.slice(1))
      const valid = code === 0x9 || code === 0xa || code === 0xd
        || (code >= 0x20 && code <= 0xd7ff)
        || (code >= 0xe000 && code <= 0xfffd)
        || (code >= 0x10000 && code <= 0x10ffff)
      if (!Number.isInteger(code) || !valid) {
        throw new Error('test name has an invalid XML character')
      }
      decoded += String.fromCodePoint(code)
    } else throw new Error('test name has an unknown XML entity')
    at = end
  }
  return decoded
}

function testCases(xml: string): TestCase[] {
  const clean = xml.replace(/<!--[\s\S]*?-->/g, '').replace(/<!\[CDATA\[[\s\S]*?\]\]>/g, '')
  const cases: TestCase[] = []
  const pattern = /<testcase\b([^>]*?)(?:\/\s*>|>([\s\S]*?)<\/testcase\s*>)/g
  for (let match = pattern.exec(clean); match; match = pattern.exec(clean)) {
    const attributes = match[1]!
    const nameAttribute = /(?:^|\s)name\s*=\s*(?:"([^"]*)"|'([^']*)')/.exec(attributes)
    if (!nameAttribute) throw new Error('test case has no name')
    const name = decodeXml(nameAttribute[1] ?? nameAttribute[2] ?? '')
    const body = match[2] ?? ''
    const result = /<failure\b/.test(body) ? 'failed'
      : /<error\b/.test(body) ? 'error'
        : /<skipped\b/.test(body) ? 'skipped' : 'passed'
    cases.push({ name, result })
  }
  return cases
}

export function checkAttackReport(report: string | null, attack: string): Check {
  const names = namesFromAttack(attack)
  const lines: string[] = []
  let ok = names.length > 0
  let cases: TestCase[] = []
  let problem: string | null = null
  if (report === null) problem = 'report is missing'
  else if (!report.trim()) problem = 'report is empty'
  else {
    try {
      cases = testCases(report)
      if (cases.some((test) => test.result !== 'passed')) ok = false
    } catch {
      problem = 'report is invalid'
    }
  }
  for (const name of names) {
    const found = cases.filter((test) => test.name === name)
    const result = problem ?? (found.length === 0 ? 'missing from report'
      : found.find((test) => test.result !== 'passed')?.result ?? 'passed')
    const passed = result === 'passed'
    if (!passed) ok = false
    lines.push(`${passed ? 'PASS' : 'FAIL'} ${name}${passed ? '' : `: ${result}`}`)
  }
  for (const test of cases) {
    if (!names.includes(test.name) && test.result !== 'passed') {
      lines.push(`FAIL ${test.name}: ${test.result} (not in attack.http)`)
    }
  }
  if (!names.length) lines.push('FAIL attack.http: no client.test names found')
  lines.push(`attack report: ${names.length} tests checked`)
  return { ok, lines }
}

function readReport(path: string): string | null {
  try {
    return readFileSync(path, 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null
    throw error
  }
}

if (process.argv[1]?.replaceAll('\\', '/').endsWith('scripts/attack_report.ts')) {
  const report = readReport(process.argv[2] ?? 'server/http/reports/report.xml')
  const attack = readFileSync(process.argv[3] ?? 'server/http/attack.http', 'utf8')
  const check = checkAttackReport(report, attack)
  console.log(check.lines.join('\n'))
  if (!check.ok) process.exitCode = 1
}
