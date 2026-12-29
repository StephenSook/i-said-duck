import { createServer, get } from 'node:http'
import { duplexPair } from 'node:stream'
import { afterEach, expect, it, vi } from 'vitest'
import { routes } from '../web/e2e/robot/audit.ts'
import { checkLive, checkSteady, main } from './check_live.ts'

const build = 'abcdef012345'
const page = `<!doctype html><title>I Said Duck</title><meta name="build" content="${build}">
<script src="/assets/main.js"></script><link rel="stylesheet" href="/assets/main.css">`
const health = JSON.stringify({ madeUp: true, build })
type Reply = [number, string, string]
const files: Record<string, Reply> = {
  '/assets/main.js': [200, 'text/javascript; charset=utf-8', 'console.log("ok")'],
  '/assets/main.css': [200, 'text/css', 'body {}'],
  '/files.json': [200, 'application/json', JSON.stringify({ build, files: ['/assets/main.js', '/assets/main.css'] })],
  '/duck.svg': [200, 'image/svg+xml', '<svg></svg>'],
  '/api/health': [200, 'application/json', health],
}

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers() })

function answer(path: string, changes: Record<string, Reply>): Reply {
  const fallback = path.startsWith('/api/') ? '/api/*' : 'page'
  return changes[path] ?? files[path] ?? changes[fallback] ??
    (fallback === 'page' ? [200, 'text/html', page] : [404, 'application/json', '{"madeUp":true}'])
}
function inMemory(reply: (path: string) => Reply) {
  vi.stubGlobal('fetch', async (url: URL) => {
    const [status, type, body] = reply(url.pathname)
    return new Response(body, { status, headers: { 'Content-Type': type, 'X-Robots-Tag': 'noindex' } })
  })
}

async function probe(changes: Record<string, Reply>, args = ['--build', build]) {
  const seen = new Set<string>()
  const serve = (path: string) => {
    seen.add(path)
    return answer(path, changes)
  }
  const server = createServer((req, res) => {
    const [code, type, body] = serve(req.url!)
    res.writeHead(code, { 'Content-Type': type, 'X-Robots-Tag': 'noindex' })
    res.end(body)
  })
  // Run the HTTP client and server over a pair of local streams. No listening port or DNS.
  vi.stubGlobal('fetch', (url: URL) => new Promise<Response>((resolve, reject) => {
    const [client, peer] = duplexPair()
    server.emit('connection', peer)
    get(url, { createConnection: () => client }, res => {
      let body = ''
      res.setEncoding('utf8').on('data', chunk => { body += chunk })
      res.on('end', () => {
        resolve(new Response(body, { status: res.statusCode, headers: res.headers as Record<string, string> }))
        client.destroy()
        peer.destroy()
      })
    }).on('error', reject)
  }))
  const lines: string[] = []
  const code = await main(['http://127.0.0.1', ...args], line => lines.push(line))
  return { code, log: lines.join('\n'), seen }
}

it('opens all the pages, their files and the missing API path', async () => {
  const { code, log, seen } = await probe({}, ['--build', build, '--text', 'body {}'])
  expect(code, log).toBe(0)
  expect([...seen]).toEqual(expect.arrayContaining([...routes, ...Object.keys(files)]))
  expect([...seen].filter(p => p.startsWith('/api/'))).toHaveLength(2)
})

const broken: [string, Reply, string][] = [
  ['/files.json', [200, 'application/json', JSON.stringify({ build, files: ['/assets/lazy.js'] })], 'missing lazy script'],
  ['/files.json', [200, 'application/json', JSON.stringify({ build, files: ['/assets/lazy.css'] })], 'missing lazy styles'],
  ['/files.json', [200, 'application/json', JSON.stringify({ build, files: [] })], 'empty list of files'],
  ['/files.json', [200, 'application/json', JSON.stringify({ build: 'feedabcdefff', files: ['/assets/main.js'] })], 'old list of files'],
  ['/files.json', [200, 'text/html', page], 'page instead of the list of files'],
  ['/', [200, 'text/html', page.replace(/<meta[^>]+>/, '')], 'missing build tag'],
  ['/', [200, 'text/html', page.replace('<meta', '<!--<meta').replace('">\n', '">-->\n')], 'commented out build tag'],
  ['/', [200, 'text/html', page.replace(build, 'feedabcdefff')], 'old page with new API'],
  ['/assets/main.js', [200, 'text/javascript', '  ' + page], 'missing script served as a page'],
  ['/assets/main.js', [200, 'text/plain', 'let ok = 1'], 'wrong script type'],
  ['/assets/main.css', [200, 'text/javascript', 'body {}'], 'wrong style type'],
  ['/how', [200, 'text/html', page.replace('I Said Duck', '')], 'missing title'],
  ['/coach', [404, 'text/html', page], 'missing route'],
  ['/duck.svg', [200, 'image/svg+xml', page], 'missing duck'],
  ['/api/*', [404, 'application/json', page], 'page instead of JSON'],
  ['/api/*', [200, 'application/json', '{}'], 'missing API returns success'],
  ['/api/health', [200, 'application/json', health.replace(build, 'feedabcdefff')], 'old API'],
]
it.each(broken.map(([path, reply, reason]) => ({ path, reply, reason })))('refuses $reason', async ({ path, reply }) => {
  expect((await probe({ [path]: reply })).code).toBe(1)
})

