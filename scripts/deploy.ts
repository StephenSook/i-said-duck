// pnpm run deploy [--dry-run]. After the first deploy set LIVE_URL to the workers.dev address.
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { checkSteady, healthBuild } from './check_live.ts'
import { commandOutput, joinHeaders, release } from './release.ts'

const dry = process.argv.includes('--dry-run')

let sent = false

process.exitCode = await release({
  run(args, build) {
    if (!dry && args.includes('deploy')) sent = true
    const result = spawnSync(args[0]!, args.slice(1), {
      encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
      env: {
        ...process.env, BUILD_ID: build, WRANGLER_SEND_METRICS: 'false',
        ...(dry && { npm_config_offline: 'true', COREPACK_ENABLE_NETWORK: '0' }),
      },
    })
    // Never forward child output. It can include the account, sign-in details or a token.
    // The one exception is the last line of the walk, which holds only the fixed names of its parts.
    const parts = args.includes('walk:live') && result.stdout?.match(/^live walk failed: [a-zA-Z, ]{1,120}$/m)
    if (parts) console.log(parts[0])
    return commandOutput(args, result)
  },
  read: path => readFileSync(path, 'utf8'),
  headers() {
    const built = 'web/dist/_headers'
    writeFileSync(built, joinHeaders(readFileSync('server/_headers', 'utf8'), existsSync(built) ? readFileSync(built, 'utf8') : ''))
  },
  health: healthBuild,
  check: (site, build) => checkSteady(site, build),
  say: console.log,
}, dry, process.env.LIVE_URL)

// Also after a failed check, because then the old build is live again.
if (sent) {
  const robot = spawnSync('gh', ['workflow', 'run', 'live-robot.yml', '--ref', 'main'], { stdio: 'ignore' })
  console.log(robot.status === 0 ? 'The live robot started.' : 'The live robot did not start. Run gh workflow run live-robot.yml --ref main')
}
