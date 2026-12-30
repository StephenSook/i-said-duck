import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { build } from 'vite'
import { beforeAll, expect, it, vi } from 'vitest'
import { hostSettings } from '../scripts/backup.ts'
import { joinHeaders } from '../scripts/release.ts'
import config from './playwright.config.ts'

const origin = 'https://practice.test'
async function site(off = false) {
  vi.stubEnv('OFFLINE_SOLO', off ? 'off' : 'on')
  try {
    const result = await build({
      root: import.meta.dirname, logLevel: 'silent', build: { write: false },
      plugins: [{
        name: 'unrelated-json',
        generateBundle() {
          this.emitFile({ type: 'asset', fileName: 'assets/other-aaaaaaaa.json', source: '{"madeUp":true}' })
        },
      }],
    })
    if (!('output' in result)) throw Error('Expected one website')
    const worker = result.output.find(file => file.fileName === 'offline.js')
    return worker?.type === 'asset' ? String(worker.source) : ''
  } finally { vi.unstubAllEnvs() }
}

let script: string
beforeAll(async () => { script = await site() })

// Run the emitted file. A fetch listener must leave private requests entirely alone, even online.
function start(source = script) {
  expect(source).toBeTruthy()
  const events: Record<string, (event: unknown) => void> = {}
  const addAll = vi.fn(async (_requests: Request[]) => {})
  const match = vi.fn(async () => 'stored')
  const caches = {
    open: vi.fn(async (_name: string) => ({ addAll })),
    keys: async () => ['duck-solo-old', 'another-app', ...caches.open.mock.calls.flat()],
    delete: vi.fn(), match,
  }
  const fetch = vi.fn(async () => 'network')
  const unregister = vi.fn()
  const self = {
    location: new URL(origin), clients: { claim: vi.fn() }, registration: { unregister }, skipWaiting: vi.fn(),
    addEventListener: (name: string, fn: (event: unknown) => void) => { events[name] = fn },
  }
  runInNewContext(source, { self, caches, fetch, URL, Request, Response })
  const fire = (name: string, request?: Request) => {
    let answer: Promise<unknown> | undefined
    const capture = (p: Promise<unknown>) => { answer = p }
    events[name]?.({ request, respondWith: capture, waitUntil: capture })
    return answer
  }
  const get = (path: string, method = 'GET') => fire('fetch', new Request(new URL(path, origin), { method }))
  return { addAll, caches, fetch, fire, get, match, unregister }
}

it('installs only the page, shipped assets and fonts without credentials or redirects', async () => {
  const w = start()
  await w.fire('install')
  const files = w.addAll.mock.calls[0]![0]
  const paths = files.map(request => request.url.slice(origin.length))
  for (const request of files) {
    expect(request.url.startsWith(origin + '/')).toBe(true)
    expect(request.credentials).toBe('omit')
    expect(request.redirect).toBe('error')
    expect(request.integrity).toMatch(/^sha256-/)
  }
  for (const path of paths) expect(path).toMatch(/^\/(?:assets\/[\w.-]+-[\w-]{8}\.(?:js|css|webp|svg|json)|fonts\/[\w-]+\.woff2|duck\.svg)?$/)
  expect(paths).toContain('/')
  expect(paths).not.toContain('/assets/other-aaaaaaaa.json')
  for (const part of ['Steps', 'After', 'habits', 'Solo']) expect(paths.some(p => p.startsWith('/assets/' + part + '-'))).toBe(true)
  expect(paths).toContain('/fonts/nunito.woff2')
})

it('never calls respondWith on links, unknown files, other origins or writes', async () => {
  const w = start()
  for (const path of ['/solo/now', '/solo/v1/world.json', '/solo/judge/code', '/api/rooms', '/api/sessions/x',
    '/play#seat', '/coach', '/screen', '/saved', '/judges', '/?practice', '/?', '/#code', '/fonts/nunito.woff2?code',
    '/assets/unknown-12345678.js', 'https://other.test/']) expect(w.get(path), path).toBeUndefined()
  expect(w.get('/', 'POST')).toBeUndefined()
  expect(w.fetch).not.toHaveBeenCalled()
  expect(await w.get('/')).toBe('network')
})

