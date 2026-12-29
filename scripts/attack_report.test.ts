import { describe, expect, it } from 'vitest'
import { checkAttackReport } from './attack_report.ts'

const attack = `// madeUp: true
client.test('safe', () => {})
client.test("say 'go' & go", () => {})
`

const report = (cases: string) => `<?xml version="1.0"?>
<testsuites madeUp="true"><testsuite>${cases}</testsuite></testsuites>
`

describe('the HTTP attack report', () => {
  it('accepts each test when all report cases pass', () => {
    expect(checkAttackReport(report('<testcase name="safe"/><testcase name="say &apos;go&apos; &amp; go"/>'), attack)).toEqual({
      ok: true,
      lines: ['PASS safe', "PASS say 'go' & go", 'attack report: 2 tests checked'],
    })
  })

  it('stops a failed test', () => {
    expect(checkAttackReport(report('<testcase name="safe"><failure/></testcase><testcase name="say &apos;go&apos; &amp; go"/>'), attack)).toEqual({
      ok: false,
      lines: ['FAIL safe: failed', "PASS say 'go' & go", 'attack report: 2 tests checked'],
    })
  })

  it('stops a failed report case even when its name is not in the HTTP file', () => {
    expect(checkAttackReport(report('<testcase name="safe"/><testcase name="unexpected"><failure/></testcase><testcase name="say &apos;go&apos; &amp; go"/>'), attack)).toEqual({
      ok: false,
      lines: ['PASS safe', "PASS say 'go' & go", 'FAIL unexpected: failed (not in attack.http)', 'attack report: 2 tests checked'],
    })
  })

  it.each(['error', 'skipped'])('stops a test that is %s', (result) => {
    expect(checkAttackReport(report(`<testcase name="safe"><${result}/></testcase><testcase name="say &apos;go&apos; &amp; go"/>`), attack).lines[0]).toBe(`FAIL safe: ${result}`)
  })

  it('stops when a test from the HTTP file is missing', () => {
    expect(checkAttackReport(report('<testcase name="safe"/>'), attack).lines).toEqual([
      'PASS safe', "FAIL say 'go' & go: missing from report", 'attack report: 2 tests checked',
    ])
  })

  it('stops an empty report', () => {
    expect(checkAttackReport('', attack).lines).toEqual([
      'FAIL safe: report is empty', "FAIL say 'go' & go: report is empty", 'attack report: 2 tests checked',
    ])
  })

  it('stops when there is no report file', () => {
    expect(checkAttackReport(null, attack).lines).toEqual([
      'FAIL safe: report is missing', "FAIL say 'go' & go: report is missing", 'attack report: 2 tests checked',
    ])
  })
})
