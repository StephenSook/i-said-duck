import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { URL } from 'node:url'
import { finalLine, planFault } from '../../../web/src/local/lines.ts'
import table from '../room/src/test/resources/last-line.json' with { type: 'json' }

test('both phone suites use the website refusals and suggested line', () => {
  assert.equal(table.madeUp, true)
  assert.ok(table.cases.length >= 40)
  const form = readFileSync(new URL('../../../web/src/ui/CoachForms.tsx', import.meta.url), 'utf8')
  assert.ok(form.includes(`skipIf: '${table.cases[0][3]}'`))
  const [who, withWhat, when, skipIf] = table.cases[0]
  const repeated = { ...table, wording: 'You see it is NOT there!' }
  assert.deepEqual(planFault({ who, withWhat, when, skipIf }, repeated), table.faults.cue)
  assert.equal(planFault({ who, withWhat, when, skipIf: 'their alarm box is gone' }, repeated), null)
  for (const [who, withWhat, when, skipIf, result] of table.cases) {
    const plan = { type: 'finish', roundId: 'round-1', who, withWhat, when, skipIf, leftOpen: false }
    const fault = planFault(plan, table)
    assert.deepEqual(fault, result === 'ok' ? null : table.faults[result], JSON.stringify(plan))
    if (!fault) {
      assert.equal(finalLine(plan), `${who} checks it with ${withWhat}, ${when}. Skip it if ${skipIf}.`)
    }
  }
})
