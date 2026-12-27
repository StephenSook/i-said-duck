import { expect, test } from '@playwright/test'
import { execFile } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, readdir, rm } from 'node:fs/promises'
import { createServer, request } from 'node:http'
import { connect } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const live = process.env.LIVE_URL
test.skip(!live, 'Run pnpm e2e:live with the local room server.')
test.use({ trace: 'off', screenshot: 'off', video: 'off' })

async function command(site: string) {
  const cwd = await mkdtemp(join(tmpdir(), 'duck-walk-'))
  try {
    const script = fileURLToPath(new URL('../../scripts/walk_live.ts', import.meta.url))
    const env: NodeJS.ProcessEnv = { ...process.env, DEBUG: 'pw:api', DUCK_PICTURES: cwd }
    delete env.FORCE_COLOR
    const run = await new Promise<{ status: number | string, output: string }>(resolve => {
      execFile(process.execPath, [script, site], {
        cwd, timeout: 89_000, env,
      }, (error, stdout, stderr) => resolve({ status: error ? error.code ?? 'killed' : 0, output: stdout + stderr }))
    })
    expect((await readdir(cwd)).length).toBe(0)
    // Never include the actual output in an assertion failure.
    expect(/https?:|[?#]|[\w-]{22}|\.png|\.zip|\.webm/.test(run.output)).toBe(false)
    return run
  } finally {
    await rm(cwd, { recursive: true, force: true })
  }
}

test('the command walks the local deployment once in under 90 seconds', async () => {
  test.setTimeout(90_000)
  const run = await command(live!)
  expect(run.status).toBe(0)
  const count = run.output.match(/(\d+) HTTP requests, (\d+) WebSockets, 1 room POST, 1 session POST/)
  expect(!!count).toBe(true)
  console.log(count![0])
  expect(run.output.trim().endsWith('live walk ok')).toBe(true)
})

test('a broken visitor lock fails only the session, still deletes it and leaves no private output', async () => {
  test.setTimeout(90_000)
  const target = new URL(live!)
  const host = '127.0.0.1'
  let blocked = 0
  let removed = 0
  // Forward to the local worker except for the visitor lock. Leave all room sockets intact.
  const proxy = createServer((req, res) => {
    if (req.method === 'POST' && req.url?.endsWith('/lock')) {
      blocked++
      res.writeHead(503).end()
      return
    }
    const upstream = request({ host, port: target.port, path: req.url, method: req.method, headers: req.headers }, reply => {
      if (req.method === 'DELETE' && reply.statusCode === 204) removed++
      res.writeHead(reply.statusCode!, reply.headers)
      reply.pipe(res)
    })
    upstream.on('error', () => res.destroy())
    req.pipe(upstream)
  })
  proxy.on('upgrade', (req, client, head) => {
    const upstream = connect(Number(target.port), host)
    upstream.on('error', () => client.destroy())
    client.on('error', () => upstream.destroy())
    const headers = Object.entries(req.headers).map(([key, value]) => key + ': ' + value)
    upstream.write(['GET ' + req.url + ' HTTP/1.1', ...headers, '', ''].join('\r\n'))
    upstream.write(head)
    client.pipe(upstream).pipe(client)
  })
  proxy.listen(0, host)
  await once(proxy, 'listening')
  const address = proxy.address()
  if (!address || typeof address === 'string') throw Error()
  const site = 'http://' + host + ':' + address.port
  try {
    const run = await command(site)
    expect(blocked).toBe(1)
    expect(removed).toBe(1)
    expect(run.output.includes('backup delete confirmed')).toBe(true)
    expect(run.status).toBe(1)
    expect(run.output.trim().endsWith('live walk failed: session')).toBe(true)
  } finally {
    proxy.close()
    proxy.closeAllConnections()
  }
  const wrong = await command(site)
  expect(wrong.status).toBe(1)
  expect(wrong.output.trim() === 'live walk failed: unreachable').toBe(true)
})