it.each(['late', 'stale', 'title'])('bounds retries for %s', async fault => {
  vi.useFakeTimers()
  let visits = 0
  inMemory(path => {
    if (path === '/') {
      visits++
      if (fault === 'title') return [200, 'text/html', page.replace('I Said Duck', '')]
      if (fault === 'stale') return [200, 'text/html', page.replace(build, 'feedabcdefff')]
    }
    if (path === '/assets/main.js' && visits === 1) return [404, 'text/plain', '']
    return answer(path, {})
  })
  const start = performance.now()
  const result = checkLive('http://127.0.0.1', build, undefined, 60_000).then(() => true, () => false)
  await vi.runAllTimersAsync()
  expect(await result).toBe(fault === 'late')
  if (fault === 'stale') {
    expect(visits).toBeGreaterThan(1)
    expect(performance.now() - start).toBe(60_000)
  } else expect(visits).toBe(fault === 'title' ? 1 : 2)
})
it('waits when a build from before the list of files still answers', async () => {
  vi.useFakeTimers()
  let visits = 0
  inMemory(path => {
    if (path === '/') visits++
    if (path === '/files.json' && visits === 1) return [200, 'text/html', page.replace(build, 'feedabcdefff')]
    return answer(path, {})
  })
  const result = checkLive('http://127.0.0.1', build, undefined, 60_000).then(() => true, () => false)
  await vi.runAllTimersAsync()
  expect(await result).toBe(true)
  expect(visits).toBe(2)
})
it('waits when a file of the new build is still answered with the old page', async () => {
  vi.useFakeTimers()
  let visits = 0
  inMemory(path => {
    if (path === '/assets/main.js' && ++visits === 1) return [200, 'text/html', page.replace(build, 'feedabcdefff')]
    return answer(path, {})
  })
  const done = checkLive('http://127.0.0.1', build, undefined, 10_000)
  await vi.runAllTimersAsync()
  await expect(done).resolves.toBeUndefined()
  expect(visits).toBe(2)
})

it('one good answer is not enough while old servers still answer now and then', async () => {
  vi.useFakeTimers()
  const start = performance.now()
  // Good for a moment after 10 seconds, old again until 30, then good for ever.
  inMemory(path => {
    const at = performance.now() - start
    const now = at >= 30_000 || (at >= 10_000 && at < 14_000)
    return path === '/' && !now ? [200, 'text/html', page.replace(build, 'feedabcdefff')] : answer(path, {})
  })
  const done = checkSteady('http://127.0.0.1', build).then(() => performance.now() - start)
  await vi.runAllTimersAsync()
  expect(await done).toBeGreaterThanOrEqual(50_000)
  expect(await done).toBeLessThan(60_000)
})

it('gives up when two builds keep taking turns, and at once on a real fault', async () => {
  vi.useFakeTimers()
  const start = performance.now()
  inMemory(path => path === '/' && (performance.now() - start) % 16_000 < 8000 ? [200, 'text/html', page.replace(build, 'feedabcdefff')] : answer(path, {}))
  const turns = checkSteady('http://127.0.0.1', build).then(() => 'passed', () => performance.now() - start)
  await vi.runAllTimersAsync()
  expect(await turns).toBeGreaterThanOrEqual(120_000)
  expect(await turns).toBeLessThan(130_000)
  inMemory(path => path === '/duck.svg' ? [200, 'text/html', page] : answer(path, {}))
  await expect(checkSteady('http://127.0.0.1', build)).rejects.toThrow('duck icon')
})

it('does not wait when the new build itself has no such file', async () => {
  let visits = 0
  inMemory(path => {
    if (path === '/assets/main.js') { visits++; return [200, 'text/html', page] }
    return answer(path, {})
  })
  await expect(checkLive('http://127.0.0.1', build, undefined, 10_000)).rejects.toThrow('wrong type')
  expect(visits).toBe(1)
})

it('needs a target build and keeps private text out of faults', async () => {
  const hidden = ['test', 'example.invalid'].join('@')
  const result = await probe({}, ['--build', build, '--text', hidden])
  expect(result.code).toBe(1)
  expect(result.log).not.toContain(hidden)
  expect((await probe({}, [])).code).toBe(1)
})
