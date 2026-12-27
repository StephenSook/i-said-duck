import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { inspect } from './check_look.ts'

it('records six states for each route and the individual steps', () => {
  const routes = [...readFileSync('web/src/main.tsx', 'utf8').matchAll(/^\s*'([^']+)': page\(/gm)]
  const rows = readFileSync('docs/agent-tasks/2026-12-27-states.md', 'utf8').split('\n')
    .filter(line => line.startsWith('| `')).map(line => line.slice(1, -1).split('|').map(cell => cell.trim()))
  expect(routes.length).toBeGreaterThanOrEqual(13)
  expect(rows.length).toBeGreaterThanOrEqual(30)
  for (const [, path] of routes) expect(rows.some(row => row[0]?.startsWith('`' + path + '`')), path).toBe(true)
  for (const cells of rows) expect(cells.filter(Boolean), cells[0]).toHaveLength(7)
})

it.each([
  ['tsx', 'className="sm:-mt-7"'],
  ['tsx', 'className="px-[8px_13px]"'],
  ['tsx', 'className="gap-x-[.8125rem]"'],
  ['tsx', 'className="md:space-y-[calc(13px+1rem)]"'],
  ['tsx', "style={{ marginLeft: -13 }}"],
  ['tsx', "style={{ 'paddingInline': 'clamp(8px, 2vw, 13px)' }}"],
  ['css', '.a { --gutter: 13px; column-gap: var(--gutter) }'],
  ['css', '.a { --gutter: 13px; margin: calc(-1 * var(--gutter)) }'],
  ['css', '.a { gap: 0.8125em }'],
  ['css', '.a { margin-bottom: min(96px, 26vw) }'],
  ['css', '.a { padding: 5% }'],
  ['tsx', 'className="gap-[2vw]"'],
  ['css', '.a { @apply p-7; }'],
])('rejects off-scale spacing in %s %s', (ext, source) => {
  expect(inspect('plant.' + ext, source)).toEqual([expect.stringContaining(' spacing ')])
})

it('accepts signed scale steps, shorthands and fixed gutters, and leaves picture sizes alone', () => {
  expect(inspect('ok.tsx', 'className="sm:-mt-6 p-[8px_12px] gap-[.5rem] w-[13px]"')).toEqual([])
  expect(inspect('ok.css', '.a { --gutter: 12px; column-gap: var(--gutter); width: 13px }')).toEqual([])
})
