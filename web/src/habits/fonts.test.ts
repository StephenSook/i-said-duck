import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'

const habits = readFileSync(new URL('./habits.css', import.meta.url), 'utf8')
const firstPage = readFileSync(new URL('../style.css', import.meta.url), 'utf8') +
  readFileSync(new URL('../ui/frame.css', import.meta.url), 'utf8')

test('keeps JetBrains Mono on habit numbers and off the first page', () => {
  const face = habits.match(/@font-face\s*\{[^}]*\}/)?.[0]
  expect(face).toBeDefined()
  expect(face).toContain('font-family: "JetBrains Mono"')
  expect(face).toContain('url(/fonts/jetbrains-mono.woff2)')
  expect(face).toContain('font-weight: 800')
  expect(face).toMatch(/unicode-range:\s*U\+0020,\s*U\+0025,\s*U\+002B-003A,\s*U\+00D7/)
  expect(firstPage).not.toMatch(/jetbrains[- ]mono/i)
  expect(habits).toMatch(/\.hb-big[^{}]*{[^}]*font-family:\s*"JetBrains Mono"/)
  expect(habits).toMatch(/\.hb-number[^{}]*{[^}]*font-family:\s*"JetBrains Mono"/)
})