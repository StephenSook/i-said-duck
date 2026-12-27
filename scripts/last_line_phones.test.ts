import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import table from '../apps/android/room/src/test/resources/last-line.json' with { type: 'json' }
import { finalLine, planFault } from '../web/src/local/lines.ts'

type Plan = Parameters<typeof planFault>[0]
type Shown = Parameters<typeof planFault>[1]
const shown = table as unknown as Shown
const plan = ([who, withWhat, when, skipIf]: string[]) =>
  ({ type: 'finish', roundId: 'round-1', who, withWhat, when, skipIf, leftOpen: false }) as Plan & Parameters<typeof finalLine>[0]

test('the website gives the answers both phone apps are tested against', () => {
  expect(table.madeUp).toBe(true)
  expect(table.cases.length).toBeGreaterThanOrEqual(40)
  for (const row of table.cases) {
    const [who, withWhat, when, skipIf, result] = row
    expect(planFault(plan(row), shown), row.join(' | ')).toEqual(result === 'ok' ? null : table.faults[result as keyof typeof table.faults])
    if (result === 'ok') expect(finalLine(plan(row))).toBe(`${who} checks it with ${withWhat}, ${when}. Skip it if ${skipIf}.`)
  }
})

test('the line the phones suggest passes, also when it would copy the coach', () => {
  const first = table.cases[0]!
  expect(readFileSync(new URL('../web/src/ui/CoachForms.tsx', import.meta.url), 'utf8')).toContain(`skipIf: '${first[3]}'`)
  const copied = { ...shown, wording: 'You see it is NOT there!' }
  expect(planFault(plan(first), copied)).toEqual(table.faults.cue)
  expect(planFault(plan([...first.slice(0, 3), 'their alarm box is gone']), copied)).toBeNull()
})