it('only falls back to the first page for failed practice navigations', async () => {
  const w = start()
  const visit = (path: string, method = 'GET') => w.fire('fetch', {
    url: new URL(path, origin).href, mode: 'navigate', method,
  } as Request)
  for (const path of ['/play', '/coach', '/screen', '/saved', '/judges', '/solo/judge/code', '/api/rooms',
    '/api/sessions/x', '/together?code=x', '/?practice&other', '/?habit=x&judge=1', 'https://other.test/together'])
    expect(visit(path), path).toBeUndefined()
  expect(visit('/together', 'POST')).toBeUndefined()
  expect(w.get('/together')).toBeUndefined()
  expect(w.fetch).not.toHaveBeenCalled()
  w.fetch.mockResolvedValueOnce('404')
  expect(await visit('/together')).toBe('404')
  expect(w.match).not.toHaveBeenCalled()
  w.fetch.mockRejectedValue(new TypeError('offline'))
  for (const path of ['/together', '/?practice', '/?habit=sample', '/?recording=0']) {
    expect(await visit(path), path).toBe('stored')
    expect(w.match).toHaveBeenLastCalledWith(origin + '/', { cacheName: expect.stringMatching(/^duck-solo-/), ignoreVary: true })
  }
})

it('returns the network reply even for errors and uses only this build on a failed fetch', async () => {
  const w = start()
  await w.fire('install')
  w.fetch.mockResolvedValueOnce('503')
  expect(await w.get('/')).toBe('503')
  expect(w.fetch).toHaveBeenCalledWith(expect.any(Request), { cache: 'no-cache' })
  expect(w.match).not.toHaveBeenCalled()
  w.fetch.mockRejectedValue(new TypeError('offline'))
  expect(await w.get('/')).toBe('stored')
  expect(await w.get('/fonts/nunito.woff2')).toBe('stored')
  // A file with a hash in its name never changes, so the browser may use its own copy.
  const hashed = w.addAll.mock.calls[0]![0].map(r => new URL(r.url).pathname).find(path => path.startsWith('/assets/'))!
  await w.get(hashed)
  expect(w.fetch).toHaveBeenLastCalledWith(expect.any(Request), {})
  const version = w.caches.open.mock.calls[0]![0]
  expect(version).toMatch(/^duck-solo-.+/)
  expect(w.match).toHaveBeenCalledWith(expect.any(Request), { cacheName: version, ignoreVary: true })
  await w.fire('activate')
  expect(w.caches.delete.mock.calls).toEqual([['duck-solo-old']])
})

it('the off build drops our storage, unregisters and never answers', async () => {
  const w = start(await site(true))
  await w.fire('install')
  await w.fire('activate')
  expect(w.caches.open).not.toHaveBeenCalled()
  expect(w.caches.delete.mock.calls).toEqual([['duck-solo-old']])
  expect(w.unregister).toHaveBeenCalledOnce()
  expect(w.get('/')).toBeUndefined()
})

it('the main site and the backup revalidate the worker and serve it as its own file', () => {
  const headers = readFileSync('server/_headers', 'utf8')
  const backup = hostSettings(headers)
  expect(new RegExp('^' + backup.rewrites[0]!.source + '$').test('/offline.js')).toBe(false)
  expect(backup.headers.find(h => h.source === '/offline.js')?.headers).toContainEqual({ key: 'Cache-Control', value: 'no-cache' })
  expect(joinHeaders(headers, '')).toContain('/offline.js\n  Cache-Control: no-cache')
})

it('request stand-ins run without workers by default', () => {
  expect(config.use?.serviceWorkers).toBe('block')
})

it('waits for idle in production and leaves the Vite dev pages alone', () => {
  const main = readFileSync(new URL('src/main.tsx', import.meta.url), 'utf8')
  expect(main).toMatch(/import\.meta\.env\.PROD[\s\S]*requestIdleCallback[\s\S]*serviceWorker\.register/)
})

it('keeps an open round on the page when the internet drops, whichever season it plays', async () => {
  vi.doMock('./src/ui/motion.ts', () => ({ useOnline: () => false }))
  vi.doMock('./src/ui/loops.ts', () => ({ usePaused: () => false }))
  vi.doMock('./src/ui/Bar.tsx', () => ({ Bar: () => null }))
  const { Shell } = await import('./src/ui/Shell.tsx')
  const { createElement } = await import('react')
  const { MemoryRouter } = await import('react-router')
  const { renderToStaticMarkup } = await import('react-dom/server')
  const render = () => renderToStaticMarkup(createElement(MemoryRouter, {},
    createElement(Shell, { title: 'Practice', tone: 'sun', children: 'Round here' })))
  try {
    vi.stubGlobal('window', { duckSeason: { address: '/solo/v1/' } })
    expect(render()).toContain('You are offline. Rooms need the internet.')
    expect(render()).toContain('Round here')
    vi.stubGlobal('window', {})
    expect(render()).toContain('Round here')
  } finally { vi.unstubAllGlobals() }
})
