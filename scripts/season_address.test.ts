// The website and both phone apps ask our server one question: which season does this site use? Once the server changed how it says that,
// and nothing failed, because each app was tested against its own copy of the old answer. Here all of them are held against the real server code.
import { readFileSync } from 'node:fs'
import { afterEach, expect, it, vi } from 'vitest'

const ASK = '/solo/now'
type Row = { mode: string | null, version: string | null, link?: string, ready: number }
// Loaded by its path, because the types of the server do not belong in this folder.
const SERVER = '../server/src/match.ts'
const { solo } = await import(SERVER) as { solo(request: Request, env: { DB: unknown }, url: URL): Promise<Response> }
const read = (path: string) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
const phones = {
  iPhone: ['apps/ios/Packages/DuckKit/Sources/DuckKit/SeasonHTTP.swift', 'apps/ios/Packages/DuckKit/Tests/DuckKitTests/SeasonTests.swift'],
  Android: ['apps/android/room/src/main/kotlin/com/stephensookra/isaidduck/room/live/Season.kt',
    'apps/android/room/src/test/kotlin/com/stephensookra/isaidduck/room/live/SeasonTest.kt'],
} as const

afterEach(() => { vi.useRealTimers() })

async function answer(row: Row) {
  vi.useFakeTimers({ now: Date.UTC(2027, 0, 15), toFake: ['Date'] }) // a day on which match files may be on
  const db = { prepare: () => ({ bind: () => ({ first: async () => row }) }) }
  const url = new URL('https://duck.example' + ASK)
  return solo(new Request(url), { DB: db }, url)
}

it('the server names a season, and says null when match files are off', async () => {
  const on = await answer({ mode: 'match', version: 'v1', ready: 1 })
  expect(on.status).toBe(200)
  expect(on.headers.get('content-type')).toMatch(/^application\/json(;\s*charset=utf-8)?$/i)
  expect(await on.text()).toBe('{"address":"/solo/v1/"}')
  expect(await (await answer({ mode: null, version: null, ready: 0 })).text()).toBe('{"address":null}')
  // A page with the judge link is told so in a field of its own. The apps never have that link, and they do not read that field.
  // Behind the judge link, a page without it hears the same as when match files are off.
  expect(await (await answer({ mode: 'judges', version: 'v1', link: 'a'.repeat(64), ready: 1 })).text()).toBe('{"address":null}')
})

it.each(Object.entries(phones))('the %s app asks the same address, and its tests use the answer the server gives', async (_name, [app, tests]) => {
  const said = await (await answer({ mode: 'match', version: 'NAME', ready: 1 })).text()
  const code = read(app)
  // With the id of its room, because the site may be made up for everybody else.
  expect(code).toMatch(/solo\/now"\)\.appending\(queryItems: \[URLQueryItem\(name: "room", value: room\)\]\)|"\/solo\/now\?room=\$\{invite\.room\}"/)
  // The old way: the address of the season was written into the page.
  expect(code).not.toContain('data-source')
  for (const field of Object.keys(JSON.parse(said) as object)) expect(code).toMatch(new RegExp(`let ${field}:|getValue\\("${field}"\\)`))
  // Word for word what the server just said. Only the name of the season may differ.
  const same = said.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace('NAME', '[^"/]+')
  expect(read(tests)).toMatch(new RegExp(`"{1,3}${same}"`))
})

it('the website asks the same address', () => {
  expect(read('web/index.html')).toContain(`fetch("${ASK}"`)
})
