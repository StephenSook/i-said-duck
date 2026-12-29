import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { siteTags } from '../web/site.ts'
import { commandOutput, joinHeaders, release } from './release.ts'
import { buildPage } from '../web/build-id.ts'

const next = 'abcdef012345'
const old = 'feedabcdefff'
const version = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee'
const landed = 'bbbbbbbb-bbbb-cccc-dddd-eeeeeeeeeeee'
const site = 'https://duck.example.workers.dev'
const privateParts = ['fake-token-value', 'ab'.repeat(16), ['test', 'example.invalid'].join('@')]
const noise = privateParts.join(' ')
const history = JSON.stringify([
  { madeUp: true, id: 'deployment', created_on: '2000-01-01T10:00:00Z', versions: [{ version_id: version, percentage: 100 }], author_email: noise },
  { madeUp: true, created_on: '2000-01-01T09:00:00Z', versions: [{ version_id: 'older', percentage: 100 }] },
])

async function fake(options: {
  fail?: string, first?: boolean, dirty?: boolean, changed?: boolean, sql?: string, walk?: boolean,
  dry?: boolean, bad?: string[], list?: string, address?: boolean, missingSite?: boolean, landed?: boolean
} = {}) {
  const calls: string[] = []
  const log: string[] = []
  const code = await release({
    run(args, build) {
      const cmd = args.join(' ').replace('pnpm --filter server exec wrangler ', '')
      calls.push(cmd)
      if (options.fail && cmd.startsWith(options.fail)) throw Error(noise)
      if (cmd.startsWith('git status')) return options.dirty ? noise : ''
      if (cmd.startsWith('git rev-parse')) return next
      if (cmd.startsWith('git for-each-ref')) return 'refs/heads/main'
      if (cmd.startsWith('git diff')) return options.changed ? 'server/migrations/old.sql' : ''
      if (cmd.startsWith('git ls-files')) return 'server/migrations/new.sql\0'
      if (cmd === 'pnpm check' && build !== next) throw Error('Missing build')
      if (cmd === 'deployments list --json') {
        if (options.landed && calls.some(c => c.startsWith('deploy '))) return history.replace(version, landed)
        return options.list ?? (options.first ? '[]' : history)
      }
      if (cmd.startsWith('deploy ')) return options.address === false ? noise : noise + '\n' + site
      return noise
    },
    read(path) {
      if (path === 'package.json') return JSON.stringify({ scripts: options.walk ? { 'walk:live': 'walk' } : {} })
      return options.sql ?? "ALTER TABLE a ADD COLUMN b TEXT DEFAULT 'drop table'; -- DROP TABLE a"
    },
    headers() { calls.push('headers') },
    async health(url) { calls.push('health ' + url); return options.first ? next : old },
    async check(url, build) {
      calls.push('check ' + build + ' ' + url)
      if (options.bad?.includes(build)) throw Error(noise)
    },
    say(line) { log.push(line) },
  }, options.dry ?? false, options.first || options.missingSite ? undefined : site)
  for (const value of privateParts) expect(log.join(' ')).not.toContain(value)
  return { code, calls, log: log.join('\n') }
}

