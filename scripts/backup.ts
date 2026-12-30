// pnpm backup:build. Makes a second copy of the site that needs no server, in web/backup.
// Everything a person does alone works there. Live rooms and saved sessions do not, and the pages say so.
// It uploads nothing. The last line it prints is the command for a person.
import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

/** The host's settings. The same headers as the main site, and every page address gives the same file. */
export function hostSettings(headers: string) {
  const list = headers.split('\n').slice(1).filter((line) => line.trim()).map((line) => {
    const [, key, value] = line.match(/^\s+([\w-]+):\s*(\S.*)$/) ?? []
    return { key, value }
  })
  if (!headers.startsWith('/*\n') || !list.length || list.some(({ key, value }) => !key || !value)) throw Error('Read server/_headers again. Its shape has changed.')
  return {
    $schema: 'https://openapi.vercel.sh/vercel.json',
    framework: null, installCommand: '', buildCommand: '', outputDirectory: '.',
    rewrites: [{ source: '/((?!api/|assets/|fonts/|duck[.]svg$|offline[.]js$).*)', destination: '/index.html' }],
    headers: [{ source: '/(.*)', headers: list },
      { source: '/offline.js', headers: [{ key: 'Cache-Control', value: 'no-cache' }] }],
  }
}

function build() {
  const run = (command: string, args: string[], env = {}) =>
    execFileSync(command, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'], env: { ...process.env, ...env } }).trim()
  if (run('git', ['status', '--porcelain'])) { console.log('Commit your changes first, so the copy has a real id.'); return 1 }
  const id = run('git', ['rev-parse', '--short=12', 'HEAD'])
  run('pnpm', ['build'], { BUILD_ID: id })
  run('pnpm', ['leaks'])
  const to = 'web/backup'
  // An old copy is moved away, not removed, so files of an older build never stay in this one.
  if (existsSync(to)) renameSync(to, join(tmpdir(), `duck-backup-${process.pid}`))
  mkdirSync(to)
  cpSync('web/dist', to, { recursive: true })
  writeFileSync(join(to, 'vercel.json'), JSON.stringify(hostSettings(readFileSync('server/_headers', 'utf8')), null, 2) + '\n')
  console.log(`The copy of build ${id} is in ${to}. Nothing was sent.`)
  console.log(`To put it online: vercel deploy ${to} --project i-said-duck-backup --prod --create-if-missing`)
  return 0
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) process.exitCode = build()
