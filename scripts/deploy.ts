// Puts the current commit live, then opens the live page to make sure. Run it as: pnpm run deploy
// It needs a Cloudflare sign-in, or CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID. It never prints either.
import { execFileSync, spawnSync } from 'node:child_process'
import { copyFileSync } from 'node:fs'

const git = (...args: string[]) => execFileSync('git', args, { encoding: 'utf8' }).trim()
const run = (command: string) => {
  const done = spawnSync(command, { shell: true, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] })
  process.stdout.write(done.stdout)
  if (done.status !== 0) { console.log(`stopped: ${command.split(' --var')[0]} failed`); process.exit(1) }
  return done.stdout
}
const dry = process.argv.includes('--dry-run')
if (git('status', '--porcelain')) { console.log('stopped: commit your changes first, so the live build has a real id'); process.exit(1) }
const build = git('rev-parse', '--short=12', 'HEAD')

process.env.BUILD_ID = build
run('pnpm check')
copyFileSync('server/_headers', 'web/dist/_headers')
// The database gets its tables before the code that needs them.
if (!dry) run('pnpm --filter server exec wrangler d1 migrations apply i-said-duck --remote')
const said = run(`pnpm --filter server exec wrangler deploy --var BUILD_ID:${build}${dry ? ' --dry-run' : ''}`)
if (!dry) {
  const site = said.match(/https:\/\/[\w.-]+\.workers\.dev/)?.[0]
  if (!site) { console.log('stopped: the deploy gave no address, so nothing was checked'); process.exit(1) }
  run(`node scripts/check_live.ts ${site} --build ${build}`)
}