it('stamps the same build in the head, and names the script the server puts first when it serves a season', () => {
  const tags = buildPage(next).transformIndexHtml as (html: string, context: object) => unknown
  const build = { tag: 'meta', attrs: { name: 'build', content: next } }
  expect(tags('', {})).toEqual([build])
  expect(tags('', { bundle: { 'assets/index-a.js': {}, 'assets/season-start-b_-1.js': {}, 'assets/season-start-b.css': {} } }))
    .toEqual([build, { tag: 'meta', attrs: { name: 'season-start', content: '/assets/season-start-b_-1.js' } }])
})
it('only treats an explicit missing Worker reply as empty history', () => {
  const args = ['pnpm', '--filter', 'server', 'exec', 'wrangler', 'deployments', 'list', '--json']
  const missing = { status: 1, stdout: noise, stderr: 'This Worker does not exist on your account. [code: 10007] ' + noise } // Cloudflare's own words, read on Dec 27
  expect(commandOutput(args, missing)).toBe('[]')
  expect(() => commandOutput(args, { ...missing, stderr: noise })).toThrow(/^Command failed\.$/)
  expect(() => commandOutput(['pnpm', 'check'], missing)).toThrow(/^Command failed\.$/)
})
it('saves the live version and build before changing anything online', async () => {
  const { code, calls, log } = await fake({ walk: true })
  expect(code).toBe(0)
  expect(calls.slice(calls.indexOf('pnpm check'))).toEqual([
    'pnpm check', 'headers', 'deployments list --json', 'health ' + site,
    'd1 migrations apply i-said-duck --remote', 'deploy --var BUILD_ID:' + next,
    'check ' + next + ' ' + site, 'pnpm walk:live ' + site,
  ])
  expect(log).toContain('Live build ' + next)
})
it('restores the saved version and checks the saved build, still exiting 1', async () => {
  const { code, calls, log } = await fake({ bad: [next] })
  expect(code).toBe(1)
  expect(calls.slice(-3)).toEqual(['check ' + next + ' ' + site, expect.stringContaining('rollback ' + version + ' --yes --message '), 'check ' + old + ' ' + site])
  expect(log).toContain('Live build ' + old)
})
it('tells a person how to restore and check by hand if rollback fails', async () => {
  const { code, log } = await fake({ bad: [next], fail: 'rollback' })
  expect(code).toBe(1)
  expect(log).toContain('wrangler rollback ' + version)
  expect(log).toContain('--build ' + old)
  expect(log).toContain('unconfirmed')
  expect(log).toContain('Health reports ' + old)
})
it('does not claim a restore on a bad second check', async () => {
  const { code, log } = await fake({ bad: [old, next] })
  expect(code).toBe(1)
  expect(log).toContain('unconfirmed')
  expect(log).not.toContain('Live build ' + old)
})
it('prints a first deploy takedown but never runs it', async () => {
  const { code, calls, log } = await fake({ first: true, bad: [next] })
  expect(code).toBe(1)
  expect(calls.join(' ')).not.toMatch(/rollback|delete/)
  expect(log).toContain('wrangler delete')
  expect(log).toContain('first deploy')
  expect(log).toContain('Health reports ' + next)
})
it('takes the first deploy address from the result', async () => {
  const { code, calls } = await fake({ first: true })
  expect(code).toBe(0)
  expect(calls.at(-1)).toBe('check ' + next + ' ' + site)
})
it('treats a failed walk as a failed check', async () => {
  const { code, calls } = await fake({ walk: true, fail: 'pnpm walk:live' })
  expect(code).toBe(1)
  expect(calls).toContainEqual(expect.stringContaining('rollback ' + version))
  expect(calls).toContain('check ' + old + ' ' + site)
  expect(calls.filter(cmd => cmd === 'pnpm walk:live ' + site)).toHaveLength(2)
  expect(calls.filter(cmd => cmd.startsWith('rollback '))).toHaveLength(1)
})
it('restores when the deploy gives no address', async () => {
  const { code, calls } = await fake({ address: false })
  expect(code).toBe(1)
  expect(calls.at(-1)).toBe('check ' + old + ' ' + site)
})
it('never deploys after a failed migration', async () => {
  const { code, calls } = await fake({ fail: 'd1 migrations' })
  expect(code).toBe(1)
  expect(calls.at(-1)).toBe('d1 migrations apply i-said-duck --remote')
})
it.each([{ first: true }, {}])('stops on a failed deploy that changed nothing %o', async options => {
  const { code, log, calls } = await fake({ ...options, fail: 'deploy ' })
  expect(code).toBe(1)
  expect(log).toContain(options.first ? 'Nothing is live.' : 'Build ' + old + ' is still live.')
  expect(calls.at(-1)).toBe('deployments list --json')
})
it('checks a deploy that landed although its reply was lost', async () => {
  const good = await fake({ fail: 'deploy ', landed: true })
  expect(good.code).toBe(0)
  expect(good.calls.at(-1)).toBe('check ' + next + ' ' + site)
  const bad = await fake({ fail: 'deploy ', landed: true, bad: [next] })
  expect(bad.code).toBe(1)
  expect(bad.calls).toContainEqual(expect.stringContaining('rollback ' + version))
  const first = await fake({ fail: 'deploy ', landed: true, first: true })
  expect(first.code).toBe(1)
  expect(first.log).toContain('To take the site down')
})
it.each([
  { dirty: true }, { changed: true }, { sql: 'DrOp /* x */ TABLE IF EXISTS a' },
  { sql: 'ALTER TABLE a DROP b' }, { sql: 'ALTER TABLE a DROP COLUMN b' },
  { sql: 'ALTER TABLE "a" RENAME TO b' }, { sql: 'ALTER TABLE a\nRENAME COLUMN b TO c' },
  { sql: 'RENAME TABLE a TO b' }, { sql: 'ALTER TABLE a /* one */ RENAME b TO c' },
  { fail: 'git diff' }, { fail: 'pnpm check' },
])('stops before contacting the host for %o', async options => {
  const { code, calls } = await fake(options)
  expect(code).toBe(1)
  expect(calls).not.toContain('deployments list --json')
  expect(calls.join(' ')).not.toContain('--remote')
})
it.each([{ list: '{}' }, { list: '[{"versions":[]}]' }, { fail: 'deployments list' }, { missingSite: true }])('stops on uncertain history %o', async options => {
  const { code, calls } = await fake(options)
  expect(code).toBe(1)
  expect(calls.join(' ')).not.toContain('--remote')
})
it('packs the server in a dry run and sends nothing', async () => {
  const { code, calls } = await fake({ dry: true, walk: true })
  expect(code).toBe(0)
  expect(calls.slice(calls.indexOf('pnpm check'))).toEqual(['pnpm check', 'headers', 'deploy --dry-run --var BUILD_ID:' + next])
  expect((await fake({ dry: true, fail: 'deploy' })).code).toBe(1)
})

it('a deploy keeps the rules for the app link files, once each, after the rules for every page', () => {
  const out = mkdtempSync(join(tmpdir(), 'duck-headers-'))
  siteTags(JSON.stringify({ address: null, appleAppIdPrefix: 'ABCDE12345', androidCertificateFingerprint: Array(32).fill('AB').join(':') }), out)
  const server = readFileSync('server/_headers', 'utf8')
  const built = readFileSync(join(out, '_headers'), 'utf8')
  const joined = joinHeaders(server, built)
  expect(joined.startsWith(server.trimEnd() + '\n')).toBe(true)
  for (const name of ['apple-app-site-association', 'assetlinks.json'])
    expect(joined.split(`/.well-known/${name}\n  Content-Type: application/json\n`)).toHaveLength(2)
  expect(joinHeaders(server, joined)).toBe(joined)
  expect(joinHeaders(server, '')).toBe(server)
})
