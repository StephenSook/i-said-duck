import { renderToStaticMarkup } from 'react-dom/server' // eslint-disable-line no-restricted-imports -- render the page without a browser
import { MemoryRouter } from 'react-router'
import { afterEach, expect, test, vi } from 'vitest'
import config from '../../vite.config.ts'
import { here } from '../../../scripts/check_facts.ts'
import { pnpm } from '../../../scripts/pnpm.ts'

vi.mock('../ui/Shell.tsx', () => ({ Shell: ({ children }: { children: React.ReactNode }) => children }))
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks() })

const build = () => typeof config === 'function' ? config({ command: 'build', mode: 'production' }) : config

test.each(['README.md', 'JUDGES.md', 'AI_SHOWCASE.md', 'docs/METHOD.md', 'docs/facts.json'])('the build stops on a changed score in %s', async file => {
  const read = here.read
  const changed = read(file)!.replace(/24 (?=(?:agree out )?of 30)/, '25 ')
  expect(changed).not.toBe(read(file))
  vi.spyOn(here, 'read').mockImplementation(path => path.replaceAll('\\', '/').endsWith(file) ? changed : read(path))
  await expect(async () => await build()).rejects.toThrow(file)
})

test('each command prints exactly the result next to it on /how', async () => {
  const { define } = await build()
  for (const [name, value] of Object.entries(define!)) vi.stubGlobal(name, JSON.parse(value))
  const { How } = await import('../routes/More.tsx')
  const page = renderToStaticMarkup(<MemoryRouter><How /></MemoryRouter>)
  expect(page).toContain('On your own, you draw every seat.')
  expect(page).not.toContain('Nobody has answered these rounds yet except you.')
  const commands = [...page.matchAll(/<code>pnpm ([^<]+)<\/code>/g)]
  expect(commands).toHaveLength(3)
  for (const [code, args] of commands) {
    expect(args).toMatch(/^-s (reader|habits|peek):count$/)
    const output = pnpm(args!.split(' ')).trim()
    const block = page.split(code)[0]!.split('<div class="mt-2">').at(-1)!
    const lines = [...block.matchAll(/<p class="m-0[^"]*">([^<]+)<\/p>/g)].map(m => m[1])
    expect(lines.join('\n')).toBe(output.replaceAll('\r\n', '\n'))
  }
  expect(page).toContain('The same AI agent drew and marked the cases. No person has checked the marks.')
}, 30_000) // it starts other programs
